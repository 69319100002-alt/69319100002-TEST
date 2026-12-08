import React, { useMemo, useState } from 'react';
import { ClipboardCheck, Camera, Check, XCircle, Plus } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWmsData } from '../contexts/WmsDataContext';
import { useToast } from '../contexts/ToastContext';
import {
  STOCK_COUNT_STATUS_LABELS,
  StockCount,
  StockCountLineItem,
} from '../types/wms';
import { approveOrRejectStockCount, saveStockCount } from '../services/wmsService';
import { formatThaiFirebaseError } from '../firebase/errorHandler';
import { formatNumber, formatTimestamp, toDateInputValue } from '../utils/formatters';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { ConfirmDialog } from '../components/ConfirmDialog';

export function StockCountPage() {
  const { userProfile, isAdmin } = useAuth();
  const {
    accessibleWarehouses,
    locations,
    products,
    inventory,
    stockCounts,
    settings,
  } = useWmsData();
  const { showToast } = useToast();

  const canCount = Boolean(isAdmin || userProfile?.permissions.canStockCount);
  const activeWarehouses = useMemo(
    () => accessibleWarehouses.filter((w) => w.status === 'active'),
    [accessibleWarehouses]
  );

  const [warehouseId, setWarehouseId] = useState(activeWarehouses[0]?.warehouseId || '');
  const [countDate, setCountDate] = useState(toDateInputValue());
  const [note, setNote] = useState('');
  const [items, setItems] = useState<StockCountLineItem[]>([]);
  const [editingCount, setEditingCount] = useState<StockCount | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [reviewTarget, setReviewTarget] = useState<{
    count: StockCount;
    decision: 'Approved' | 'Rejected';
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

  const loadWarehouseInventory = () => {
    if (!warehouseId) return;
    const rows = inventory
      .filter((inv) => inv.warehouseId === warehouseId)
      .map((inv): StockCountLineItem | null => {
        const prod = productMap.get(inv.productId);
        if (!prod) return null;
        return {
          productId: prod.productId,
          productCode: prod.productCode,
          productName: prod.productName,
          locationId: inv.locationId,
          locationName: locationMap.get(inv.locationId) || inv.locationId,
          unit: prod.unit,
          systemQuantity: inv.quantity,
          actualQuantity: inv.quantity,
          variance: 0,
          note: '',
        };
      })
      .filter((x): x is StockCountLineItem => Boolean(x));

    if (rows.length === 0) {
      showToast('info', 'ยังไม่มีรายการสต็อกในคลังที่เลือก');
      return;
    }
    setItems(rows);
  };

  const handleSave = async (status: 'Draft' | 'Submitted') => {
    if (!userProfile || submitting) return;
    const wh = activeWarehouses.find((w) => w.warehouseId === warehouseId);
    if (!wh) {
      showToast('error', 'กรุณาเลือกคลังสินค้า');
      return;
    }
    if (items.length === 0) {
      showToast('error', 'กรุณาโหลดหรือเพิ่มรายการสินค้าที่จะตรวจนับ');
      return;
    }

    setSubmitting(true);
    try {
      const docNo = await saveStockCount(
        {
          countId: editingCount?.countId,
          docPrefix: settings.docPrefixCount,
          warehouseId: wh.warehouseId,
          warehouseName: wh.warehouseName,
          countDate,
          items,
          status,
          note,
        },
        { uid: userProfile.uid, displayName: userProfile.displayName },
        editingCount || undefined
      );
      showToast(
        'success',
        status === 'Submitted'
          ? `ส่งผลตรวจนับ ${docNo} ให้ Admin ตรวจสอบแล้ว`
          : `บันทึกร่างตรวจนับ ${docNo} แล้ว`
      );
      setItems([]);
      setEditingCount(null);
      setNote('');
    } catch (err) {
      showToast('error', 'บันทึกผลตรวจนับไม่สำเร็จ', formatThaiFirebaseError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleReviewDecision = async () => {
    if (!reviewTarget || !userProfile) return;
    setSubmitting(true);
    try {
      await approveOrRejectStockCount(reviewTarget.count, reviewTarget.decision, {
        uid: userProfile.uid,
        displayName: userProfile.displayName,
      });
      showToast(
        'success',
        reviewTarget.decision === 'Approved'
          ? 'อนุมัติและปรับยอดสต็อกตามผลตรวจนับแล้ว'
          : 'ปฏิเสธผลตรวจนับแล้ว'
      );
    } catch (err) {
      showToast('error', 'ดำเนินการไม่สำเร็จ', formatThaiFirebaseError(err));
    } finally {
      setSubmitting(false);
      setReviewTarget(null);
    }
  };

  if (!canCount) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
        บัญชีของคุณไม่ได้รับสิทธิ์ในการตรวจนับสต็อก
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="w-5 h-5 text-blue-900" />
            <h2 className="text-base font-bold text-slate-900">
              {editingCount ? `แก้ไขรอบตรวจนับ ${editingCount.documentNumber}` : 'สร้างรอบตรวจนับสต็อกจริง'}
            </h2>
          </div>
          <span className="text-xs text-slate-500">ผลต่าง = ยอดตรวจนับจริง - ยอดตามระบบ</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">คลังสินค้า *</label>
            <select
              value={warehouseId}
              disabled={Boolean(editingCount)}
              onChange={(e) => {
                setWarehouseId(e.target.value);
                setItems([]);
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
            >
              <option value="">-- เลือกคลังสินค้า --</option>
              {activeWarehouses.map((w) => (
                <option key={w.warehouseId} value={w.warehouseId}>
                  {w.warehouseName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">วันที่ตรวจนับ *</label>
            <input
              type="date"
              value={countDate}
              onChange={(e) => setCountDate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={loadWarehouseInventory}
              disabled={!warehouseId || Boolean(editingCount)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              ดึงยอดสินค้าในคลัง
            </button>
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              disabled={!warehouseId}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-100 disabled:opacity-40 whitespace-nowrap"
            >
              <Camera className="w-4 h-4 text-blue-900" />
              สแกนนับ
            </button>
          </div>
        </div>

        <div className="border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3 font-semibold">สินค้า</th>
                <th className="py-2.5 px-3 font-semibold">ตำแหน่ง</th>
                <th className="py-2.5 px-3 font-semibold text-right">ยอดตามระบบ</th>
                <th className="py-2.5 px-3 font-semibold w-32 text-right">ยอดตรวจนับจริง</th>
                <th className="py-2.5 px-3 font-semibold text-right">ผลต่าง</th>
                <th className="py-2.5 px-3 font-semibold">หมายเหตุ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item, idx) => {
                const variance = Number(item.actualQuantity) - Number(item.systemQuantity);
                return (
                  <tr key={`${item.productId}_${item.locationId}`}>
                    <td className="py-2.5 px-3">
                      <p className="font-semibold text-slate-900">{item.productName}</p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {item.productCode} · {item.unit}
                      </p>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">{item.locationName}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {formatNumber(item.systemQuantity)}
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={item.actualQuantity}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value));
                          setItems((prev) =>
                            prev.map((it, i) =>
                              i === idx
                                ? { ...it, actualQuantity: val, variance: val - it.systemQuantity }
                                : it
                            )
                          );
                        }}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono text-right"
                      />
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold">
                      {variance === 0 ? (
                        <span className="text-emerald-700">0 (ตรง)</span>
                      ) : variance < 0 ? (
                        <span className="text-red-600">{variance} (ขาด)</span>
                      ) : (
                        <span className="text-amber-700">+{variance} (เกิน)</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="text"
                        value={item.note || ''}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((it, i) => (i === idx ? { ...it, note: e.target.value } : it))
                          )
                        }
                        placeholder="หมายเหตุ..."
                        className="w-full px-2 py-1.5 border border-slate-300 rounded"
                      />
                    </td>
                  </tr>
                );
              })}
              {items.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    คลิก "ดึงยอดสินค้าในคลัง" หรือ "สแกนนับ" เพื่อเริ่มตรวจนับ
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex-1 min-w-[220px]">
            <label className="block text-xs font-medium text-slate-700 mb-1">หมายเหตุรอบตรวจนับ</label>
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
              onClick={() => void handleSave('Draft')}
              disabled={submitting || items.length === 0}
              className="px-4 py-2.5 bg-white border border-slate-300 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50 disabled:opacity-50"
            >
              บันทึกร่าง
            </button>
            <button
              type="button"
              onClick={() => void handleSave('Submitted')}
              disabled={submitting || items.length === 0}
              className="px-4 py-2.5 bg-blue-900 text-white text-sm font-medium rounded-lg hover:bg-blue-950 disabled:opacity-50"
            >
              ส่งผลตรวจนับให้ Admin ตรวจสอบ
            </button>
          </div>
        </div>
      </div>

      {/* Stock Count History & Approval */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">ประวัติรอบตรวจนับสต็อก</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 font-semibold">เลขที่เอกสาร</th>
                <th className="py-3 px-4 font-semibold">คลังสินค้า</th>
                <th className="py-3 px-4 font-semibold">วันที่ตรวจนับ</th>
                <th className="py-3 px-4 font-semibold text-right">จำนวนรายการ / มีผลต่าง</th>
                <th className="py-3 px-4 font-semibold">ผู้ตรวจนับ</th>
                <th className="py-3 px-4 font-semibold">สถานะ</th>
                <th className="py-3 px-4 font-semibold text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {stockCounts.map((cnt) => {
                const diffCount = cnt.items.filter((i) => i.variance !== 0).length;
                return (
                  <tr key={cnt.countId} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                      {cnt.documentNumber}
                    </td>
                    <td className="py-3 px-4">{cnt.warehouseName || cnt.warehouseId}</td>
                    <td className="py-3 px-4 font-mono">{cnt.countDate}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {cnt.items.length} รายการ (ผลต่าง {diffCount})
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      <div>{cnt.createdByName}</div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        {formatTimestamp(cnt.createdAt)}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-semibold">
                      <span
                        className={
                          cnt.status === 'Approved'
                            ? 'text-emerald-700'
                            : cnt.status === 'Rejected'
                              ? 'text-red-600'
                              : cnt.status === 'Submitted'
                                ? 'text-amber-700'
                                : 'text-slate-700'
                        }
                      >
                        {STOCK_COUNT_STATUS_LABELS[cnt.status]}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {cnt.status === 'Draft' && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCount(cnt);
                              setWarehouseId(cnt.warehouseId);
                              setCountDate(cnt.countDate);
                              setItems(cnt.items);
                              setNote(cnt.note || '');
                            }}
                            className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded text-slate-700 font-medium"
                          >
                            เปิดนับต่อ
                          </button>
                        )}
                        {cnt.status === 'Submitted' && isAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setReviewTarget({ count: cnt, decision: 'Approved' })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-700 text-white rounded hover:bg-emerald-800"
                            >
                              <Check className="w-3.5 h-3.5" />
                              อนุมัติปรับยอด
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setReviewTarget({ count: cnt, decision: 'Rejected' })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-red-600 text-white rounded hover:bg-red-700"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              ปฏิเสธ
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {stockCounts.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    ยังไม่มีประวัติรอบตรวจนับสต็อก
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(reviewTarget)}
        title={
          reviewTarget?.decision === 'Approved'
            ? 'อนุมัติและปรับปรุงยอดสต็อก'
            : 'ปฏิเสธผลตรวจนับสต็อก'
        }
        description={
          reviewTarget?.decision === 'Approved'
            ? `ระบบจะปรับปรุงยอดคงเหลือในคลัง ${reviewTarget.count.warehouseName} ให้ตรงกับยอดตรวจนับจริงและบันทึกประวัติธุรกรรมทันที`
            : `ยืนยันปฏิเสธผลตรวจนับ ${reviewTarget?.count.documentNumber} ใช่หรือไม่?`
        }
        variant={reviewTarget?.decision === 'Rejected' ? 'danger' : 'primary'}
        loading={submitting}
        onConfirm={() => void handleReviewDecision()}
        onCancel={() => setReviewTarget(null)}
      />

      <BarcodeScannerModal
        open={scannerOpen}
        title="สแกนสินค้าเพื่อเพิ่มหรือนับในรายการ"
        onDetected={(code) => {
          const prod = products.find(
            (p) =>
              p.productCode.toLowerCase() === code.toLowerCase() ||
              p.barcode.toLowerCase() === code.toLowerCase() ||
              p.qrCode.toLowerCase() === code.toLowerCase()
          );
          if (!prod) {
            showToast('error', 'ไม่พบสินค้าจากรหัสที่สแกน');
            return;
          }
          const existingIdx = items.findIndex((i) => i.productId === prod.productId);
          if (existingIdx >= 0) {
            setItems((prev) =>
              prev.map((it, idx) =>
                idx === existingIdx
                  ? {
                      ...it,
                      actualQuantity: it.actualQuantity + 1,
                      variance: it.actualQuantity + 1 - it.systemQuantity,
                    }
                  : it
              )
            );
            showToast('success', `บวกจำนวนนับ ${prod.productName} (+1)`);
          } else {
            const inv = inventory.find(
              (i) => i.warehouseId === warehouseId && i.productId === prod.productId
            );
            const sysQty = inv?.quantity || 0;
            const locId = inv?.locationId || 'GENERAL';
            setItems((prev) => [
              ...prev,
              {
                productId: prod.productId,
                productCode: prod.productCode,
                productName: prod.productName,
                locationId: locId,
                locationName: locationMap.get(locId) || 'ตำแหน่งหลัก',
                unit: prod.unit,
                systemQuantity: sysQty,
                actualQuantity: 1,
                variance: 1 - sysQty,
                note: '',
              },
            ]);
            showToast('success', `เพิ่ม ${prod.productName} เข้ารายการตรวจนับแล้ว`);
          }
        }}
        onClose={() => setScannerOpen(false)}
      />
    </div>
  );
}
