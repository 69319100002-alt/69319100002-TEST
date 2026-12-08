import React, { useState } from 'react';
import {
  LayoutDashboard,
  Package,
  Tags,
  Warehouse,
  MapPin,
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowLeftRight,
  ClipboardCheck,
  History,
  QrCode,
  Truck,
  FileBarChart2,
  Bell,
  ShieldCheck,
  Users,
  Settings,
  Menu,
  X,
  LogOut,
  UserCog,
  KeyRound,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWmsData } from '../contexts/WmsDataContext';
import { useToast } from '../contexts/ToastContext';
import { formatThaiFirebaseError } from '../firebase/errorHandler';

export type NavRoute =
  | 'dashboard'
  | 'products'
  | 'categories'
  | 'warehouses'
  | 'locations'
  | 'stock-in'
  | 'stock-out'
  | 'transfers'
  | 'stock-count'
  | 'movements'
  | 'barcode'
  | 'suppliers'
  | 'reports'
  | 'notifications'
  | 'audit-logs'
  | 'users'
  | 'settings';

export interface NavItem {
  id: NavRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'products', label: 'จัดการสินค้า', icon: Package },
  { id: 'categories', label: 'หมวดหมู่สินค้า', icon: Tags },
  { id: 'warehouses', label: 'คลังสินค้า', icon: Warehouse },
  { id: 'locations', label: 'ตำแหน่งจัดเก็บ', icon: MapPin },
  { id: 'stock-in', label: 'รับสินค้าเข้า', icon: ArrowDownToLine },
  { id: 'stock-out', label: 'เบิกสินค้าออก', icon: ArrowUpFromLine },
  { id: 'transfers', label: 'โอนย้ายสินค้า', icon: ArrowLeftRight },
  { id: 'stock-count', label: 'ตรวจนับสต็อก', icon: ClipboardCheck },
  { id: 'movements', label: 'ประวัติการเคลื่อนไหว', icon: History },
  { id: 'barcode', label: 'บาร์โค้ด / QR Code', icon: QrCode },
  { id: 'suppliers', label: 'ผู้จำหน่าย', icon: Truck },
  { id: 'reports', label: 'รายงาน', icon: FileBarChart2 },
  { id: 'notifications', label: 'การแจ้งเตือน', icon: Bell },
  { id: 'audit-logs', label: 'ประวัติการแก้ไขข้อมูล', icon: ShieldCheck, adminOnly: true },
  { id: 'users', label: 'จัดการผู้ใช้งาน', icon: Users, adminOnly: true },
  { id: 'settings', label: 'ตั้งค่าระบบ', icon: Settings, adminOnly: true },
];

interface AppLayoutProps {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  children: React.ReactNode;
}

