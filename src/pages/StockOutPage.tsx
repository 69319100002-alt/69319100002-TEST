import React, { useMemo, useState } from 'react';
import { Camera, Plus, Trash2, ArrowUpFromLine, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWmsData } from '../contexts/WmsDataContext';
import { useToast } from '../contexts/ToastContext';
import { executeStockOut } from '../services/wmsService';
import { formatThaiFirebaseError } from '../firebase/errorHandler';
import { formatNumber, formatTimestamp, toDateInputValue } from '../utils/formatters';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { ConfirmDialog } from '../components/ConfirmDialog';

interface OutDraftLine {
  key: string;
  inventoryId: string;
  productId: string;
  productCode: string;
  productName: string;
  locationId: string;
  locationName: string;
  unit: string;
  availableQuantity: number;
  quantity: number;
}

export function StockOutPage() {
  const { userProfile, isAdmin } = useAuth();
  const {
    products,
    accessibleWarehouses,
    locations,
    inventory,
    transactions,
    settings,
  } = useWmsData();
  const { showToast } = useToast();

  const canStockOut = Boolean(isAdmin || userProfile?.permissions.canStockOut);

  const activeWarehouses = useMemo(
    () => accessibleWarehouses.filter((w) => w.status === 'active'),
    [accessibleWarehouses]
  );

  const [warehouseId, setWarehouseId] = useState(activeWarehouses[0]?.warehouseId || '');
  const [department, setDepartment] = useState('ฝ่ายผลิต');
  const [purpose, setPurpose] = useState('เบิกใช้วัตถุดิบในสายการผลิต');
  const [issueDate, setIssueDate] = useState(toDateInputValue());
  const [note, setNote] = useState('');

  const [selectedInvId, setSelectedInvId] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);

  const [lines, setLines] = useState<OutDraftLine[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => `OUT_${Date.now()}`);
  const [lastSuccessDoc, setLastSuccessDoc] = useState('');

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

  const warehouseInventory = useMemo(() => {
    return inventory.filter((inv) => {
      if (inv.warehouseId !== warehouseId) return false;
      if (inv.availableQuantity <= 0) return false;
      const prod = productMap.get(inv.productId);
      if (!prod || prod.status !== 'active') return false;
      return true;
    });
  }, [inventory, warehouseId, productMap]);

  const addInventoryLine = (invId: string) => {
    const inv = warehouseInventory.find((i) => i.inventoryId === invId);
    if (!inv) return;
    if (lines.some((l) => l.inventoryId === inv.inventoryId)) {
      showToast('info', 'มีสินค้านี้อยู่ในรายการเบิกแล้ว');
      return;
    }
    const prod = productMap.get(inv.productId);
    if (!prod) return;

    setLines((prev) => [
      ...prev,
      {
        key: inv.inventoryId,
        inventoryId: inv.inventoryId,
        productId: prod.productId,
        productCode: prod.productCode,
        productName: prod.productName,
        locationId: inv.locationId,
        locationName: locationMap.get(inv.locationId) || inv.locationId,
        unit: prod.unit,
        availableQuantity: inv.availableQuantity,
        quantity: 1,
      },
    ]);
    setSelectedInvId('');
  };

  const handleOpenConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!warehouseId) {
      showToast('error', 'กรุณาเลือกคลังสินค้าต้นทาง');
      return;
    }
    if (!department.trim() || !purpose.trim()) {
      showToast('error', 'กรุณาระบุแผนกและวัตถุประสงค์การเบิก');
      return;
    }
    if (lines.length === 0) {
      showToast('error', 'กรุณาเพิ่มรายการเบิกสินค้าอย่างน้อย 1 รายการ');
      return;
    }
    for (const line of lines) {
      if (!Number.isFinite(line.quantity) || line.quantity <= 0) {
        showToast('error', `จำนวนเบิกของ ${line.productName} ต้องมากกว่า 0`);
        return;
      }
      if (line.quantity > line.availableQuantity) {
        showToast(
          'error',
          `ไม่สามารถเบิกเกินยอดคงเหลือของ ${line.productName} (พร้อมเบิก ${line.availableQuantity} ${line.unit})`
        );
        return;
      }
    }
    setConfirmOpen(true);
  };

  const handleConfirmSubmit = async () => {
    if (!userProfile || submitting) return;
    const wh = activeWarehouses.find((w) => w.warehouseId === warehouseId);
    if (!wh) return;

    setSubmitting(true);
    try {
      const docNo = await executeStockOut(
        {
          idempotencyKey,
          docPrefix: settings.docPrefixOut,
          warehouseId: wh.warehouseId,
          warehouseName: wh.warehouseName,
          department: department.trim(),
          purpose: purpose.trim(),
          note: note ? `[วันที่เบิก ${issueDate}] ${note}` : `วันที่เบิก ${issueDate}`,
          lowStockAlertEnabled: settings.lowStockAlertEnabled,
          items: lines.map((l) => ({
            productId: l.productId,
            locationId: l.locationId,
            locationName: l.locationName,
            quantity: Number(l.quantity),
          })),
        },
        { uid: userProfile.uid, displayName: userProfile.displayName }
      );
      setLastSuccessDoc(docNo);
      setLines([]);
      setNote('');
      setIdempotencyKey(`OUT_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
      showToast('success', `บันทึกเบิกสินค้าออกเลขที่ ${docNo} เรียบร้อย`);
    } catch (err) {
      showToast('error', 'บันทึกเบิกสินค้าไม่สำเร็จ', formatThaiFirebaseError(err));
    } finally {
      setSubmitting(false);
      setConfirmOpen(false);
    }
  };

  const recentStockOuts = useMemo(
    () => transactions.filter((t) => t.transactionType === 'STOCK_OUT').slice(0, 12),
    [transactions]
  );

  if (!canStockOut) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
        บัญชีของคุณไม่ได้รับสิทธิ์ในการบันทึกเบิกสินค้าออก
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {lastSuccessDoc && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-emerald-900">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>
              ตัดสต็อกและบันทึกประวัติเบิกสินค้าออกสำเร็จ เลขที่เอกสาร:{' '}
              <strong className="font-mono">{lastSuccessDoc}</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={() => setLastSuccessDoc('')}
            className="text-xs text-emerald-800 hover:underline"
          >
            ปิดแจ้งเตือน
          </button>
        </div>
      )}

      <form onSubmit={handleOpenConfirm} className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <ArrowUpFromLine className="w-5 h-5 text-blue-900" />
            <h2 className="text-base font-bold text-slate-900">ใบบันทึกเบิกสินค้าออกคลัง (Stock Out)</h2>
          </div>
          <span className="text-xs text-slate-500">ผู้เบิก: {userProfile?.displayName}</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              คลังสินค้าต้นทาง *
            </label>
            <select
              value={warehouseId}
              onChange={(e) => {
                setWarehouseId(e.target.value);
                setLines([]);
              }}
              required
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">-- เลือกคลังสินค้า --</option>
              {activeWarehouses.map((w) => (
                <option key={w.warehouseId} value={w.warehouseId}>
                  {w.warehouseName} ({w.warehouseCode})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">แผนกที่นำไปใช้ *</label>
            <input
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">วัตถุประสงค์ *</label>
            <input
              type="text"
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">วันที่เบิก *</label>
            <input
              type="date"
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>
        </div>

        {/* Select Available Stock */}
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center gap-2.5">
          <select
            value={selectedInvId}
            onChange={(e) => setSelectedInvId(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white flex-1 min-w-[240px]"
          >
            <option value="">-- เลือกสินค้าที่มีในคลังที่เลือก --</option>
            {warehouseInventory.map((inv) => {
              const prod = productMap.get(inv.productId);
              const locName = locationMap.get(inv.locationId) || inv.locationId;
              return (
                <option key={inv.inventoryId} value={inv.inventoryId}>
                  [{prod?.productCode}] {prod?.productName} · {locName} (คงเหลือ {inv.availableQuantity}{' '}
                  {prod?.unit})
                </option>
              );
            })}
          </select>

          <button
            type="button"
            onClick={() => selectedInvId && addInventoryLine(selectedInvId)}
            disabled={!selectedInvId}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            เพิ่มรายการเบิก
          </button>

          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            disabled={!warehouseId}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-100 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Camera className="w-4 h-4 text-blue-900" />
            สแกนบาร์โค้ด
          </button>
        </div>

        <div className="border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3 font-semibold">สินค้า</th>
                <th className="py-2.5 px-3 font-semibold">ตำแหน่งจัดเก็บ</th>
                <th className="py-2.5 px-3 font-semibold text-right">ยอดคงเหลือพร้อมเบิก</th>
                <th className="py-2.5 px-3 font-semibold w-36">จำนวนที่ต้องการเบิก</th>
                <th className="py-2.5 px-3 font-semibold text-right">ลบ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lines.map((line) => {
                const over = line.quantity > line.availableQuantity;
                return (
                  <tr key={line.key}>
                    <td className="py-2.5 px-3">
                      <p className="font-semibold text-slate-900">{line.productName}</p>
                      <p className="font-mono text-[11px] text-slate-500">{line.productCode}</p>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">{line.locationName}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700">
                      {formatNumber(line.availableQuantity)} {line.unit}
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="number"
                        min="0.01"
                        max={line.availableQuantity}
                        step="any"
                        value={line.quantity}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((item) =>
                              item.key === line.key
                                ? { ...item, quantity: Number(e.target.value) }
                                : item
                            )
                          )
                        }
                        className={`w-full px-2 py-1.5 border rounded font-mono text-right ${
                          over ? 'border-red-500 bg-red-50 text-red-700' : 'border-slate-300'
                        }`}
                      />
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => setLines((prev) => prev.filter((i) => i.key !== line.key))}
                        className="p-1 text-red-600 hover:bg-red-50 rounded"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {lines.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    ยังไม่มีรายการเบิกสินค้า
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="flex-1">
            <label className="block text-xs font-medium text-slate-700 mb-1">หมายเหตุ</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="เลขที่ใบสั่งผลิต (Job Order) / หมายเหตุเพิ่มเติม..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <button
            type="submit"
            disabled={submitting || lines.length === 0}
            className="px-5 py-2.5 bg-blue-900 hover:bg-blue-950 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            ตรวจสอบและยืนยันเบิกสินค้าออก
          </button>
        </div>
      </form>

      {/* Recent Stock Out */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">รายการเบิกสินค้าออกล่าสุด</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-semibold">เลขที่เอกสาร</th>
                <th className="py-2.5 px-4 font-semibold">สินค้า</th>
                <th className="py-2.5 px-4 font-semibold">คลัง / แผนก</th>
                <th className="py-2.5 px-4 font-semibold text-right">จำนวนเบิก</th>
                <th className="py-2.5 px-4 font-semibold text-right">คงเหลือหลังเบิก</th>
                <th className="py-2.5 px-4 font-semibold">ผู้เบิก</th>
                <th className="py-2.5 px-4 font-semibold">วันเวลา</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentStockOuts.map((tx) => (
                <tr key={tx.transactionId} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono">{tx.documentNumber}</td>
                  <td className="py-2.5 px-4 font-medium text-slate-900">
                    {tx.productName || tx.productId}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600">
                    {tx.warehouseName} · {tx.department || '-'}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-red-600">
                    -{formatNumber(tx.quantityOut)} {tx.unit}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {formatNumber(tx.newBalance)} {tx.unit}
                  </td>
                  <td className="py-2.5 px-4 text-slate-700">{tx.performedByName}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-500">
                    {formatTimestamp(tx.createdAt)}
                  </td>
                </tr>
              ))}
              {recentStockOuts.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    ยังไม่มีรายการเบิกสินค้าออก
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="ยืนยันการเบิกสินค้าออก"
        description={`ระบบจะตัดสต็อกจำนวน ${lines.length} รายการออกจากคลังทันที (ไม่สามารถแก้ไขย้อนหลังได้) ต้องการดำเนินการหรือไม่?`}
        confirmLabel="ยืนยันเบิกออก"
        loading={submitting}
        onConfirm={() => void handleConfirmSubmit()}
        onCancel={() => setConfirmOpen(false)}
      />

      <BarcodeScannerModal
        open={scannerOpen}
        title="สแกนบาร์โค้ดสินค้าเพื่อเบิกออก"
        onDetected={(code) => {
          const prod = products.find(
            (p) =>
              p.status === 'active' &&
              (p.productCode.toLowerCase() === code.toLowerCase() ||
                p.barcode.toLowerCase() === code.toLowerCase() ||
                p.qrCode.toLowerCase() === code.toLowerCase())
          );
          if (!prod) {
            showToast('error', 'ไม่พบสินค้าจากรหัสที่สแกน');
            return;
          }
          const inv = warehouseInventory.find((i) => i.productId === prod.productId);
          if (!inv) {
            showToast('error', `ไม่มีสต็อกพร้อมเบิกของ ${prod.productName} ในคลังนี้`);
            return;
          }
          addInventoryLine(inv.inventoryId);
          showToast('success', `เพิ่ม ${prod.productName} ในรายการเบิกแล้ว`);
        }}
        onClose={() => setScannerOpen(false)}
      />
    </div>
  );
}
