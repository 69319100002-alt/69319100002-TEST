import { useEffect, useMemo, useState } from 'react';
import { ShieldCheck, Search, RefreshCw, Lock } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { AuditLog } from '../types/wms';
import { fetchAuditLogs } from '../services/wmsService';
import { formatThaiFirebaseError } from '../firebase/errorHandler';
import { formatTimestamp } from '../utils/formatters';
import { Pagination } from '../components/Pagination';

const PAGE_SIZE = 20;

export function AuditLogsPage() {
  const { isAdmin } = useAuth();
  const { showToast } = useToast();

  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [collectionFilter, setCollectionFilter] = useState('ALL');
  const [page, setPage] = useState(1);

  const loadLogs = async () => {
    setLoading(true);
    try {
      const data = await fetchAuditLogs(300);
      setLogs(data);
    } catch (err) {
      showToast('error', 'โหลดประวัติการแก้ไขไม่สำเร็จ', formatThaiFirebaseError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAdmin) {
      void loadLogs();
    }
  }, [isAdmin]);

  const collections = useMemo(() => {
    const s = new Set<string>();
    logs.forEach((l) => s.add(l.collectionName));
    return Array.from(s);
  }, [logs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (collectionFilter !== 'ALL' && l.collectionName !== collectionFilter) return false;
      if (q) {
        const hay = `${l.action} ${l.userName} ${l.description} ${l.documentId}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [logs, collectionFilter, search]);

  const paged = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  if (!isAdmin) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
        หน้านี้สงวนสิทธิ์เฉพาะผู้ดูแลระบบ (Admin) เท่านั้น
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="ค้นหาผู้แก้ไข, การกระทำ, รายละเอียด..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>

          <select
            value={collectionFilter}
            onChange={(e) => {
              setCollectionFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">ทุก Collection</option>
            {collections.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-500 inline-flex items-center gap-1">
            <Lock className="w-3.5 h-3.5" />
            ห้ามแก้ไขหรือลบ Audit Log
          </span>
          <button
            type="button"
            onClick={() => void loadLogs()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            รีเฟรช
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 font-semibold">วันเวลา</th>
                <th className="py-3 px-4 font-semibold">ผู้ดำเนินการ</th>
                <th className="py-3 px-4 font-semibold">การกระทำ / Collection</th>
                <th className="py-3 px-4 font-semibold">รายละเอียด</th>
                <th className="py-3 px-4 font-semibold">ข้อมูลก่อนแก้ → หลังแก้</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paged.map((log) => (
                <tr key={log.auditId} className="hover:bg-slate-50 align-top">
                  <td className="py-3 px-4 font-mono text-slate-500 whitespace-nowrap">
                    {formatTimestamp(log.createdAt)}
                  </td>
                  <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                    {log.userName}
                  </td>
                  <td className="py-3 px-4">
                    <span className="inline-flex items-center gap-1 font-mono font-semibold text-blue-900">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {log.action}
                    </span>
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                      {log.collectionName} / {log.documentId}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-slate-800 max-w-sm">{log.description}</td>
                  <td className="py-3 px-4 font-mono text-[11px] text-slate-600 max-w-md">
                    {log.oldData && (
                      <div className="text-red-700 break-all">
                        ก่อน: {JSON.stringify(log.oldData)}
                      </div>
                    )}
                    {log.newData && (
                      <div className="text-emerald-700 break-all">
                        หลัง: {JSON.stringify(log.newData)}
                      </div>
                    )}
                    {!log.oldData && !log.newData && '-'}
                  </td>
                </tr>
              ))}
              {paged.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-sm text-slate-400">
                    ยังไม่มีบันทึก Audit Log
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