export function AppLayout({ activeRoute, onNavigate, children }: AppLayoutProps) {
  const { userProfile, isAdmin, logout, updateOwnProfile, changePassword, firebaseUser } = useAuth();
  const { settings, unreadNotificationsCount } = useWmsData();
  const { showToast } = useToast();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);

  const [displayName, setDisplayName] = useState(userProfile?.displayName || '');
  const [department, setDepartment] = useState(userProfile?.department || '');
  const [phone, setPhone] = useState(userProfile?.phone || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const visibleNavItems = NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);
  const currentTitle = NAV_ITEMS.find((i) => i.id === activeRoute)?.label || 'Dashboard';

  const hasPasswordProvider = Boolean(
    firebaseUser?.providerData.some((p) => p.providerId === 'password')
  );

  const openProfileModal = () => {
    setDisplayName(userProfile?.displayName || '');
    setDepartment(userProfile?.department || '');
    setPhone(userProfile?.phone || '');
    setCurrentPassword('');
    setNewPassword('');
    setProfileModalOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateOwnProfile({ displayName, department, phone });
      if (newPassword.trim()) {
        if (!currentPassword) {
          throw new Error('กรุณากรอกรหัสผ่านปัจจุบันเพื่อเปลี่ยนรหัสผ่าน');
        }
        await changePassword(currentPassword, newPassword);
      }
      showToast('success', 'อัปเดตข้อมูลโปรไฟล์เรียบร้อย');
      setProfileModalOpen(false);
    } catch (err) {
      showToast('error', 'ไม่สามารถอัปเดตโปรไฟล์ได้', formatThaiFirebaseError(err));
    } finally {
      setSavingProfile(false);
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-slate-900 text-slate-200">
      {/* Brand */}
      <div className="h-16 px-4 flex items-center gap-3 border-b border-slate-800 shrink-0">
        <img
          src={settings.logoUrl || '/src/assets/images/factory_logo_mark_1796701542949.jpg'}
          alt="โลโก้โรงงาน"
          referrerPolicy="no-referrer"
          className="w-9 h-9 rounded-lg object-cover bg-white shrink-0"
        />
        <div className="min-w-0">
          <p className="text-sm font-bold text-white truncate">Factory WMS</p>
          <p className="text-[11px] text-slate-400 truncate">{settings.factoryName}</p>
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeRoute === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigate(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-left ${
                isActive
                  ? 'bg-blue-800 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'notifications' && unreadNotificationsCount > 0 && (
                <span className="px-1.5 py-0.5 text-[11px] font-mono tabular-nums bg-red-600 text-white rounded">
                  {unreadNotificationsCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom User Card */}
      <div className="p-3 border-t border-slate-800 shrink-0 space-y-2">
        <div className="px-2 py-1.5">
          <p className="text-xs font-semibold text-white truncate">{userProfile?.displayName}</p>
          <p className="text-[11px] text-slate-400 truncate">
            {userProfile?.role === 'ADMIN' ? 'ผู้ดูแลระบบ (ADMIN)' : 'เจ้าหน้าที่คลัง (STAFF)'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void logout()}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 hover:text-white rounded-lg transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          ออกจากระบบ
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen no-print">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] h-full z-50">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute top-4 right-3 text-slate-300 hover:text-white p-1"
              aria-label="ปิดเมนู"
            >
              <X className="w-5 h-5" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Topbar */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
              aria-label="เปิดเมนู"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                {currentTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="relative p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
              aria-label="การแจ้งเตือน"
            >
              <Bell className="w-5 h-5" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-red-600 text-white text-[10px] font-mono tabular-nums font-semibold rounded-full flex items-center justify-center">
                  {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={openProfileModal}
              className="flex items-center gap-2.5 pl-2 pr-3 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <UserCog className="w-4 h-4 text-blue-900" />
              <span className="hidden sm:inline text-xs font-medium text-slate-800 max-w-[140px] truncate">
                {userProfile?.displayName}
              </span>
              <span className="text-[11px] font-mono text-slate-500">
                {userProfile?.role}
              </span>
            </button>
          </div>
        </header>

        {/* Viewport Body */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto">{children}</main>
      </div>

      {/* Profile & Change Password Modal */}
      {profileModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">ข้อมูลโปรไฟล์ผู้ใช้งาน</h3>
              <button
                type="button"
                onClick={() => setProfileModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-600 space-y-1">
                <div>
                  อีเมล: <span className="font-mono text-slate-900">{userProfile?.email}</span>
                </div>
                <div>
                  ระดับสิทธิ์: <span className="font-semibold text-blue-900">{userProfile?.role}</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ชื่อ-นามสกุล
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">แผนก</label>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    เบอร์โทรศัพท์
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                  />
                </div>
              </div>

              {hasPasswordProvider && (
                <div className="pt-3 border-t border-slate-200 space-y-3">
                  <p className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-slate-500" />
                    เปลี่ยนรหัสผ่าน (เว้นว่างหากไม่ต้องการเปลี่ยน)
                  </p>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="รหัสผ่านปัจจุบัน"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                  />
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="รหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร)"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setProfileModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  ปิด
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-900 rounded-lg hover:bg-blue-950 disabled:opacity-50"
                >
                  {savingProfile ? 'กำลังบันทึก...' : 'บันทึกข้อมูล'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
