import React, { useMemo, useState } from 'react';
import { Plus, Search, Edit2, Eye, Power, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWmsData } from '../contexts/WmsDataContext';
import { useToast } from '../contexts/ToastContext';
import { Supplier } from '../types/wms';
import { saveSupplier } from '../services/wmsService';
import { formatThaiFirebaseError } from '../firebase/errorHandler';
import { formatCurrency, formatNumber, formatTimestamp } from '../utils/formatters';
import { Pagination } from '../components/Pagination';
import { ConfirmDialog } from '../components/ConfirmDialog';

const PAGE_SIZE = 12;

export function SuppliersPage() {
  const { userProfile, isAdmin } = useAuth();
  const { suppliers, transactions, settings } = useWmsData();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [supplierCode, setSupplierCode] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [taxId, setTaxId] = useState('');
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const [historySupplier, setHistorySupplier] = useState<Supplier | null>(null);
  const [toggleTarget, setToggleTarget] = useState<Supplier | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers.filter((s) => {
      if (!q) return true;
      return `${s.supplierCode} ${s.supplierName} ${s.contactPerson || ''} ${s.phone || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [suppliers, search]);

  const paged = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  const supplierHistory = useMemo(() => {
    if (!historySupplier) return [];
    return transactions.filter(
      (tx) => tx.transactionType === 'STOCK_IN' && tx.supplierId === historySupplier.supplierId
    );
  }, [historySupplier, transactions]);

  const openCreate = () => {
    setEditing(null);
    setSupplierCode(`SUP-${String(suppliers.length + 1).padStart(3, '0')}`);
    setSupplierName('');
    setContactPerson('');
    setPhone('');
    setEmail('');
    setTaxId('');
    setAddress('');
    setNote('');
    setFormOpen(true);
  };

  const openEdit = (sup: Supplier) => {
    setEditing(sup);
    setSupplierCode(sup.supplierCode);
    setSupplierName(sup.supplierName);
    setContactPerson(sup.contactPerson || '');
    setPhone(sup.phone || '');
    setEmail(sup.email || '');
    setTaxId(sup.taxId || '');
    setAddress(sup.address || '');
    setNote(sup.note || '');
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    setSaving(true);
    try {
      await saveSupplier(
        {
          supplierId: editing?.supplierId,
          supplierCode: supplierCode.trim(),
          supplierName: supplierName.trim(),
          contactPerson: contactPerson.trim(),
          phone: phone.trim(),
          email: email.trim(),
          taxId: taxId.trim(),
          address: address.trim(),
          note: note.trim(),
          status: editing?.status || 'active',
        },
        { uid: userProfile.uid, displayName: userProfile.displayName },
        editing || undefined
      );
      showToast('success', editing ? 'แก้ไขผู้จำหน่ายเรียบร้อย' : 'เพิ่มผู้จำหน่ายเรียบร้อย');
      setFormOpen(false);
    } catch (err) {
      showToast('error', 'บันทึกผู้จำหน่ายไม่สำเร็จ', formatThaiFirebaseError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmToggle = async () => {
    if (!toggleTarget || !userProfile) return;
    const nextStatus = toggleTarget.status === 'active' ? 'inactive' : 'active';
    try {
      await saveSupplier(
        { ...toggleTarget, status: nextStatus },
        { uid: userProfile.uid, displayName: userProfile.displayName },
        toggleTarget
      );
      showToast('success', nextStatus === 'active' ? 'เปิดใช้งานผู้จำหน่ายแล้ว' : 'ปิดใช้งานผู้จำหน่ายแล้ว');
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
            placeholder="ค้นหารหัส, ชื่อผู้จำหน่าย, ผู้ติดต่อ..."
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
            เพิ่มผู้จำหน่าย
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 font-semibold">รหัส</th>
                <th className="py-3 px-4 font-semibold">ชื่อผู้จำหน่าย</th>
                <th className="py-3 px-4 font-semibold">ผู้ติดต่อ</th>
                <th className="py-3 px-4 font-semibold">โทรศัพท์ / อีเมล</th>
                <th className="py-3 px-4 font-semibold">เลขผู้เสียภาษี</th>
                <th className="py-3 px-4 font-semibold">สถานะ</th>
                <th className="py-3 px-4 font-semibold text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paged.map((sup) => (
                <tr key={sup.supplierId} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono text-xs font-medium text-slate-700">
                    {sup.supplierCode}
                  </td>
                  <td className="py-3 px-4 font-semibold text-slate-900">{sup.supplierName}</td>
                  <td className="py-3 px-4 text-slate-700">{sup.contactPerson || '-'}</td>
                  <td className="py-3 px-4 text-xs text-slate-600">
                    <div>{sup.phone || '-'}</div>
                    <div className="font-mono text-slate-400">{sup.email || ''}</div>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-600">{sup.taxId || '-'}</td>
                  <td className="py-3 px-4 text-xs font-medium">
                    {sup.status === 'active' ? (
                      <span className="text-emerald-700">ใช้งานอยู่</span>
                    ) : (
                      <span className="text-red-600">ปิดใช้งาน</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setHistorySupplier(sup)}
                        className="p-1.5 text-slate-600 hover:text-blue-900 hover:bg-blue-50 rounded-md"
                        title="ดูประวัติรับสินค้า"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      {isAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEdit(sup)}
                            className="p-1.5 text-slate-600 hover:text-blue-900 hover:bg-blue-50 rounded-md"
                            title="แก้ไข"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setToggleTarget(sup)}
                            className="p-1.5 text-slate-600 hover:text-red-600 hover:bg-red-50 rounded-md"
                            title={sup.status === 'active' ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                          >
                            <Power className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {paged.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-sm text-slate-400">
                    ยังไม่มีข้อมูลผู้จำหน่าย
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
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">
                {editing ? 'แก้ไขผู้จำหน่าย' : 'เพิ่มผู้จำหน่ายใหม่'}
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
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    รหัสผู้จำหน่าย *
                  </label>
                  <input
                    type="text"
                    value={supplierCode}
                    onChange={(e) => setSupplierCode(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    เลขประจำตัวผู้เสียภาษี
                  </label>
                  <input
                    type="text"
                    value={taxId}
                    onChange={(e) => setTaxId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ชื่อผู้จำหน่าย / บริษัท *
                </label>
                <input
                  type="text"
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ชื่อผู้ติดต่อ</label>
                  <input
                    type="text"
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">เบอร์โทรศัพท์</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">อีเมล</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ที่อยู่</label>
                <textarea
                  rows={2}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">หมายเหตุ</label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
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

      {historySupplier && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full max-h-[85vh] overflow-y-auto p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <p className="text-xs font-mono text-slate-500">{historySupplier.supplierCode}</p>
                <h3 className="text-base font-bold text-slate-900">
                  ประวัติการรับสินค้าจาก {historySupplier.supplierName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setHistorySupplier(null)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3 font-semibold">เลขที่รับ</th>
                    <th className="py-2 px-3 font-semibold">สินค้า</th>
                    <th className="py-2 px-3 font-semibold">คลังปลายทาง</th>
                    <th className="py-2 px-3 font-semibold text-right">จำนวน</th>
                    <th className="py-2 px-3 font-semibold text-right">มูลค่า</th>
                    <th className="py-2 px-3 font-semibold">วันเวลา</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {supplierHistory.map((tx) => (
                    <tr key={tx.transactionId}>
                      <td className="py-2 px-3 font-mono">{tx.documentNumber}</td>
                      <td className="py-2 px-3 font-medium text-slate-900">
                        {tx.productName || tx.productId}
                      </td>
                      <td className="py-2 px-3 text-slate-600">
                        {tx.warehouseName || tx.warehouseId}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                        +{formatNumber(tx.quantityIn)} {tx.unit}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {formatCurrency(
                          tx.quantityIn * (tx.unitCost || 0),
                          settings.currency
                        )}
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-500">
                        {formatTimestamp(tx.createdAt)}
                      </td>
                    </tr>
                  ))}
                  {supplierHistory.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        ยังไม่มีประวัติการรับสินค้าจากผู้จำหน่ายรายนี้
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={toggleTarget?.status === 'active' ? 'ปิดใช้งานผู้จำหน่าย' : 'เปิดใช้งานผู้จำหน่าย'}
        description={`ยืนยันเปลี่ยนสถานะผู้จำหน่าย "${toggleTarget?.supplierName}" ใช่หรือไม่?`}
        variant={toggleTarget?.status === 'active' ? 'danger' : 'primary'}
        onConfirm={() => void handleConfirmToggle()}
        onCancel={() => setToggleTarget(null)}
      />
    </div>
  );
}
