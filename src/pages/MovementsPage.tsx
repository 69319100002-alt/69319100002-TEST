import { useEffect, useMemo, useState } from 'react';
import { Search, RefreshCw, Lock } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWmsData } from '../contexts/WmsDataContext';
import {
  PRODUCT_TYPE_LABELS,
  StockTransaction,
  TRANSACTION_TYPE_LABELS,
} from '../types/wms';
import { fetchTransactions } from '../services/wmsService';
import { formatThaiFirebaseError } from '../firebase/errorHandler';
import { formatNumber, formatTimestamp, toDateInputValue } from '../utils/formatters';
import { Pagination } from '../components/Pagination';
import { useToast } from '../contexts/ToastContext';

const PAGE_SIZE = 20;

export function MovementsPage() {
  const { userProfile, isAdmin } = useAuth();
  const { accessibleWarehouses, products, transactions: liveTransactions } = useWmsData();
  const { showToast } = useToast();

  const [records, setRecords] = useState<StockTransaction[]>([]);
  const [fetching, setFetching] = useState(false);

  const [search, setSearch] = useState('');
  const [whFilter, setWhFilter] = useState('ALL');
  const [txTypeFilter, setTxTypeFilter] = useState('ALL');
  const [prodTypeFilter, setProdTypeFilter] = useState('ALL');
  const [performerFilter, setPerformerFilter] = useState('ALL');
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return toDateInputValue(d);
  });
  const [endDate, setEndDate] = useState(() => toDateInputValue());
  const [page, setPage] = useState(1);

  const productMap = useMemo(() => {
    const m = new Map<string, (typeof products)[number]>();
    products.forEach((p) => m.set(p.productId, p));
    return m;
  }, [products]);

  const loadHistory = async () => {
    if (!userProfile) return;
    setFetching(true);
    try {
      const data = await fetchTransactions({
        canAccessAllWarehouses: Boolean(isAdmin || userProfile.canAccessAllWarehouses),
        warehouseIds: userProfile.allowedWarehouseIds,
        startDate: startDate ? new Date(`${startDate}T00:00:00`) : undefined,
        endDate: endDate ? new Date(`${endDate}T23:59:59`) : undefined,
        maxLimit: 400,
      });
      setRecords(data);
    } catch (err) {
      showToast('error', 'โหลดประวัติการเคลื่อนไหวไม่สำเร็จ', formatThaiFirebaseError(err));
    } finally {
      setFetching(false);
    }
  };

  useEffect(() => {
    setRecords(liveTransactions);
  }, [liveTransactions]);

  const performers = useMemo(() => {
    const set = new Set<string>();
    records.forEach((r) => {
      if (r.performedByName) set.add(r.performedByName);
    });
    return Array.from(set);
  }, [records]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const startMs = startDate ? new Date(`${startDate}T00:00:00`).getTime() : 0;
    const endMs = endDate ? new Date(`${endDate}T23:59:59`).getTime() : Number.MAX_SAFE_INTEGER;

    return records.filter((tx) => {
      if (whFilter !== 'ALL' && tx.warehouseId !== whFilter) return false;
      if (txTypeFilter !== 'ALL' && tx.transactionType !== txTypeFilter) return false;
      if (performerFilter !== 'ALL' && tx.performedByName !== performerFilter) return false;
      if (prodTypeFilter !== 'ALL') {
        const prod = productMap.get(tx.productId);
        if (prod?.productType !== prodTypeFilter) return false;
      }
      const ms = tx.createdAt?.toMillis() || 0;
      if (ms && (ms < startMs || ms > endMs)) return false;

      if (q) {
        const hay = `${tx.documentNumber} ${tx.productCode || ''} ${tx.productName || ''} ${tx.performedByName} ${tx.note || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    records,
    whFilter,
    txTypeFilter,
    performerFilter,
    prodTypeFilter,
    startDate,
    endDate,
    search,
    productMap,
  ]);

  const paged = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="ค้นหาเลขที่เอกสาร, รหัสสินค้า, ชื่อสินค้า..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>
          <div className="flex items-center gap-3 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1">
              <Lock className="w-3.5 h-3.5 text-slate-400" />
              ข้อมูลธุรกรรมแบบ Append-Only (ห้ามแก้ไข/ลบ)
            </span>
            <button
              type="button"
              onClick={() => void loadHistory()}
              disabled={fetching}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${fetching ? 'animate-spin' : ''}`} />
              ดึงข้อมูลตามช่วงวันที่
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <input
            type="date"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
          />
          <select
            value={whFilter}
            onChange={(e) => {
              setWhFilter(e.target.value);
              setPage(1);
            }}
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
            value={txTypeFilter}
            onChange={(e) => {
              setTxTypeFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">ทุกประเภทธุรกรรม</option>
            {Object.entries(TRANSACTION_TYPE_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
          <select
            value={prodTypeFilter}
            onChange={(e) => {
              setProdTypeFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">ทุกประเภทสินค้า</option>
            {Object.entries(PRODUCT_TYPE_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
          <select
            value={performerFilter}
            onChange={(e) => {
              setPerformerFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">ผู้ทำรายการทั้งหมด</option>
            {performers.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 font-semibold">เลขที่เอกสาร</th>
                <th className="py-3 px-4 font-semibold">วันเวลา</th>
                <th className="py-3 px-4 font-semibold">ประเภท</th>
                <th className="py-3 px-4 font-semibold">สินค้า</th>
                <th className="py-3 px-4 font-semibold">คลัง / ตำแหน่ง</th>
                <th className="py-3 px-4 font-semibold text-right">เข้า</th>
                <th className="py-3 px-4 font-semibold text-right">ออก</th>
                <th className="py-3 px-4 font-semibold text-right">ก่อน → หลัง</th>
                <th className="py-3 px-4 font-semibold">ผู้ดำเนินการ</th>
                <th className="py-3 px-4 font-semibold">หมายเหตุ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paged.map((tx) => (
                <tr key={tx.transactionId} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono font-medium text-slate-900">
                    {tx.documentNumber}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">
                    {formatTimestamp(tx.createdAt)}
                  </td>
                  <td className="py-2.5 px-4 font-medium text-slate-800 whitespace-nowrap">
                    {TRANSACTION_TYPE_LABELS[tx.transactionType]}
                  </td>
                  <td className="py-2.5 px-4">
                    <p className="font-semibold text-slate-900">{tx.productName || tx.productId}</p>
                    <p className="font-mono text-[11px] text-slate-500">{tx.productCode || ''}</p>
                  </td>
                  <td className="py-2.5 px-4 text-slate-600">
                    <div>{tx.warehouseName || tx.warehouseId}</div>
                    <div className="text-[11px] text-slate-400">{tx.locationName || ''}</div>
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                    {tx.quantityIn > 0 ? `+${formatNumber(tx.quantityIn)}` : '-'}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-red-600">
                    {tx.quantityOut > 0 ? `-${formatNumber(tx.quantityOut)}` : '-'}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                    {formatNumber(tx.previousBalance)} →{' '}
                    <span className="font-bold text-slate-900">{formatNumber(tx.newBalance)}</span>{' '}
                    {tx.unit}
                  </td>
                  <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                    {tx.performedByName}
                  </td>
                  <td className="py-2.5 px-4 text-slate-500 max-w-[180px] truncate">
                    {tx.note || '-'}
                  </td>
                </tr>
              ))}
              {paged.length === 0 && (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-sm text-slate-400">
                    ไม่พบประวัติการเคลื่อนไหวที่ตรงกับเงื่อนไข
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          currentPage={page}
          totalItems={filtered.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      </div>
    </div>
  );
}
