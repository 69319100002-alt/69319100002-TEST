import React, { useEffect, useState } from 'react';
import { Users, UserPlus, Edit2, Trash2, X, Shield } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWmsData } from '../contexts/WmsDataContext';
import { useToast } from '../contexts/ToastContext';
import {
  DEFAULT_ADMIN_PERMISSIONS,
  DEFAULT_STAFF_PERMISSIONS,
  UserInvite,
  UserPermissions,
  UserProfile,
  UserRole,
  UserStatus,
} from '../types/wms';
import {
  deleteUserInvite,
  fetchAllUserInvites,
  fetchAllUsers,
  saveUserInvite,
  updateUserAccess,
} from '../services/wmsService';
import { formatThaiFirebaseError } from '../firebase/errorHandler';
import { formatTimestamp } from '../utils/formatters';

const PERMISSION_LABELS: Array<{ key: keyof UserPermissions; label: string }> = [
  { key: 'canViewProducts', label: 'ดูข้อมูลสินค้าและสต็อก' },
  { key: 'canManageProducts', label: 'เพิ่ม/แก้ไขข้อมูลสินค้า' },
  { key: 'canStockIn', label: 'บันทึกรับสินค้าเข้า' },
  { key: 'canStockOut', label: 'บันทึกเบิกสินค้าออก' },
  { key: 'canTransfer', label: 'ส่งคำขอ/โอนย้ายสินค้า' },
  { key: 'canApproveTransfer', label: 'อนุมัติใบโอนย้ายสินค้า' },
  { key: 'canStockCount', label: 'ตรวจนับสต็อก' },
  { key: 'canAdjustStock', label: 'ปรับปรุงยอดสต็อก' },
  { key: 'canViewReports', label: 'ดูและส่งออกรายงาน' },
];

