import { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas-pro';
import { FileSpreadsheet, FileText, Printer, RefreshCw } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWmsData } from '../contexts/WmsDataContext';
import { useToast } from '../contexts/ToastContext';
import {
  AuditLog,
  STOCK_COUNT_STATUS_LABELS,
  StockTransaction,
  TRANSACTION_TYPE_LABELS,
  TRANSFER_STATUS_LABELS,
} from '../types/wms';
import { fetchAuditLogs, fetchTransactions } from '../services/wmsService';
import { formatThaiFirebaseError } from '../firebase/errorHandler';
import { formatCurrency, formatNumber, formatTimestamp, toDateInputValue } from '../utils/formatters';

type ReportType =
  | 'INVENTORY_SUMMARY'
  | 'INVENTORY_BY_WAREHOUSE'
  | 'STOCK_IN'
  | 'STOCK_OUT'
  | 'TRANSFERS'
  | 'LOW_STOCK'
  | 'OUT_OF_STOCK'
  | 'INVENTORY_VALUATION'
  | 'MOVEMENT_HISTORY'
  | 'STOCK_COUNT'
  | 'USER_ACTIVITY';

const REPORT_OPTIONS: Array<{ id: ReportType; label: string }> = [
  { id: 'INVENTORY_SUMMARY', label: '1. รายงานสินค้าคงเหลือ' },
  { id: 'INVENTORY_BY_WAREHOUSE', label: '2. รายงานสินค้าคงเหลือแยกตามคลัง' },
  { id: 'STOCK_IN', label: '3. รายงานสินค้ารับเข้า' },
  { id: 'STOCK_OUT', label: '4. รายงานสินค้าเบิกออก' },
  { id: 'TRANSFERS', label: '5. รายงานการโอนย้าย' },
  { id: 'LOW_STOCK', label: '6. รายงานสินค้าต่ำกว่าจำนวนขั้นต่ำ' },
  { id: 'OUT_OF_STOCK', label: '7. รายงานสินค้าหมดสต็อก' },
  { id: 'INVENTORY_VALUATION', label: '8. รายงานมูลค่าสินค้าคงเหลือ' },
  { id: 'MOVEMENT_HISTORY', label: '9. รายงานประวัติการเคลื่อนไหว' },
  { id: 'STOCK_COUNT', label: '10. รายงานการตรวจนับสต็อก' },
  { id: 'USER_ACTIVITY', label: '11. รายงานการใช้งานของผู้ใช้งาน' },
];

