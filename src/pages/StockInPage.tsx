import React, { useMemo, useState } from 'react';
import { Camera, Plus, Trash2, ArrowDownToLine, Upload, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWmsData } from '../contexts/WmsDataContext';
import { useToast } from '../contexts/ToastContext';
import { executeStockIn, StockInLineInput, uploadFileToStorage } from '../services/wmsService';
import { formatThaiFirebaseError } from '../firebase/errorHandler';
import { formatCurrency, formatNumber, formatTimestamp, toDateInputValue } from '../utils/formatters';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { ConfirmDialog } from '../components/ConfirmDialog';

interface DraftLine extends StockInLineInput {
  key: string;
  productCode: string;
  productName: string;
  unit: string;
}

export function StockInPage() {
  const { userProfile, isAdmin } = useAuth();
  const {
    products,
    accessibleWarehouses,
    locations,
    suppliers,
    transactions,
    settings,
  } = useWmsData();
  const { showToast } = useToast();

  const canStockIn = Boolean(isAdmin || userProfile?.permissions.canStockIn);

  const activeWarehouses = useMemo(
    () => accessibleWarehouses.filter((w) => w.status === 'active'),
    [accessibleWarehouses]
  );
  const activeProducts = useMemo(
    () => products.filter((p) => p.status === 'active'),
    [products]
  );

  const [warehouseId, setWarehouseId] = useState(activeWarehouses[0]?.warehouseId || '');
  const [supplierId, setSupplierId] = useState('');
  const [receiveDate, setReceiveDate] = useState(toDateInputValue());
  const [note, setNote] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [uploadingFile, setUploadingFile] = useState(false);

  const [productSearch, setProductSearch] = useState('');
  const [selectedProdId, setSelectedProdId] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);

  const [lines, setLines] = useState<DraftLine[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => `IN_${Date.now()}`);
  const [lastSuccessDoc, setLastSuccessDoc] = useState('');

  const warehouseLocations = useMemo(
    () => locations.filter((l) => l.warehouseId === warehouseId && l.status === 'active'),
    [locations, warehouseId]
  );

  const filteredProductOptions = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return activeProducts.slice(0, 40);
    return activeProducts.filter((p) =>
      `${p.productCode} ${p.productName} ${p.barcode} ${p.qrCode}`.toLowerCase().includes(q)
    );
  }, [activeProducts, productSearch]);

  const addProductLine = (prodId: string) => {
    const prod = activeProducts.find((p) => p.productId === prodId);
    if (!prod) {
      showToast('error', 'ไม่พบสินค้าที่เปิดใช้งานตรงกับรหัสนี้');
      return;
    }
    const defaultLoc = warehouseLocations[0];
    setLines((prev) => [
      ...prev,
      {
        key: `${prod.productId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        productId: prod.productId,
        productCode: prod.productCode,
        productName: prod.productName,
        unit: prod.unit,
        locationId: defaultLoc?.locationId || 'GENERAL',
        locationName: defaultLoc ? `${defaultLoc.locationCode} (${defaultLoc.locationName})` : 'ตำแหน่งหลัก',
        quantity: 1,
        unitCost: prod.costPrice,
        lotNumber: '',
        manufacturedDate: '',
        expiryDate: '',
      },
    ]);
    setSelectedProdId('');
    setProductSearch('');
  };

  const updateLine = (key: string, patch: Partial<DraftLine>) => {
    setLines((prev) => prev.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  };

  const removeLine = (key: string) => {
    setLines((prev) => prev.filter((l) => l.key !== key));
  };

  const handleUploadAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFile(true);
    try {
      const url = await uploadFileToStorage(file, 'stock_in_docs');
      setAttachmentUrl(url);
      showToast('success', 'แนบไฟล์เอกสารเรียบร้อย');
    } catch (err) {
      showToast('error', 'อัปโหลดไฟล์ไม่สำเร็จ', formatThaiFirebaseError(err));
    } finally {
      setUploadingFile(false);
    }
  };

  const handleOpenConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!warehouseId) {
      showToast('error', 'กรุณาเลือกคลังสินค้าปลายทาง');
      return;
    }
    if (lines.length === 0) {
      showToast('error', 'กรุณาเพิ่มรายการสินค้าอย่างน้อย 1 รายการ');
      return;
    }
    for (const line of lines) {
      if (!Number.isFinite(line.quantity) || line.quantity <= 0) {
        showToast('error', `จำนวนรับเข้าของ ${line.productName} ต้องมากกว่า 0`);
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
      const docNo = await executeStockIn(
        {
          idempotencyKey,
          docPrefix: settings.docPrefixIn,
          warehouseId: wh.warehouseId,
          warehouseName: wh.warehouseName,
          supplierId: supplierId || undefined,
          note: note ? `[วันที่รับ ${receiveDate}] ${note}` : `วันที่รับ ${receiveDate}`,
          attachmentUrl,
          items: lines.map((l) => ({
            productId: l.productId,
            locationId: l.locationId,
            locationName: l.locationName,
            quantity: Number(l.quantity),
            unitCost: Number(l.unitCost),
            lotNumber: l.lotNumber,
            manufacturedDate: l.manufacturedDate,
            expiryDate: l.expiryDate,
          })),
        },
        { uid: userProfile.uid, displayName: userProfile.displayName }
      );
      setLastSuccessDoc(docNo);
      setLines([]);
      setNote('');
      setAttachmentUrl('');
      setIdempotencyKey(`IN_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
      showToast('success', `บันทึกรับสินค้าเข้าเลขที่ ${docNo} เรียบร้อย`);
    } catch (err) {
      showToast('error', 'บันทึกรับสินค้าเข้าไม่สำเร็จ', formatThaiFirebaseError(err));
    } finally {
      setSubmitting(false);
      setConfirmOpen(false);
    }
  };

  const recentStockIns = useMemo(
    () => transactions.filter((t) => t.transactionType === 'STOCK_IN').slice(0, 12),
    [transactions]
  );

  if (!canStockIn) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
        บัญชีของคุณไม่ได้รับสิทธิ์ในการบันทึกรับสินค้าเข้า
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
              บันทึกรับสินค้าเข้าและปรับปรุงยอดสต็อกแบบ Atomic สำเร็จ เลขที่เอกสาร:{' '}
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
            <ArrowDownToLine className="w-5 h-5 text-emerald-700" />
            <h2 className="text-base font-bold text-slate-900">ใบบันทึกรับสินค้าเข้าคลัง (Stock In)</h2>
          </div>
          <span className="text-xs text-slate-500">ผู้รับ: {userProfile?.displayName}</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              คลังสินค้าปลายทาง *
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
            <label className="block text-xs font-medium text-slate-700 mb-1">ผู้จำหน่าย (Supplier)</label>
            <select
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">-- ไม่ระบุ / ผลิตเองภายในโรงงาน --</option>
              {suppliers
                .filter((s) => s.status === 'active')
                .map((s) => (
                  <option key={s.supplierId} value={s.supplierId}>
                    {s.supplierName}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">วันที่รับสินค้า *</label>
            <input
              type="date"
              value={receiveDate}
              onChange={(e) => setReceiveDate(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">เอกสารแนบ / รูปภาพ</label>
            <label className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-lg cursor-pointer">
              <Upload className="w-4 h-4" />
              {uploadingFile ? 'กำลังอัปโหลด...' : attachmentUrl ? 'แนบไฟล์แล้ว (เปลี่ยน)' : 'อัปโหลดเอกสารแนบ'}
              <input type="file" onChange={handleUploadAttachment} className="hidden" />
            </label>
          </div>
        </div>

        {/* Add Product Bar */}
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center gap-2.5">
          <input
            type="text"
            value={productSearch}
            onChange={(e) => setProductSearch(e.target.value)}
            placeholder="พิมพ์รหัส/ชื่อสินค้า เพื่อกรอง..."
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-w-[180px] flex-1"
          />
          <select
            value={selectedProdId}
            onChange={(e) => setSelectedProdId(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-w-[220px] flex-1"
          >
            <option value="">-- เลือกสินค้าที่ต้องการรับเข้า --</option>
            {filteredProductOptions.map((p) => (
              <option key={p.productId} value={p.productId}>
                [{p.productCode}] {p.productName} ({p.unit})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => selectedProdId && addProductLine(selectedProdId)}
            disabled={!selectedProdId || !warehouseId}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            เพิ่มรายการ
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

        {/* Lines Table */}
        <div className="border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3 font-semibold">สินค้า</th>
                <th className="py-2.5 px-3 font-semibold">ตำแหน่งจัดเก็บ</th>
                <th className="py-2.5 px-3 font-semibold w-28">จำนวนรับเข้า</th>
                <th className="py-2.5 px-3 font-semibold w-28">ราคาทุน/หน่วย</th>
                <th className="py-2.5 px-3 font-semibold w-32">Lot Number</th>
                <th className="py-2.5 px-3 font-semibold w-32">วันหมดอายุ</th>
                <th className="py-2.5 px-3 font-semibold text-right">ลบ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lines.map((line) => (
                <tr key={line.key}>
                  <td className="py-2.5 px-3">
                    <p className="font-semibold text-slate-900">{line.productName}</p>
                    <p className="font-mono text-[11px] text-slate-500">
                      {line.productCode} · {line.unit}
                    </p>
                  </td>
                  <td className="py-2.5 px-3">
                    {warehouseLocations.length > 0 ? (
                      <select
                        value={line.locationId}
                        onChange={(e) => {
                          const loc = warehouseLocations.find((l) => l.locationId === e.target.value);
                          updateLine(line.key, {
                            locationId: e.target.value,
                            locationName: loc ? `${loc.locationCode} (${loc.locationName})` : 'ตำแหน่งหลัก',
                          });
                        }}
                        className="px-2 py-1.5 border border-slate-300 rounded bg-white w-full"
                      >
                        {warehouseLocations.map((l) => (
                          <option key={l.locationId} value={l.locationId}>
                            {l.locationCode} ({l.locationName})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-slate-500">ตำแหน่งหลัก (GENERAL)</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3">
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      value={line.quantity}
                      onChange={(e) => updateLine(line.key, { quantity: Number(e.target.value) })}
                      className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono text-right"
                    />
                  </td>
                  <td className="py-2.5 px-3">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={line.unitCost}
                      onChange={(e) => updateLine(line.key, { unitCost: Number(e.target.value) })}
                      className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono text-right"
                    />
                  </td>
                  <td className="py-2.5 px-3">
                    <input
                      type="text"
                      value={line.lotNumber || ''}
                      onChange={(e) => updateLine(line.key, { lotNumber: e.target.value })}
                      placeholder="LOT-..."
                      className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono"
                    />
                  </td>
                  <td className="py-2.5 px-3">
                    <input
                      type="date"
                      value={line.expiryDate || ''}
                      onChange={(e) => updateLine(line.key, { expiryDate: e.target.value })}
                      className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono"
                    />
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => removeLine(line.key)}
                      className="p-1 text-red-600 hover:bg-red-50 rounded"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
              {lines.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    ยังไม่มีรายการสินค้า กดเลือกสินค้าหรือสแกนบาร์โค้ดเพื่อเพิ่มรายการรับเข้า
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
              placeholder="เลขที่ใบสั่งซื้อ PO / เลขที่ใบส่งของ..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <button
            type="submit"
            disabled={submitting || lines.length === 0}
            className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            ตรวจสอบและยืนยันรับสินค้าเข้า
          </button>
        </div>
      </form>

      {/* Recent Stock In Ledger */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">รายการรับสินค้าเข้าล่าสุด</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-semibold">เลขที่เอกสาร</th>
                <th className="py-2.5 px-4 font-semibold">สินค้า</th>
                <th className="py-2.5 px-4 font-semibold">คลัง / ตำแหน่ง</th>
                <th className="py-2.5 px-4 font-semibold text-right">จำนวนรับ</th>
                <th className="py-2.5 px-4 font-semibold text-right">ยอดหลังรับ</th>
                <th className="py-2.5 px-4 font-semibold text-right">ราคาทุน/หน่วย</th>
                <th className="py-2.5 px-4 font-semibold">ผู้ดำเนินการ</th>
                <th className="py-2.5 px-4 font-semibold">วันเวลา</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentStockIns.map((tx) => (
                <tr key={tx.transactionId} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono">{tx.documentNumber}</td>
                  <td className="py-2.5 px-4 font-medium text-slate-900">
                    {tx.productName || tx.productId}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600">
                    {tx.warehouseName} · {tx.locationName}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                    +{formatNumber(tx.quantityIn)} {tx.unit}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {formatNumber(tx.newBalance)} {tx.unit}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {formatCurrency(tx.unitCost || 0, settings.currency)}
                  </td>
                  <td className="py-2.5 px-4 text-slate-700">{tx.performedByName}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-500">
                    {formatTimestamp(tx.createdAt)}
                  </td>
                </tr>
              ))}
              {recentStockIns.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    ยังไม่มีรายการรับสินค้าเข้า
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="ยืนยันการรับสินค้าเข้าคลัง"
        description={`ระบบจะบันทึกเอกสารรับสินค้าเข้า ${lines.length} รายการ และเพิ่มยอดสต็อกในคลังทันที ต้องการดำเนินการต่อหรือไม่?`}
        confirmLabel="ยืนยันรับสินค้าเข้า"
        loading={submitting}
        onConfirm={() => void handleConfirmSubmit()}
        onCancel={() => setConfirmOpen(false)}
      />

      <BarcodeScannerModal
        open={scannerOpen}
        title="สแกนสินค้าเพื่อรับเข้าคลัง"
        onDetected={(code) => {
          const found = activeProducts.find(
            (p) =>
              p.productCode.toLowerCase() === code.toLowerCase() ||
              p.barcode.toLowerCase() === code.toLowerCase() ||
              p.qrCode.toLowerCase() === code.toLowerCase()
          );
          if (found) {
            addProductLine(found.productId);
            showToast('success', `เพิ่มสินค้า ${found.productName} แล้ว`);
          } else {
            showToast('error', 'ไม่พบสินค้าจากรหัสที่สแกน', `รหัส: ${code}`);
          }
        }}
        onClose={() => setScannerOpen(false)}
      />
    </div>
  );
}