export function UsersPage() {
  const { userProfile, isAdmin } = useAuth();
  const { warehouses } = useWmsData();
  const { showToast } = useToast();

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [invites, setInvites] = useState<UserInvite[]>([]);
  const [loading, setLoading] = useState(false);

  // Edit User Modal
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  // Invite Modal
  const [inviteOpen, setInviteOpen] = useState(false);
  const [editingInvite, setEditingInvite] = useState<UserInvite | null>(null);

  // Shared Form Fields
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<UserRole>('STAFF');
  const [status, setStatus] = useState<UserStatus>('active');
  const [department, setDepartment] = useState('');
  const [phone, setPhone] = useState('');
  const [canAllWh, setCanAllWh] = useState(false);
  const [allowedWhIds, setAllowedWhIds] = useState<string[]>([]);
  const [permissions, setPermissions] = useState<UserPermissions>(DEFAULT_STAFF_PERMISSIONS);
  const [saving, setSaving] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [uList, invList] = await Promise.all([fetchAllUsers(), fetchAllUserInvites()]);
      setUsers(uList);
      setInvites(invList);
    } catch (err) {
      showToast('error', 'โหลดรายชื่อผู้ใช้งานไม่สำเร็จ', formatThaiFirebaseError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAdmin) {
      void loadData();
    }
  }, [isAdmin]);

  const openEditUser = (u: UserProfile) => {
    setEditingUser(u);
    setEmail(u.email);
    setDisplayName(u.displayName);
    setRole(u.role);
    setStatus(u.status);
    setDepartment(u.department || '');
    setPhone(u.phone || '');
    setCanAllWh(u.canAccessAllWarehouses);
    setAllowedWhIds(u.allowedWarehouseIds || []);
    setPermissions(u.permissions);
  };

  const openCreateInvite = () => {
    setEditingInvite(null);
    setEmail('');
    setDisplayName('');
    setRole('STAFF');
    setDepartment('ฝ่ายคลังสินค้า');
    setPhone('');
    setCanAllWh(false);
    setAllowedWhIds(warehouses[0] ? [warehouses[0].warehouseId] : []);
    setPermissions(DEFAULT_STAFF_PERMISSIONS);
    setInviteOpen(true);
  };

  const toggleWarehouse = (whId: string) => {
    setAllowedWhIds((prev) =>
      prev.includes(whId) ? prev.filter((id) => id !== whId) : [...prev, whId]
    );
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser || !userProfile) return;
    setSaving(true);
    try {
      await updateUserAccess(
        editingUser,
        {
          displayName: displayName.trim(),
          role,
          status,
          department: department.trim(),
          phone: phone.trim(),
          canAccessAllWarehouses: role === 'ADMIN' ? true : canAllWh,
          allowedWarehouseIds: role === 'ADMIN' ? [] : allowedWhIds,
          permissions: role === 'ADMIN' ? DEFAULT_ADMIN_PERMISSIONS : permissions,
        },
        { uid: userProfile.uid, displayName: userProfile.displayName }
      );
      showToast('success', 'อัปเดตสิทธิ์ผู้ใช้งานเรียบร้อย');
      setEditingUser(null);
      await loadData();
    } catch (err) {
      showToast('error', 'อัปเดตสิทธิ์ไม่สำเร็จ', formatThaiFirebaseError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    setSaving(true);
    try {
      await saveUserInvite(
        {
          inviteId: editingInvite?.inviteId,
          email: email.trim().toLowerCase(),
          displayName: displayName.trim(),
          role,
          department: department.trim(),
          phone: phone.trim(),
          canAccessAllWarehouses: role === 'ADMIN' ? true : canAllWh,
          allowedWarehouseIds: role === 'ADMIN' ? [] : allowedWhIds,
          permissions: role === 'ADMIN' ? DEFAULT_ADMIN_PERMISSIONS : permissions,
        },
        { uid: userProfile.uid, displayName: userProfile.displayName }
      );
      showToast(
        'success',
        'บันทึกคำเชิญผู้ใช้งานเรียบร้อย',
        'เมื่อผู้ใช้งานเข้าสู่ระบบด้วยอีเมลนี้ ระบบจะกำหนดสิทธิ์ให้อัตโนมัติ'
      );
      setInviteOpen(false);
      await loadData();
    } catch (err) {
      showToast('error', 'บันทึกคำเชิญไม่สำเร็จ', formatThaiFirebaseError(err));
    } finally {
      setSaving(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
        หน้านี้สงวนสิทธิ์เฉพาะผู้ดูแลระบบ (Admin) เท่านั้น
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-5 h-5 text-blue-900" />
            จัดการผู้ใช้งานและสิทธิ์การเข้าถึงคลังสินค้า (Admin เท่านั้น)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            กำหนดระดับ Admin / Staff สิทธิ์การทำงาน และคลังสินค้าที่เจ้าหน้าที่รับผิดชอบ
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateInvite}
          className="inline-flex items-center gap-2 px-4 py-2 bg-blue-900 text-white text-sm font-medium rounded-lg hover:bg-blue-950 whitespace-nowrap"
        >
          <UserPlus className="w-4 h-4" />
          สร้างบัญชีล่วงหน้า / เชิญเจ้าหน้าที่
        </button>
      </div>

      {/* Registered Users Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            ผู้ใช้งานที่เข้าสู่ระบบแล้ว ({users.length})
          </h3>
          {loading && <span className="text-xs text-slate-400">กำลังโหลด...</span>}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 font-semibold">ชื่อ-นามสกุล / อีเมล</th>
                <th className="py-3 px-4 font-semibold">แผนก</th>
                <th className="py-3 px-4 font-semibold">ระดับสิทธิ์</th>
                <th className="py-3 px-4 font-semibold">คลังที่เข้าถึงได้</th>
                <th className="py-3 px-4 font-semibold">สถานะ</th>
                <th className="py-3 px-4 font-semibold text-right">กำหนดสิทธิ์</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.uid} className="hover:bg-slate-50">
                  <td className="py-3 px-4">
                    <p className="font-semibold text-slate-900">{u.displayName}</p>
                    <p className="font-mono text-[11px] text-slate-500">{u.email}</p>
                  </td>
                  <td className="py-3 px-4 text-slate-600">{u.department || '-'}</td>
                  <td className="py-3 px-4 font-mono font-semibold text-blue-900">{u.role}</td>
                  <td className="py-3 px-4 text-slate-700">
                    {u.role === 'ADMIN' || u.canAccessAllWarehouses
                      ? 'ทุกคลังสินค้า'
                      : u.allowedWarehouseIds.length > 0
                        ? u.allowedWarehouseIds
                            .map(
                              (id) =>
                                warehouses.find((w) => w.warehouseId === id)?.warehouseName || id
                            )
                            .join(', ')
                        : 'ยังไม่ได้กำหนดคลัง'}
                  </td>
                  <td className="py-3 px-4 font-semibold">
                    {u.status === 'active' ? (
                      <span className="text-emerald-700">เปิดใช้งาน</span>
                    ) : u.status === 'pending' ? (
                      <span className="text-amber-700">รออนุมัติ</span>
                    ) : (
                      <span className="text-red-600">ปิดใช้งาน</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => openEditUser(u)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-md font-medium"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      ตั้งค่าสิทธิ์
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pre-Provisioned Invites Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">
            บัญชีเจ้าหน้าที่ที่กำหนดสิทธิ์ไว้ล่วงหน้า ({invites.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-semibold">อีเมลที่อนุญาต</th>
                <th className="py-2.5 px-4 font-semibold">ชื่อที่กำหนด</th>
                <th className="py-2.5 px-4 font-semibold">ระดับสิทธิ์</th>
                <th className="py-2.5 px-4 font-semibold">วันที่สร้าง</th>
                <th className="py-2.5 px-4 font-semibold text-right">ลบ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invites.map((inv) => (
                <tr key={inv.inviteId}>
                  <td className="py-2.5 px-4 font-mono">{inv.email}</td>
                  <td className="py-2.5 px-4 font-medium">{inv.displayName}</td>
                  <td className="py-2.5 px-4 font-mono font-semibold text-blue-900">{inv.role}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-500">
                    {formatTimestamp(inv.createdAt)}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={async () => {
                        if (!userProfile) return;
                        await deleteUserInvite(inv.inviteId, {
                          uid: userProfile.uid,
                          displayName: userProfile.displayName,
                        });
                        showToast('info', 'ลบคำเชิญแล้ว');
                        await loadData();
                      }}
                      className="p-1 text-red-600 hover:bg-red-50 rounded"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
              {invites.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    ยังไม่มีรายการเชิญเจ้าหน้าที่ล่วงหน้า
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Shared Edit User / Create Invite Modal */}
      {(editingUser || inviteOpen) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Shield className="w-5 h-5 text-blue-900" />
                {editingUser ? `กำหนดสิทธิ์: ${editingUser.email}` : 'สร้างคำเชิญผู้ใช้งานใหม่'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setEditingUser(null);
                  setInviteOpen(false);
                }}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={editingUser ? handleSaveUser : handleSaveInvite}
              className="space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    อีเมล Google / บัญชี *
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={Boolean(editingUser)}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ชื่อ-นามสกุล *
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ระดับสิทธิ์ (Role)
                  </label>
                  <select
                    value={role}
                    onChange={(e) => {
                      const r = e.target.value as UserRole;
                      setRole(r);
                      setPermissions(
                        r === 'ADMIN' ? DEFAULT_ADMIN_PERMISSIONS : DEFAULT_STAFF_PERMISSIONS
                      );
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="STAFF">STAFF (เจ้าหน้าที่คลังสินค้า)</option>
                    <option value="ADMIN">ADMIN (ผู้ดูแลระบบทั้งหมด)</option>
                  </select>
                </div>

                {editingUser && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      สถานะบัญชี
                    </label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as UserStatus)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="active">เปิดใช้งาน (Active)</option>
                      <option value="pending">รออนุมัติ (Pending)</option>
                      <option value="inactive">ปิดใช้งาน (Inactive)</option>
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">แผนก</label>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">เบอร์โทร</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {role === 'STAFF' && (
                <>
                  <div className="pt-3 border-t border-slate-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-bold text-slate-800">
                        คลังสินค้าที่ได้รับอนุญาต
                      </p>
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                        <input
                          type="checkbox"
                          checked={canAllWh}
                          onChange={(e) => setCanAllWh(e.target.checked)}
                        />
                        เข้าถึงได้ทุกคลังสินค้า
                      </label>
                    </div>
                    {!canAllWh && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {warehouses.map((w) => (
                          <label
                            key={w.warehouseId}
                            className="flex items-center gap-2 p-2 border border-slate-200 rounded-lg text-xs cursor-pointer hover:bg-slate-50"
                          >
                            <input
                              type="checkbox"
                              checked={allowedWhIds.includes(w.warehouseId)}
                              onChange={() => toggleWarehouse(w.warehouseId)}
                            />
                            <span className="font-medium">{w.warehouseName}</span>
                            <span className="font-mono text-slate-400">({w.warehouseCode})</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-200 space-y-2">
                    <p className="text-xs font-bold text-slate-800">
                      สิทธิ์การปฏิบัติงาน (Permissions)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {PERMISSION_LABELS.map((p) => (
                        <label
                          key={p.key}
                          className="flex items-center gap-2 p-2 border border-slate-200 rounded-lg text-xs cursor-pointer hover:bg-slate-50"
                        >
                          <input
                            type="checkbox"
                            checked={permissions[p.key]}
                            onChange={(e) =>
                              setPermissions((prev) => ({
                                ...prev,
                                [p.key]: e.target.checked,
                              }))
                            }
                          />
                          <span>{p.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setEditingUser(null);
                    setInviteOpen(false);
                  }}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-900 rounded-lg hover:bg-blue-950 disabled:opacity-50"
                >
                  {saving ? 'กำลังบันทึก...' : 'บันทึกสิทธิ์ผู้ใช้งาน'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
