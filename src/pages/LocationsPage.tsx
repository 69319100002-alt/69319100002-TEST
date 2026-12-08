import React, { useMemo, useState } from 'react';
import { Plus, Search, Edit2, Power, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWmsData } from '../contexts/WmsDataContext';
import { useToast } from '../contexts/ToastContext';
import { WarehouseLocation } from '../types/wms';
import { saveWarehouseLocation } from '../services/wmsService';
import { formatThaiFirebaseError } from '../firebase/errorHandler';
import { formatNumber } from '../utils/formatters';
import { Pagination } from '../components/Pagination';
import { ConfirmDialog } from '../components/ConfirmDialog';

const PAGE_SIZE = 12;

export function LocationsPage() {
  const { userProfile, isAdmin } = useAuth();
  const { accessibleWarehouses, locations, inventory } = useWmsData();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [whFilter, setWhFilter] = useState('ALL');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<WarehouseLocation | null>(null);
  const [warehouseId, setWarehouseId] = useState('');
  const [locationCode, setLocationCode] = useState('');
  const [locationName, setLocationName] = useState('');
  const [zone, setZone] = useState('');
  const [shelf, setShelf] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const [toggleTarget, setToggleTarget] = useState<WarehouseLocation | null>(null);

  const warehouseMap = useMemo(() => {
    const m = new Map<string, string>();
    accessibleWarehouses.forEach((w) => m.set(w.warehouseId, w.warehouseName));
    return m;
  }, [accessibleWarehouses]);

  const stockCountByLoc = useMemo(() => {
    const m = new Map<string, number>();
    inventory.forEach((inv) => {
      m.set(inv.locationId, (m.get(inv.locationId) || 0) + inv.quantity);
    });
    return m;
  }, [inventory]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return locations.filter((l) => {
      if (whFilter !== 'ALL' && l.warehouseId !== whFilter) return false;
      if (q) {
        const hay = `${l.locationCode} ${l.locationName} ${l.zone || ''} ${l.shelf || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [locations, whFilter, search]);

  const paged = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  const openCreate = () => {
    setEditing(null);
    setWarehouseId(accessibleWarehouses.find((w) => w.status === 'active')?.warehouseId || '');
    setLocationCode(`LOC-${String(locations.length + 1).padStart(3, '0')}`);
    setLocationName('');
    setZone('โซน A');
    setShelf('ชั้นวาง R01');
    setDescription('');
    setFormOpen(true);
  };

  const openEdit = (loc: WarehouseLocation) => {
    setEditing(loc);
    setWarehouseId(loc.warehouseId);
    setLocationCode(loc.locationCode);
    setLocationName(loc.locationName);
    setZone(loc.zone || '');
    setShelf(loc.shelf || '');
    setDescription(loc.description || '');
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    if (!warehouseId) {
      showToast('error', 'กรุณาเลือกคลังสินค้า');
      return;
    }
    setSaving(true);
    try {
      await saveWarehouseLocation(
        {
          locationId: editing?.locationId,
          warehouseId,
          locationCode: locationCode.trim(),
          locationName: locationName.trim(),
          zone: zone.trim(),
          shelf: shelf.trim(),
          description: description.trim(),
          status: editing?.status || 'active',
        },
        { uid: userProfile.uid, displayName: userProfile.displayName },
        editing || undefined
      );
      showToast('success', editing ? 'แก้ไขตำแหน่งจัดเก็บเรียบร้อย' : 'เพิ่มตำแหน่งจัดเก็บเรียบร้อย');
      setFormOpen(false);
    } catch (err) {
      showToast('error', 'บันทึกตำแหน่งจัดเก็บไม่สำเร็จ', formatThaiFirebaseError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmToggle = async () => {
    if (!toggleTarget || !userProfile) return;
    const nextStatus = toggleTarget.status === 'active' ? 'inactive' : 'active';
    try {
      await saveWarehouseLocation(
        { ...toggleTarget, status: nextStatus },
        { uid: userProfile.uid, displayName: userProfile.displayName },
        toggleTarget
      );
      showToast('success', nextStatus === 'active' ? 'เปิดใช้งานตำแหน่งแล้ว' : 'ปิดใช้งานตำแหน่งแล้ว');
    } catch (err) {
      showToast('error', 'เปลี่ยนสถานะไม่สำเร็จ', formatThaiFirebaseError(err));
    } finally {
      setToggleTarget(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="ค้นหารหัสตำแหน่ง, โซน, ชั้นวาง..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>
          <select
            value={whFilter}
            onChange={(e) => {
              setWhFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">ทุกคลังสินค้า</option>
            {accessibleWarehouses.map((w) => (
              <option key={w.warehouseId} value={w.warehouseId}>
                {w.warehouseName}
              </option>
            ))}
          </select>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-900 text-white text-sm font-medium rounded-lg hover:bg-blue-950 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            เพิ่มตำแหน่งจัดเก็บ
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 font-semibold">รหัสตำแหน่ง</th>
                <th className="py-3 px-4 font-semibold">ชื่อตำแหน่ง / ช่องจัดเก็บ</th>
                <th className="py-3 px-4 font-semibold">คลังสินค้า</th>
                <th className="py-3 px-4 font-semibold">โซน / ชั้นวาง</th>
                <th className="py-3 px-4 font-semibold text-right">จำนวนสินค้ารวม</th>
                <th className="py-3 px-4 font-semibold">สถานะ</th>
                {isAdmin && <th className="py-3 px-4 font-semibold text-right">จัดการ</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paged.map((loc) => (
                <tr key={loc.locationId} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono text-xs font-medium text-slate-700">
                    {loc.locationCode}
                  </td>
                  <td className="py-3 px-4 font-semibold text-slate-900">{loc.locationName}</td>
                  <td className="py-3 px-4 text-slate-700">
                    {warehouseMap.get(loc.warehouseId) || loc.warehouseId}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600">
                    {loc.zone || '-'} · {loc.shelf || '-'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                    {formatNumber(stockCountByLoc.get(loc.locationId) || 0)}
                  </td>
                  <td className="py-3 px-4 text-xs font-medium">
                    {loc.status === 'active' ? (
                      <span className="text-emerald-700">ใช้งานอยู่</span>
                    ) : (
                      <span className="text-red-600">ปิดใช้งาน</span>
                    )}
                  </td>
                  {isAdmin && (
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(loc)}
                          className="p-1.5 text-slate-600 hover:text-blue-900 hover:bg-blue-50 rounded-md"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setToggleTarget(loc)}
                          className="p-1.5 text-slate-600 hover:text-red-600 hover:bg-red-50 rounded-md"
                        >
                          <Power className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
              {paged.length === 0 && (
                <tr>
                  <td colSpan={isAdmin ? 7 : 6} className="py-12 text-center text-sm text-slate-400">
                    ยังไม่มีตำแหน่งจัดเก็บสินค้า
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

      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">
                {editing ? 'แก้ไขตำแหน่งจัดเก็บ' : 'เพิ่มตำแหน่งจัดเก็บสินค้า'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  คลังสินค้า *
                </label>
                <select
                  value={warehouseId}
                  onChange={(e) => setWarehouseId(e.target.value)}
                  disabled={Boolean(editing)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                >
                  <option value="">-- เลือกคลังสินค้า --</option>
                  {accessibleWarehouses
                    .filter((w) => w.status === 'active')
                    .map((w) => (
                      <option key={w.warehouseId} value={w.warehouseId}>
                        {w.warehouseName} ({w.warehouseCode})
                      </option>
                    ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    รหัสตำแหน่ง *
                  </label>
                  <input
                    type="text"
                    value={locationCode}
                    onChange={(e) => setLocationCode(e.target.value)}
                    required
                    placeholder="เช่น A01-R01-B05"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ชื่อตำแหน่ง *
                  </label>
                  <input
                    type="text"
                    value={locationName}
                    onChange={(e) => setLocationName(e.target.value)}
                    required
                    placeholder="เช่น ช่องจัดเก็บ B05"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">โซน / อาคาร</label>
                  <input
                    type="text"
                    value={zone}
                    onChange={(e) => setZone(e.target.value)}
                    placeholder="เช่น อาคาร A / โซน A01"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ชั้นวาง</label>
                  <input
                    type="text"
                    value={shelf}
                    onChange={(e) => setShelf(e.target.value)}
                    placeholder="เช่น ชั้น 1 / R01"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">คำอธิบาย</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-900 rounded-lg hover:bg-blue-950 disabled:opacity-50"
                >
                  {saving ? 'กำลังบันทึก...' : 'บันทึก'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={toggleTarget?.status === 'active' ? 'ปิดใช้งานตำแหน่งจัดเก็บ' : 'เปิดใช้งานตำแหน่งจัดเก็บ'}
        description={`ยืนยันเปลี่ยนสถานะตำแหน่ง "${toggleTarget?.locationCode} - ${toggleTarget?.locationName}" ใช่หรือไม่?`}
        variant={toggleTarget?.status === 'active' ? 'danger' : 'primary'}
        onConfirm={() => void handleConfirmToggle()}
        onCancel={() => setToggleTarget(null)}
      />
    </div>
  );
}
