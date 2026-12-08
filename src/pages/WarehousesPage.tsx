import React, { useMemo, useState } from 'react';
import { Plus, Search, Edit2, Eye, Power, X, Warehouse as WarehouseIcon } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWmsData } from '../contexts/WmsDataContext';
import { useToast } from '../contexts/ToastContext';
import { TRANSACTION_TYPE_LABELS, Warehouse } from '../types/wms';
import { saveWarehouse } from '../services/wmsService';
import { formatThaiFirebaseError } from '../firebase/errorHandler';
import { formatCurrency, formatNumber, formatTimestamp } from '../utils/formatters';
import { ConfirmDialog } from '../components/ConfirmDialog';

export function WarehousesPage() {
  const { userProfile, isAdmin } = useAuth();
  const {
    accessibleWarehouses,
    inventory,
    products,
    locations,
    transactions,
    settings,
  } = useWmsData();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Warehouse | null>(null);

  const [warehouseCode, setWarehouseCode] = useState('');
  const [warehouseName, setWarehouseName] = useState('');
  const [address, setAddress] = useState('');
  const [manager, setManager] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const [detailWarehouse, setDetailWarehouse] = useState<Warehouse | null>(null);
  const [toggleTarget, setToggleTarget] = useState<Warehouse | null>(null);

  const productMap = useMemo(() => {
    const m = new Map<string, (typeof products)[number]>();
    products.forEach((p) => m.set(p.productId, p));
    return m;
  }, [products]);

  const warehouseStats = useMemo(() => {
    const stats = new Map<
      string,
      { skuSet: Set<string>; totalQty: number; totalValue: number; locationCount: number }
    >();
    accessibleWarehouses.forEach((w) => {
      stats.set(w.warehouseId, {
        skuSet: new Set(),
        totalQty: 0,
        totalValue: 0,
        locationCount: 0,
      });
    });

    inventory.forEach((inv) => {
      const s = stats.get(inv.warehouseId);
      if (!s) return;
      if (inv.quantity > 0) s.skuSet.add(inv.productId);
      s.totalQty += inv.quantity;
      const prod = productMap.get(inv.productId);
      s.totalValue += inv.quantity * (prod?.costPrice || 0);
    });

    locations.forEach((loc) => {
      const s = stats.get(loc.warehouseId);
      if (s && loc.status === 'active') s.locationCount += 1;
    });

    return stats;
  }, [accessibleWarehouses, inventory, locations, productMap]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accessibleWarehouses.filter((w) => {
      if (!q) return true;
      return `${w.warehouseCode} ${w.warehouseName} ${w.manager || ''}`.toLowerCase().includes(q);
    });
  }, [accessibleWarehouses, search]);

  const openCreate = () => {
    setEditing(null);
    setWarehouseCode(`WH-${String(accessibleWarehouses.length + 1).padStart(3, '0')}`);
    setWarehouseName('');
    setAddress('');
    setManager('');
    setDescription('');
    setFormOpen(true);
  };

  const openEdit = (w: Warehouse) => {
    setEditing(w);
    setWarehouseCode(w.warehouseCode);
    setWarehouseName(w.warehouseName);
    setAddress(w.address || '');
    setManager(w.manager || '');
    setDescription(w.description || '');
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    setSaving(true);
    try {
      await saveWarehouse(
        {
          warehouseId: editing?.warehouseId,
          warehouseCode: warehouseCode.trim(),
          warehouseName: warehouseName.trim(),
          address: address.trim(),
          manager: manager.trim(),
          description: description.trim(),
          status: editing?.status || 'active',
        },
        { uid: userProfile.uid, displayName: userProfile.displayName },
        editing || undefined
      );
      showToast('success', editing ? 'แก้ไขคลังสินค้าเรียบร้อย' : 'เพิ่มคลังสินค้าใหม่เรียบร้อย');
      setFormOpen(false);
    } catch (err) {
      showToast('error', 'บันทึกคลังสินค้าไม่สำเร็จ', formatThaiFirebaseError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmToggle = async () => {
    if (!toggleTarget || !userProfile) return;
    const nextStatus = toggleTarget.status === 'active' ? 'inactive' : 'active';
    try {
      await saveWarehouse(
        { ...toggleTarget, status: nextStatus },
        { uid: userProfile.uid, displayName: userProfile.displayName },
        toggleTarget
      );
      showToast('success', nextStatus === 'active' ? 'เปิดใช้งานคลังสินค้าแล้ว' : 'ปิดใช้งานคลังสินค้าแล้ว');
    } catch (err) {
      showToast('error', 'เปลี่ยนสถานะไม่สำเร็จ', formatThaiFirebaseError(err));
    } finally {
      setToggleTarget(null);
    }
  };

  const detailInventory = useMemo(() => {
    if (!detailWarehouse) return [];
    return inventory.filter((i) => i.warehouseId === detailWarehouse.warehouseId);
  }, [detailWarehouse, inventory]);

  const detailTransactions = useMemo(() => {
    if (!detailWarehouse) return [];
    return transactions
      .filter((t) => t.warehouseId === detailWarehouse.warehouseId)
      .slice(0, 10);
  }, [detailWarehouse, transactions]);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหารหัสคลัง, ชื่อคลัง, ผู้ดูแล..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
          />
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-900 text-white text-sm font-medium rounded-lg hover:bg-blue-950 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            เพิ่มคลังสินค้า
          </button>
        )}
      </div>

      {/* Multi-Warehouse Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map((wh) => {
          const stat = warehouseStats.get(wh.warehouseId);
          return (
            <div
              key={wh.warehouseId}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-900 flex items-center justify-center shrink-0">
                      <WarehouseIcon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-mono text-slate-500">{wh.warehouseCode}</p>
                      <h3 className="text-base font-bold text-slate-900 truncate">
                        {wh.warehouseName}
                      </h3>
                    </div>
                  </div>
                  <span
                    className={`text-xs font-medium shrink-0 ${
                      wh.status === 'active' ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {wh.status === 'active' ? 'ใช้งานอยู่' : 'ปิดใช้งาน'}
                  </span>
                </div>

                <div className="mt-3 text-xs text-slate-600 space-y-1">
                  <p>ผู้ดูแลคลัง: {wh.manager || '-'}</p>
                  <p className="truncate">ที่ตั้ง: {wh.address || '-'}</p>
                </div>

                <div className="grid grid-cols-3 gap-2 mt-4 pt-4 border-t border-slate-100 text-xs">
                  <div>
                    <p className="text-slate-500">รายการสินค้า</p>
                    <p className="font-mono tabular-nums font-bold text-slate-900 mt-0.5">
                      {formatNumber(stat?.skuSet.size || 0)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">จำนวนคงเหลือ</p>
                    <p className="font-mono tabular-nums font-bold text-slate-900 mt-0.5">
                      {formatNumber(stat?.totalQty || 0)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">ตำแหน่งจัดเก็บ</p>
                    <p className="font-mono tabular-nums font-bold text-slate-900 mt-0.5">
                      {formatNumber(stat?.locationCount || 0)}
                    </p>
                  </div>
                </div>

                <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-slate-500">มูลค่าสินค้าในคลัง</span>
                  <span className="font-mono tabular-nums font-bold text-blue-900">
                    {formatCurrency(stat?.totalValue || 0, settings.currency)}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setDetailWarehouse(wh)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-lg"
                >
                  <Eye className="w-3.5 h-3.5" />
                  ดูสินค้า &amp; ประวัติคลัง
                </button>
                {isAdmin && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(wh)}
                      className="p-1.5 text-slate-600 hover:text-blue-900 hover:bg-slate-100 rounded-md"
                      title="แก้ไข"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setToggleTarget(wh)}
                      className="p-1.5 text-slate-600 hover:text-red-600 hover:bg-red-50 rounded-md"
                      title={wh.status === 'active' ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                    >
                      <Power className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {filtered.length === 0 && (
          <div className="col-span-full bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-400">
            ยังไม่มีข้อมูลคลังสินค้า
          </div>
        )}
      </div>

      {/* Add/Edit Warehouse Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">
                {editing ? 'แก้ไขข้อมูลคลังสินค้า' : 'เพิ่มคลังสินค้าใหม่'}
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
                  รหัสคลังสินค้า *
                </label>
                <input
                  type="text"
                  value={warehouseCode}
                  onChange={(e) => setWarehouseCode(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ชื่อคลังสินค้า *
                </label>
                <input
                  type="text"
                  value={warehouseName}
                  onChange={(e) => setWarehouseName(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ผู้จัดการ / ผู้ดูแลคลัง
                </label>
                <input
                  type="text"
                  value={manager}
                  onChange={(e) => setManager(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ที่ตั้ง / อาคาร
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  หมายเหตุ
                </label>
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

      {/* Warehouse Detail Modal */}
      {detailWarehouse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white border border-slate-200 rounded-xl max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl space-y-5">
            <div className="flex items-start justify-between pb-3 border-b border-slate-200">
              <div>
                <p className="text-xs font-mono text-slate-500">{detailWarehouse.warehouseCode}</p>
                <h3 className="text-lg font-bold text-slate-900">
                  {detailWarehouse.warehouseName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailWarehouse(null)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <h4 className="text-sm font-bold text-slate-900 mb-2">
                สินค้าคงเหลือภายในคลังนี้
              </h4>
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3 font-semibold">รหัสสินค้า</th>
                      <th className="py-2 px-3 font-semibold">ชื่อสินค้า</th>
                      <th className="py-2 px-3 font-semibold">ตำแหน่ง</th>
                      <th className="py-2 px-3 font-semibold text-right">คงเหลือ</th>
                      <th className="py-2 px-3 font-semibold text-right">มูลค่า</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {detailInventory.map((inv) => {
                      const prod = productMap.get(inv.productId);
                      const loc = locations.find((l) => l.locationId === inv.locationId);
                      return (
                        <tr key={inv.inventoryId}>
                          <td className="py-2 px-3 font-mono">{prod?.productCode || '-'}</td>
                          <td className="py-2 px-3 font-medium text-slate-900">
                            {prod?.productName || inv.productId}
                          </td>
                          <td className="py-2 px-3 text-slate-600">
                            {loc ? `${loc.locationCode} (${loc.locationName})` : inv.locationId}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                            {formatNumber(inv.quantity)} {prod?.unit}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {formatCurrency(inv.quantity * (prod?.costPrice || 0), settings.currency)}
                          </td>
                        </tr>
                      );
                    })}
                    {detailInventory.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-400">
                          ยังไม่มีสินค้าคงเหลือในคลังนี้
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h4 className="text-sm font-bold text-slate-900 mb-2">
                ประวัติรับเข้า-เบิกออกล่าสุดของคลัง
              </h4>
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3 font-semibold">เอกสาร</th>
                      <th className="py-2 px-3 font-semibold">ประเภท</th>
                      <th className="py-2 px-3 font-semibold">สินค้า</th>
                      <th className="py-2 px-3 font-semibold text-right">จำนวน</th>
                      <th className="py-2 px-3 font-semibold">วันเวลา</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {detailTransactions.map((tx) => (
                      <tr key={tx.transactionId}>
                        <td className="py-2 px-3 font-mono">{tx.documentNumber}</td>
                        <td className="py-2 px-3">{TRANSACTION_TYPE_LABELS[tx.transactionType]}</td>
                        <td className="py-2 px-3">{tx.productName || tx.productId}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                          {tx.quantityIn > 0
                            ? `+${formatNumber(tx.quantityIn)}`
                            : `-${formatNumber(tx.quantityOut)}`}
                        </td>
                        <td className="py-2 px-3 font-mono text-slate-500">
                          {formatTimestamp(tx.createdAt)}
                        </td>
                      </tr>
                    ))}
                    {detailTransactions.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-400">
                          ยังไม่มีประวัติธุรกรรมในคลังนี้
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={toggleTarget?.status === 'active' ? 'ปิดใช้งานคลังสินค้า' : 'เปิดใช้งานคลังสินค้า'}
        description={`ยืนยันเปลี่ยนสถานะคลังสินค้า "${toggleTarget?.warehouseName}" ใช่หรือไม่?`}
        variant={toggleTarget?.status === 'active' ? 'danger' : 'primary'}
        onConfirm={() => void handleConfirmToggle()}
        onCancel={() => setToggleTarget(null)}
      />
    </div>
  );
}