export function ReportsPage() {
  const { userProfile, isAdmin } = useAuth();
  const {
    products,
    categories,
    accessibleWarehouses,
    locations,
    inventory,
    transfers,
    stockCounts,
    transactions: liveTransactions,
    settings,
  } = useWmsData();
  const { showToast } = useToast();

  const [reportType, setReportType] = useState<ReportType>('INVENTORY_SUMMARY');
  const [warehouseFilter, setWarehouseFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return toDateInputValue(d);
  });
  const [endDate, setEndDate] = useState(() => toDateInputValue());

  const [txData, setTxData] = useState<StockTransaction[]>(liveTransactions);
  const [auditData, setAuditData] = useState<AuditLog[]>([]);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const reportAreaRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setTxData(liveTransactions);
  }, [liveTransactions]);

  const loadRemoteData = async () => {
    if (!userProfile) return;
    setLoadingRemote(true);
    try {
      const txs = await fetchTransactions({
        canAccessAllWarehouses: Boolean(isAdmin || userProfile.canAccessAllWarehouses),
        warehouseIds: userProfile.allowedWarehouseIds,
        startDate: startDate ? new Date(`${startDate}T00:00:00`) : undefined,
        endDate: endDate ? new Date(`${endDate}T23:59:59`) : undefined,
        maxLimit: 500,
      });
      setTxData(txs);

      if (isAdmin) {
        const logs = await fetchAuditLogs(300);
        setAuditData(logs);
      }
      showToast('success', 'อัปเดตข้อมูลรายงานจาก Firestore แล้ว');
    } catch (err) {
      showToast('error', 'โหลดข้อมูลรายงานไม่สำเร็จ', formatThaiFirebaseError(err));
    } finally {
      setLoadingRemote(false);
    }
  };

  useEffect(() => {
    if (reportType === 'USER_ACTIVITY' && isAdmin && auditData.length === 0) {
      void fetchAuditLogs(300).then(setAuditData).catch(() => {});
    }
  }, [reportType, isAdmin, auditData.length]);

  const productMap = useMemo(() => {
    const m = new Map<string, (typeof products)[number]>();
    products.forEach((p) => m.set(p.productId, p));
    return m;
  }, [products]);

  const categoryMap = useMemo(() => {
    const m = new Map<string, string>();
    categories.forEach((c) => m.set(c.categoryId, c.categoryName));
    return m;
  }, [categories]);

  const warehouseMap = useMemo(() => {
    const m = new Map<string, string>();
    accessibleWarehouses.forEach((w) => m.set(w.warehouseId, w.warehouseName));
    return m;
  }, [accessibleWarehouses]);

  const locationMap = useMemo(() => {
    const m = new Map<string, string>();
    locations.forEach((l) => m.set(l.locationId, `${l.locationCode} (${l.locationName})`));
    return m;
  }, [locations]);

  // Build tabular dataset dynamically from live Firestore state
  const { headers, rows } = useMemo((): {
    headers: string[];
    rows: Array<Array<string | number>>;
  } => {
    const q = search.trim().toLowerCase();
    const startMs = startDate ? new Date(`${startDate}T00:00:00`).getTime() : 0;
    const endMs = endDate ? new Date(`${endDate}T23:59:59`).getTime() : Number.MAX_SAFE_INTEGER;

    const filterTx = (typeFilter?: string) =>
      txData.filter((tx) => {
        if (typeFilter && tx.transactionType !== typeFilter) return false;
        if (warehouseFilter !== 'ALL' && tx.warehouseId !== warehouseFilter) return false;
        const prod = productMap.get(tx.productId);
        if (categoryFilter !== 'ALL' && prod?.categoryId !== categoryFilter) return false;
        const ms = tx.createdAt?.toMillis() || 0;
        if (ms && (ms < startMs || ms > endMs)) return false;
        if (q) {
          const hay = `${tx.documentNumber} ${tx.productCode || ''} ${tx.productName || ''} ${tx.performedByName}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

    switch (reportType) {
      case 'INVENTORY_SUMMARY': {
        const hdrs = ['รหัสสินค้า', 'ชื่อสินค้า', 'หมวดหมู่', 'หน่วย', 'คงเหลือรวม', 'ขั้นต่ำ', 'มูลค่ารวม'];
        const list = products
          .filter((p) => (categoryFilter === 'ALL' ? true : p.categoryId === categoryFilter))
          .filter((p) =>
            q ? `${p.productCode} ${p.productName}`.toLowerCase().includes(q) : true
          )
          .map((p) => {
            const qty = inventory
              .filter(
                (i) =>
                  i.productId === p.productId &&
                  (warehouseFilter === 'ALL' || i.warehouseId === warehouseFilter)
              )
              .reduce((s, i) => s + i.quantity, 0);
            return [
              p.productCode,
              p.productName,
              categoryMap.get(p.categoryId) || '-',
              p.unit,
              qty,
              p.minimumStock,
              Number((qty * p.costPrice).toFixed(2)),
            ];
          });
        return { headers: hdrs, rows: list };
      }

      case 'INVENTORY_BY_WAREHOUSE': {
        const hdrs = ['คลังสินค้า', 'ตำแหน่งจัดเก็บ', 'รหัสสินค้า', 'ชื่อสินค้า', 'คงเหลือ', 'พร้อมเบิก', 'หน่วย'];
        const list = inventory
          .filter((i) => (warehouseFilter === 'ALL' ? true : i.warehouseId === warehouseFilter))
          .filter((i) => {
            const prod = productMap.get(i.productId);
            if (categoryFilter !== 'ALL' && prod?.categoryId !== categoryFilter) return false;
            if (q) {
              const hay = `${prod?.productCode || ''} ${prod?.productName || ''}`.toLowerCase();
              if (!hay.includes(q)) return false;
            }
            return true;
          })
          .map((i) => {
            const prod = productMap.get(i.productId);
            return [
              warehouseMap.get(i.warehouseId) || i.warehouseId,
              locationMap.get(i.locationId) || i.locationId,
              prod?.productCode || '-',
              prod?.productName || i.productId,
              i.quantity,
              i.availableQuantity,
              prod?.unit || '-',
            ];
          });
        return { headers: hdrs, rows: list };
      }

      case 'STOCK_IN': {
        const hdrs = ['เลขที่เอกสาร', 'วันเวลา', 'รหัสสินค้า', 'ชื่อสินค้า', 'คลังสินค้า', 'จำนวนรับเข้า', 'ราคาทุน/หน่วย', 'ผู้บันทึก'];
        const list = filterTx('STOCK_IN').map((tx) => [
          tx.documentNumber,
          formatTimestamp(tx.createdAt),
          tx.productCode || '-',
          tx.productName || tx.productId,
          tx.warehouseName || tx.warehouseId,
          tx.quantityIn,
          tx.unitCost || 0,
          tx.performedByName,
        ]);
        return { headers: hdrs, rows: list };
      }

      case 'STOCK_OUT': {
        const hdrs = ['เลขที่เอกสาร', 'วันเวลา', 'รหัสสินค้า', 'ชื่อสินค้า', 'คลังสินค้า', 'แผนกที่เบิก', 'จำนวนเบิกออก', 'ผู้เบิก'];
        const list = filterTx('STOCK_OUT').map((tx) => [
          tx.documentNumber,
          formatTimestamp(tx.createdAt),
          tx.productCode || '-',
          tx.productName || tx.productId,
          tx.warehouseName || tx.warehouseId,
          tx.department || '-',
          tx.quantityOut,
          tx.performedByName,
        ]);
        return { headers: hdrs, rows: list };
      }

      case 'TRANSFERS': {
        const hdrs = ['เลขที่ใบโอน', 'วันที่โอน', 'คลังต้นทาง', 'คลังปลายทาง', 'จำนวนรายการ', 'ผู้ขอโอน', 'สถานะ'];
        const list = transfers
          .filter((tr) => {
            if (
              warehouseFilter !== 'ALL' &&
              tr.sourceWarehouseId !== warehouseFilter &&
              tr.destinationWarehouseId !== warehouseFilter
            )
              return false;
            if (q && !tr.documentNumber.toLowerCase().includes(q)) return false;
            return true;
          })
          .map((tr) => [
            tr.documentNumber,
            tr.transferDate,
            tr.sourceWarehouseName || tr.sourceWarehouseId,
            tr.destinationWarehouseName || tr.destinationWarehouseId,
            tr.items.length,
            tr.requestedByName,
            TRANSFER_STATUS_LABELS[tr.status],
          ]);
        return { headers: hdrs, rows: list };
      }

      case 'LOW_STOCK': {
        const hdrs = ['คลังสินค้า', 'รหัสสินค้า', 'ชื่อสินค้า', 'คงเหลือพร้อมเบิก', 'จำนวนขั้นต่ำ', 'ขาดอีก', 'หน่วย'];
        const list = inventory
          .filter((i) => (warehouseFilter === 'ALL' ? true : i.warehouseId === warehouseFilter))
          .filter((i) => i.availableQuantity > 0 && i.availableQuantity <= i.minimumStock)
          .map((i) => {
            const prod = productMap.get(i.productId);
            return [
              warehouseMap.get(i.warehouseId) || i.warehouseId,
              prod?.productCode || '-',
              prod?.productName || i.productId,
              i.availableQuantity,
              i.minimumStock,
              Math.max(0, i.minimumStock - i.availableQuantity),
              prod?.unit || '-',
            ];
          });
        return { headers: hdrs, rows: list };
      }

      case 'OUT_OF_STOCK': {
        const hdrs = ['คลังสินค้า', 'รหัสสินค้า', 'ชื่อสินค้า', 'จำนวนขั้นต่ำที่ตั้งไว้', 'หน่วย'];
        const list = inventory
          .filter((i) => (warehouseFilter === 'ALL' ? true : i.warehouseId === warehouseFilter))
          .filter((i) => i.availableQuantity <= 0)
          .map((i) => {
            const prod = productMap.get(i.productId);
            return [
              warehouseMap.get(i.warehouseId) || i.warehouseId,
              prod?.productCode || '-',
              prod?.productName || i.productId,
              i.minimumStock,
              prod?.unit || '-',
            ];
          });
        return { headers: hdrs, rows: list };
      }

      case 'INVENTORY_VALUATION': {
        const hdrs = ['หมวดหมู่', 'จำนวนรายการสต็อก', 'จำนวนชิ้นรวม', `มูลค่ารวม (${settings.currency})`];
        const byCat = new Map<string, { items: number; qty: number; val: number }>();
        inventory
          .filter((i) => (warehouseFilter === 'ALL' ? true : i.warehouseId === warehouseFilter))
          .forEach((i) => {
            const prod = productMap.get(i.productId);
            if (!prod) return;
            if (categoryFilter !== 'ALL' && prod.categoryId !== categoryFilter) return;
            const catName = categoryMap.get(prod.categoryId) || 'ไม่ระบุหมวดหมู่';
            const cur = byCat.get(catName) || { items: 0, qty: 0, val: 0 };
            cur.items += 1;
            cur.qty += i.quantity;
            cur.val += i.quantity * prod.costPrice;
            byCat.set(catName, cur);
          });
        return {
          headers: hdrs,
          rows: Array.from(byCat.entries()).map(([name, v]) => [
            name,
            v.items,
            v.qty,
            Number(v.val.toFixed(2)),
          ]),
        };
      }

      case 'MOVEMENT_HISTORY': {
        const hdrs = ['เลขที่เอกสาร', 'วันเวลา', 'ประเภท', 'สินค้า', 'คลัง', 'เข้า', 'ออก', 'คงเหลือหลัง', 'ผู้ทำรายการ'];
        const list = filterTx().map((tx) => [
          tx.documentNumber,
          formatTimestamp(tx.createdAt),
          TRANSACTION_TYPE_LABELS[tx.transactionType],
          tx.productName || tx.productId,
          tx.warehouseName || tx.warehouseId,
          tx.quantityIn,
          tx.quantityOut,
          tx.newBalance,
          tx.performedByName,
        ]);
        return { headers: hdrs, rows: list };
      }

      case 'STOCK_COUNT': {
        const hdrs = ['เลขที่ตรวจนับ', 'วันที่ตรวจนับ', 'คลังสินค้า', 'จำนวนรายการ', 'รายการที่มีผลต่าง', 'ผู้ตรวจนับ', 'สถานะ'];
        const list = stockCounts
          .filter((c) => (warehouseFilter === 'ALL' ? true : c.warehouseId === warehouseFilter))
          .map((c) => [
            c.documentNumber,
            c.countDate,
            c.warehouseName || c.warehouseId,
            c.items.length,
            c.items.filter((i) => i.variance !== 0).length,
            c.createdByName,
            STOCK_COUNT_STATUS_LABELS[c.status],
          ]);
        return { headers: hdrs, rows: list };
      }

      case 'USER_ACTIVITY': {
        const hdrs = ['ผู้ใช้งาน', 'จำนวนธุรกรรมสต็อก', 'จำนวนเหตุการณ์ Audit Log', 'กิจกรรมล่าสุด'];
        const map = new Map<string, { txCount: number; audCount: number; lastDate: string }>();
        txData.forEach((tx) => {
          const name = tx.performedByName || tx.performedBy;
          const cur = map.get(name) || { txCount: 0, audCount: 0, lastDate: '-' };
          cur.txCount += 1;
          const d = formatTimestamp(tx.createdAt);
          if (cur.lastDate === '-') cur.lastDate = d;
          map.set(name, cur);
        });
        auditData.forEach((aud) => {
          const name = aud.userName || aud.userId;
          const cur = map.get(name) || { txCount: 0, audCount: 0, lastDate: '-' };
          cur.audCount += 1;
          if (cur.lastDate === '-') cur.lastDate = formatTimestamp(aud.createdAt);
          map.set(name, cur);
        });
        return {
          headers: hdrs,
          rows: Array.from(map.entries()).map(([name, s]) => [
            name,
            s.txCount,
            s.audCount,
            s.lastDate,
          ]),
        };
      }
    }
  }, [
    reportType,
    products,
    inventory,
    txData,
    transfers,
    stockCounts,
    auditData,
    warehouseFilter,
    categoryFilter,
    search,
    startDate,
    endDate,
    productMap,
    categoryMap,
    warehouseMap,
    locationMap,
    settings.currency,
  ]);

  const currentReportTitle =
    REPORT_OPTIONS.find((o) => o.id === reportType)?.label || 'รายงาน';

  const handleExportExcel = () => {
    const wsData = [headers, ...rows];
    const ws = XLSX.utils.aoa_to_sheet(wsData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Report');
    XLSX.writeFile(wb, `WMS_${reportType}_${toDateInputValue()}.xlsx`);
    showToast('success', 'ส่งออกไฟล์ Excel (.xlsx) เรียบร้อย');
  };

  const handleExportPdf = async () => {
    if (!reportAreaRef.current) return;
    setExportingPdf(true);
    try {
      const canvas = await html2canvas(reportAreaRef.current, {
        scale: 2,
        backgroundColor: '#ffffff',
      });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({
        orientation: 'landscape',
        unit: 'mm',
        format: 'a4',
      });
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, Math.min(pdfHeight, pdf.internal.pageSize.getHeight()));
      pdf.save(`WMS_${reportType}_${toDateInputValue()}.pdf`);
      showToast('success', 'ส่งออกไฟล์ PDF ภาษาไทยเรียบร้อย');
    } catch (err) {
      showToast('error', 'ส่งออก PDF ไม่สำเร็จ', String(err));
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value as ReportType)}
              className="px-3 py-2 text-sm font-semibold text-slate-900 border border-slate-300 rounded-lg bg-white min-w-[260px]"
            >
              {REPORT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => void loadRemoteData()}
              disabled={loadingRemote}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium rounded-lg"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingRemote ? 'animate-spin' : ''}`} />
              ดึงข้อมูลล่าสุดจาก Firestore
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium rounded-lg whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Export Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => void handleExportPdf()}
              disabled={exportingPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-900 hover:bg-blue-950 text-white text-xs font-medium rounded-lg whitespace-nowrap disabled:opacity-50"
            >
              <FileText className="w-4 h-4" />
              {exportingPdf ? 'กำลังสร้าง PDF...' : 'Export PDF'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-medium rounded-lg whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              พิมพ์รายงาน
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาในรายงาน..."
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
          <select
            value={warehouseFilter}
            onChange={(e) => setWarehouseFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">ทุกคลังสินค้า</option>
            {accessibleWarehouses.map((w) => (
              <option key={w.warehouseId} value={w.warehouseId}>
                {w.warehouseName}
              </option>
            ))}
          </select>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">ทุกหมวดหมู่</option>
            {categories.map((c) => (
              <option key={c.categoryId} value={c.categoryId}>
                {c.categoryName}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
          />
        </div>
      </div>

      {/* Printable & Exportable Thai Report Sheet */}
      <div
        ref={reportAreaRef}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <p className="text-xs font-semibold text-slate-500">{settings.factoryName}</p>
            <h2 className="text-lg font-bold text-slate-900 mt-0.5">{currentReportTitle}</h2>
            <p className="text-xs text-slate-500 mt-1">
              ช่วงวันที่: {startDate} ถึง {endDate} · คลัง:{' '}
              {warehouseFilter === 'ALL' ? 'ทั้งหมด' : warehouseMap.get(warehouseFilter)} · พิมพ์โดย:{' '}
              {userProfile?.displayName}
            </p>
          </div>
          <div className="text-right text-xs text-slate-500 font-mono">
            <p>จำนวนทั้งหมด: {rows.length} รายการ</p>
            <p>ออกรายงาน: {formatTimestamp(new Date())}</p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-slate-100 text-slate-700 border-y border-slate-300">
                {headers.map((h, i) => (
                  <th key={i} className="py-2.5 px-3 font-semibold whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-slate-50">
                  {row.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className={`py-2 px-3 ${
                        typeof cell === 'number' ? 'font-mono tabular-nums' : 'text-slate-800'
                      }`}
                    >
                      {typeof cell === 'number'
                        ? reportType === 'INVENTORY_VALUATION' && cIdx === 3
                          ? formatCurrency(cell, settings.currency)
                          : formatNumber(cell)
                        : cell}
                    </td>
                  ))}
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={headers.length} className="py-10 text-center text-slate-400">
                    ไม่พบข้อมูลตามเงื่อนไขรายงานที่เลือก
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {settings.reportFooterNote && (
          <p className="text-[11px] text-slate-400 pt-3 border-t border-slate-100">
            {settings.reportFooterNote}
          </p>
        )}
      </div>
    </div>
  );
}
