import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Plus,
  Trash2,
  Check,
  XCircle,
  Send,
  PackageCheck,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWmsData } from '../contexts/WmsDataContext';
import { useToast } from '../contexts/ToastContext';
import {
  StockTransfer,
  TRANSFER_STATUS_LABELS,
  TransferLineItem,
} from '../types/wms';
import {
  createStockTransfer,
  receiveStockTransfer,
  shipStockTransfer,
  updateTransferStatusSimple,
} from '../services/wmsService';
import { formatThaiFirebaseError } from '../firebase/errorHandler';
import { formatNumber, formatTimestamp, toDateInputValue } from '../utils/formatters';
import { ConfirmDialog } from '../components/ConfirmDialog';

export function TransfersPage() {
  const { userProfile, isAdmin } = useAuth();
  const {
    warehouses,
    accessibleWarehouses,
    locations,
    products,
    inventory,
    transfers,
    settings,
  } = useWmsData();
  const { showToast } = useToast();

  const canTransfer = Boolean(isAdmin || userProfile?.permissions.canTransfer);
  const canApprove = Boolean(isAdmin || userProfile?.permissions.canApproveTransfer);

  const activeAllWarehouses = useMemo(
    () => warehouses.filter((w) => w.status === 'active'),
    [warehouses]
  );
  const activeSourceWarehouses = useMemo(
    () => accessibleWarehouses.filter((w) => w.status === 'active'),
    [accessibleWarehouses]
  );

  const [sourceWhId, setSourceWhId] = useState(activeSourceWarehouses[0]?.warehouseId || '');
  const [destWhId, setDestWhId] = useState('');
  const [transferDate, setTransferDate] = useState(toDateInputValue());
  const [note, setNote] = useState('');

  const [selectedInvId, setSelectedInvId] = useState('');
  const [items, setItems] = useState<TransferLineItem[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const [actionConfirm, setActionConfirm] = useState<{
    transfer: StockTransfer;
    action: 'approve' | 'reject' | 'ship' | 'receive' | 'cancel' | 'submit';
  } | null>(null);

  const productMap = useMemo(() => {
    const m = new Map<string, (typeof products)[number]>();
    products.forEach((p) => m.set(p.productId, p));
    return m;
  }, [products]);

  const locationMap = useMemo(() => {
    const m = new Map<string, string>();
    locations.forEach((l) => m.set(l.locationId, `${l.locationCode} (${l.locationName})`));
    return m;
  }, [locations]);

  const sourceInventory = useMemo(() => {
    return inventory.filter((inv) => {
      if (inv.warehouseId !== sourceWhId) return false;
      if (inv.availableQuantity <= 0) return false;
      const prod = productMap.get(inv.productId);
      return Boolean(prod && prod.status === 'active');
    });
  }, [inventory, sourceWhId, productMap]);

  const destLocations = useMemo(
    () => locations.filter((l) => l.warehouseId === destWhId && l.status === 'active'),
    [locations, destWhId]
  );

  const handleAddItem = () => {
    if (!selectedInvId) return;
    const inv = sourceInventory.find((i) => i.inventoryId === selectedInvId);
    if (!inv) return;
    const prod = productMap.get(inv.productId);
    if (!prod) return;

    if (items.some((it) => it.productId === inv.productId && it.sourceLocationId === inv.locationId)) {
      showToast('info', 'มีรายการสินค้านี้อยู่ในใบโอนแล้ว');
      return;
    }

    const defaultDestLoc = destLocations[0];
    setItems((prev) => [
      ...prev,
      {
        productId: prod.productId,
        productCode: prod.productCode,
        productName: prod.productName,
        sourceLocationId: inv.locationId,
        sourceLocationName: locationMap.get(inv.locationId) || inv.locationId,
        destinationLocationId: defaultDestLoc?.locationId || 'GENERAL',
        destinationLocationName: defaultDestLoc
          ? `${defaultDestLoc.locationCode} (${defaultDestLoc.locationName})`
          : 'ตำแหน่งหลัก',
        quantity: 1,
        unit: prod.unit,
      },
    ]);
    setSelectedInvId('');
  };

  const handleCreateTransfer = async (asDraft: boolean) => {
    if (!userProfile || submitting) return;
    if (!sourceWhId || !destWhId) {
      showToast('error', 'กรุณาเลือกคลังต้นทางและคลังปลายทาง');
      return;
    }
    if (sourceWhId === destWhId) {
      showToast('error', 'คลังต้นทางและคลังปลายทางต้องไม่เป็นคลังเดียวกัน');
      return;
    }
    if (items.length === 0) {
      showToast('error', 'กรุณาเพิ่มรายการสินค้าอย่างน้อย 1 รายการ');
      return;
    }

    const srcWh = activeSourceWarehouses.find((w) => w.warehouseId === sourceWhId);
    const dstWh = activeAllWarehouses.find((w) => w.warehouseId === destWhId);
    if (!srcWh || !dstWh) return;

    setSubmitting(true);
    try {
      const docNo = await createStockTransfer(
        {
          docPrefix: settings.docPrefixTransfer,
          sourceWarehouseId: srcWh.warehouseId,
          sourceWarehouseName: srcWh.warehouseName,
          destinationWarehouseId: dstWh.warehouseId,
          destinationWarehouseName: dstWh.warehouseName,
          transferDate,
          items,
          note,
          requireApproval: settings.requireTransferApproval,
          asDraft,
        },
        { uid: userProfile.uid, displayName: userProfile.displayName }
      );
      setItems([]);
      setNote('');
      showToast('success', `สร้างใบโอนย้ายเลขที่ ${docNo} เรียบร้อย`);
    } catch (err) {
      showToast('error', 'สร้างใบโอนย้ายไม่สำเร็จ', formatThaiFirebaseError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleExecuteAction = async () => {
    if (!actionConfirm || !userProfile) return;
    const { transfer, action } = actionConfirm;
    const actor = { uid: userProfile.uid, displayName: userProfile.displayName };
    setSubmitting(true);
    try {
      if (action === 'submit') {
        await updateTransferStatusSimple(transfer, 'Pending', actor);
        showToast('success', 'ส่งคำขอโอนย้ายเพื่อรออนุมัติแล้ว');
      } else if (action === 'approve') {
        await updateTransferStatusSimple(transfer, 'Approved', actor);
        showToast('success', `อนุมัติใบโอน ${transfer.documentNumber} แล้ว`);
      } else if (action === 'reject') {
        await updateTransferStatusSimple(transfer, 'Rejected', actor);
        showToast('info', `ปฏิเสธใบโอน ${transfer.documentNumber} แล้ว`);
      } else if (action === 'cancel') {
        await updateTransferStatusSimple(transfer, 'Cancelled', actor);
        showToast('info', `ยกเลิกใบโอน ${transfer.documentNumber} แล้ว`);
      } else if (action === 'ship') {
        await shipStockTransfer(transfer, actor);
        showToast('success', `ตัดสต็อกคลังต้นทางและเปลี่ยนสถานะเป็นกำลังขนส่งแล้ว`);
      } else if (action === 'receive') {
        await receiveStockTransfer(transfer, actor);
        showToast('success', `รับสินค้าเข้าคลังปลายทางครบถ้วนแล้ว`);
      }
    } catch (err) {
      showToast('error', 'ดำเนินการไม่สำเร็จ', formatThaiFirebaseError(err));
    } finally {
      setSubmitting(false);
      setActionConfirm(null);
    }
  };

  return (
    <div className="space-y-6">
      {canTransfer && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2">
              <ArrowLeftRight className="w-5 h-5 text-blue-900" />
              <h2 className="text-base font-bold text-slate-900">
                สร้างเอกสารโอนย้ายสินค้าระหว่างคลัง
              </h2>
            </div>
            <span className="text-xs text-slate-500">
              {settings.requireTransferApproval ? 'โหมด: ต้องรออนุมัติจาก Admin' : 'โหมด: อนุมัติอัตโนมัติ'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                คลังต้นทาง *
              </label>
              <select
                value={sourceWhId}
                onChange={(e) => {
                  setSourceWhId(e.target.value);
                  setItems([]);
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- เลือกคลังต้นทาง --</option>
                {activeSourceWarehouses.map((w) => (
                  <option key={w.warehouseId} value={w.warehouseId}>
                    {w.warehouseName} ({w.warehouseCode})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                คลังปลายทาง *
              </label>
              <select
                value={destWhId}
                onChange={(e) => setDestWhId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- เลือกคลังปลายทาง --</option>
                {activeAllWarehouses
                  .filter((w) => w.warehouseId !== sourceWhId)
                  .map((w) => (
                    <option key={w.warehouseId} value={w.warehouseId}>
                      {w.warehouseName} ({w.warehouseCode})
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                วันที่โอนย้าย *
              </label>
              <input
                type="date"
                value={transferDate}
                onChange={(e) => setTransferDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center gap-2.5">
            <select
              value={selectedInvId}
              onChange={(e) => setSelectedInvId(e.target.value)}
              disabled={!sourceWhId || !destWhId}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white flex-1 min-w-[240px]"
            >
              <option value="">-- เลือกสินค้าในคลังต้นทาง --</option>
              {sourceInventory.map((inv) => {
                const prod = productMap.get(inv.productId);
                return (
                  <option key={inv.inventoryId} value={inv.inventoryId}>
                    [{prod?.productCode}] {prod?.productName} (พร้อมโอน {inv.availableQuantity}{' '}
                    {prod?.unit})
                  </option>
                );
              })}
            </select>
            <button
              type="button"
              onClick={handleAddItem}
              disabled={!selectedInvId}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              เพิ่มรายการโอน
            </button>
          </div>

          <div className="border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">สินค้า</th>
                  <th className="py-2.5 px-3 font-semibold">ตำแหน่งต้นทาง</th>
                  <th className="py-2.5 px-3 font-semibold">ตำแหน่งปลายทาง</th>
                  <th className="py-2.5 px-3 font-semibold w-32">จำนวนโอน</th>
                  <th className="py-2.5 px-3 font-semibold text-right">ลบ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item, idx) => (
                  <tr key={`${item.productId}_${idx}`}>
                    <td className="py-2.5 px-3">
                      <p className="font-semibold text-slate-900">{item.productName}</p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {item.productCode} · {item.unit}
                      </p>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">{item.sourceLocationName}</td>
                    <td className="py-2.5 px-3">
                      {destLocations.length > 0 ? (
                        <select
                          value={item.destinationLocationId}
                          onChange={(e) => {
                            const loc = destLocations.find((l) => l.locationId === e.target.value);
                            setItems((prev) =>
                              prev.map((it, i) =>
                                i === idx
                                  ? {
                                      ...it,
                                      destinationLocationId: e.target.value,
                                      destinationLocationName: loc
                                        ? `${loc.locationCode} (${loc.locationName})`
                                        : 'ตำแหน่งหลัก',
                                    }
                                  : it
                              )
                            );
                          }}
                          className="px-2 py-1.5 border border-slate-300 rounded bg-white"
                        >
                          {destLocations.map((l) => (
                            <option key={l.locationId} value={l.locationId}>
                              {l.locationCode} ({l.locationName})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-slate-500">ตำแหน่งหลัก</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="number"
                        min="0.01"
                        step="any"
                        value={item.quantity}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((it, i) =>
                              i === idx ? { ...it, quantity: Number(e.target.value) } : it
                            )
                          )
                        }
                        className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono text-right"
                      />
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 text-red-600 hover:bg-red-50 rounded"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
                {items.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">
                      ยังไม่มีรายการโอนย้าย
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex-1 min-w-[220px]">
              <label className="block text-xs font-medium text-slate-700 mb-1">หมายเหตุ</label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCreateTransfer(true)}
                disabled={submitting || items.length === 0}
                className="px-4 py-2.5 bg-white border border-slate-300 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
              >
                บันทึกร่าง
              </button>
              <button
                type="button"
                onClick={() => void handleCreateTransfer(false)}
                disabled={submitting || items.length === 0}
                className="px-4 py-2.5 bg-blue-900 text-white text-sm font-medium rounded-lg hover:bg-blue-950 disabled:opacity-50 whitespace-nowrap"
              >
                ส่งคำขอโอนย้ายสินค้า
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Transfers List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">รายการโอนย้ายสินค้าระหว่างคลัง</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 font-semibold">เลขที่ใบโอน</th>
                <th className="py-3 px-4 font-semibold">ต้นทาง → ปลายทาง</th>
                <th className="py-3 px-4 font-semibold">รายการสินค้า</th>
                <th className="py-3 px-4 font-semibold">ผู้ขอ / วันเวลา</th>
                <th className="py-3 px-4 font-semibold">สถานะ</th>
                <th className="py-3 px-4 font-semibold text-right">ดำเนินการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {transfers.map((tr) => {
                const canAccessSrc = Boolean(
                  isAdmin ||
                    userProfile?.canAccessAllWarehouses ||
                    userProfile?.allowedWarehouseIds.includes(tr.sourceWarehouseId)
                );
                const canAccessDst = Boolean(
                  isAdmin ||
                    userProfile?.canAccessAllWarehouses ||
                    userProfile?.allowedWarehouseIds.includes(tr.destinationWarehouseId)
                );

                return (
                  <tr key={tr.transferId} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                      {tr.documentNumber}
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-medium text-slate-900">
                        {tr.sourceWarehouseName || tr.sourceWarehouseId}
                      </span>{' '}
                      →{' '}
                      <span className="font-medium text-blue-900">
                        {tr.destinationWarehouseName || tr.destinationWarehouseId}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      {tr.items.map((it, i) => (
                        <div key={i} className="tabular-nums">
                          {it.productName} ({formatNumber(it.quantity)} {it.unit})
                        </div>
                      ))}
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      <div>{tr.requestedByName}</div>
                      <div className="font-mono text-[11px] text-slate-400">
                        {formatTimestamp(tr.createdAt)}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-semibold">
                      <span
                        className={
                          tr.status === 'Completed'
                            ? 'text-emerald-700'
                            : tr.status === 'Rejected' || tr.status === 'Cancelled'
                              ? 'text-red-600'
                              : tr.status === 'In Transit' || tr.status === 'Pending'
                                ? 'text-amber-700'
                                : 'text-blue-900'
                        }
                      >
                        {TRANSFER_STATUS_LABELS[tr.status]}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        {tr.status === 'Draft' && canAccessSrc && (
                          <button
                            type="button"
                            onClick={() => setActionConfirm({ transfer: tr, action: 'submit' })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-900 text-white rounded hover:bg-blue-950"
                          >
                            ส่งคำขอ
                          </button>
                        )}
                        {tr.status === 'Pending' && canApprove && (
                          <>
                            <button
                              type="button"
                              onClick={() => setActionConfirm({ transfer: tr, action: 'approve' })}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-700 text-white rounded hover:bg-emerald-800"
                            >
                              <Check className="w-3.5 h-3.5" />
                              อนุมัติ
                            </button>
                            <button
                              type="button"
                              onClick={() => setActionConfirm({ transfer: tr, action: 'reject' })}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-red-600 text-white rounded hover:bg-red-700"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              ปฏิเสธ
                            </button>
                          </>
                        )}
                        {tr.status === 'Approved' && canTransfer && canAccessSrc && (
                          <button
                            type="button"
                            onClick={() => setActionConfirm({ transfer: tr, action: 'ship' })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-600 text-white rounded hover:bg-amber-700"
                          >
                            <Send className="w-3.5 h-3.5" />
                            ยืนยันส่งออก
                          </button>
                        )}
                        {tr.status === 'In Transit' && canTransfer && canAccessDst && (
                          <button
                            type="button"
                            onClick={() => setActionConfirm({ transfer: tr, action: 'receive' })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-700 text-white rounded hover:bg-emerald-800"
                          >
                            <PackageCheck className="w-3.5 h-3.5" />
                            ยืนยันรับเข้าคลัง
                          </button>
                        )}
                        {(tr.status === 'Draft' || tr.status === 'Pending') && canAccessSrc && (
                          <button
                            type="button"
                            onClick={() => setActionConfirm({ transfer: tr, action: 'cancel' })}
                            className="px-2 py-1 border border-slate-300 text-slate-600 rounded hover:bg-slate-100"
                          >
                            ยกเลิก
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {transfers.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    ยังไม่มีรายการโอนย้ายสินค้าระหว่างคลัง
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(actionConfirm)}
        title="ยืนยันการดำเนินการใบโอนย้าย"
        description={
          actionConfirm?.action === 'ship'
            ? `ระบบจะตัดสต็อกออกจากคลังต้นทาง (${actionConfirm.transfer.sourceWarehouseName}) ทันทีและเปลี่ยนสถานะเป็นกำลังขนส่ง`
            : actionConfirm?.action === 'receive'
              ? `ระบบจะเพิ่มสต็อกเข้าคลังปลายทาง (${actionConfirm.transfer.destinationWarehouseName}) และปิดงานโอนย้าย`
              : `ยืนยันดำเนินการกับใบโอน ${actionConfirm?.transfer.documentNumber} ใช่หรือไม่?`
        }
        variant={
          actionConfirm?.action === 'reject' || actionConfirm?.action === 'cancel'
            ? 'danger'
            : 'primary'
        }
        loading={submitting}
        onConfirm={() => void handleExecuteAction()}
        onCancel={() => setActionConfirm(null)}
      />
    </div>
  );
}
