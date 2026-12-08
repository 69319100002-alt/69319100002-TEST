import React, { useMemo, useState } from 'react';
import { Plus, Search, Edit2, Power, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWmsData } from '../contexts/WmsDataContext';
import { useToast } from '../contexts/ToastContext';
import { Category } from '../types/wms';
import { saveCategory } from '../services/wmsService';
import { formatThaiFirebaseError } from '../firebase/errorHandler';
import { Pagination } from '../components/Pagination';
import { ConfirmDialog } from '../components/ConfirmDialog';

const PAGE_SIZE = 12;

export function CategoriesPage() {
  const { userProfile, isAdmin } = useAuth();
  const { categories, products } = useWmsData();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [categoryCode, setCategoryCode] = useState('');
  const [categoryName, setCategoryName] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const [toggleTarget, setToggleTarget] = useState<Category | null>(null);

  const productCountByCat = useMemo(() => {
    const m = new Map<string, number>();
    products.forEach((p) => m.set(p.categoryId, (m.get(p.categoryId) || 0) + 1));
    return m;
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return categories.filter((c) => {
      if (!q) return true;
      return `${c.categoryCode} ${c.categoryName}`.toLowerCase().includes(q);
    });
  }, [categories, search]);

  const paged = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  const openCreate = () => {
    setEditing(null);
    setCategoryCode(`CAT-${String(categories.length + 1).padStart(3, '0')}`);
    setCategoryName('');
    setDescription('');
    setFormOpen(true);
  };

  const openEdit = (cat: Category) => {
    setEditing(cat);
    setCategoryCode(cat.categoryCode);
    setCategoryName(cat.categoryName);
    setDescription(cat.description || '');
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    setSaving(true);
    try {
      await saveCategory(
        {
          categoryId: editing?.categoryId,
          categoryCode: categoryCode.trim(),
          categoryName: categoryName.trim(),
          description: description.trim(),
          status: editing?.status || 'active',
        },
        { uid: userProfile.uid, displayName: userProfile.displayName },
        editing || undefined
      );
      showToast('success', editing ? 'แก้ไขหมวดหมู่เรียบร้อย' : 'เพิ่มหมวดหมู่ใหม่เรียบร้อย');
      setFormOpen(false);
    } catch (err) {
      showToast('error', 'บันทึกหมวดหมู่ไม่สำเร็จ', formatThaiFirebaseError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmToggle = async () => {
    if (!toggleTarget || !userProfile) return;
    const nextStatus = toggleTarget.status === 'active' ? 'inactive' : 'active';
    try {
      await saveCategory(
        { ...toggleTarget, status: nextStatus },
        { uid: userProfile.uid, displayName: userProfile.displayName },
        toggleTarget
      );
      showToast('success', nextStatus === 'active' ? 'เปิดใช้งานหมวดหมู่แล้ว' : 'ปิดใช้งานหมวดหมู่แล้ว');
    } catch (err) {
      showToast('error', 'เปลี่ยนสถานะไม่สำเร็จ', formatThaiFirebaseError(err));
    } finally {
      setToggleTarget(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="ค้นหารหัสหรือชื่อหมวดหมู่..."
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
            เพิ่มหมวดหมู่สินค้า
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 font-semibold">รหัสหมวดหมู่</th>
                <th className="py-3 px-4 font-semibold">ชื่อหมวดหมู่</th>
                <th className="py-3 px-4 font-semibold">คำอธิบาย</th>
                <th className="py-3 px-4 font-semibold text-right">จำนวนสินค้า</th>
                <th className="py-3 px-4 font-semibold">สถานะ</th>
                {isAdmin && <th className="py-3 px-4 font-semibold text-right">จัดการ</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paged.map((cat) => (
                <tr key={cat.categoryId} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono text-xs font-medium text-slate-700">
                    {cat.categoryCode}
                  </td>
                  <td className="py-3 px-4 font-semibold text-slate-900">{cat.categoryName}</td>
                  <td className="py-3 px-4 text-xs text-slate-500">{cat.description || '-'}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {productCountByCat.get(cat.categoryId) || 0}
                  </td>
                  <td className="py-3 px-4 text-xs font-medium">
                    {cat.status === 'active' ? (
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
                          onClick={() => openEdit(cat)}
                          className="p-1.5 text-slate-600 hover:text-blue-900 hover:bg-blue-50 rounded-md"
                          title="แก้ไข"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setToggleTarget(cat)}
                          className={`p-1.5 rounded-md ${
                            cat.status === 'active'
                              ? 'text-slate-600 hover:text-red-600 hover:bg-red-50'
                              : 'text-emerald-700 hover:bg-emerald-50'
                          }`}
                          title={cat.status === 'active' ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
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
                  <td colSpan={isAdmin ? 6 : 5} className="py-12 text-center text-sm text-slate-400">
                    ยังไม่มีหมวดหมู่สินค้า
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
                {editing ? 'แก้ไขหมวดหมู่สินค้า' : 'เพิ่มหมวดหมู่สินค้า'}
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
                  รหัสหมวดหมู่ *
                </label>
                <input
                  type="text"
                  value={categoryCode}
                  onChange={(e) => setCategoryCode(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ชื่อหมวดหมู่ *
                </label>
                <input
                  type="text"
                  value={categoryName}
                  onChange={(e) => setCategoryName(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  รายละเอียด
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

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={toggleTarget?.status === 'active' ? 'ปิดใช้งานหมวดหมู่' : 'เปิดใช้งานหมวดหมู่'}
        description={`ยืนยันเปลี่ยนสถานะหมวดหมู่ "${toggleTarget?.categoryName}" ใช่หรือไม่?`}
        variant={toggleTarget?.status === 'active' ? 'danger' : 'primary'}
        onConfirm={() => void handleConfirmToggle()}
        onCancel={() => setToggleTarget(null)}
      />
    </div>
  );
}
