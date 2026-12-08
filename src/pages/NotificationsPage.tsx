import { useMemo } from 'react';
import { Bell, AlertTriangle, XCircle, CheckCheck, ArrowRight } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWmsData } from '../contexts/WmsDataContext';
import { useToast } from '../contexts/ToastContext';
import { markNotificationRead } from '../services/wmsService';
import { formatThaiFirebaseError } from '../firebase/errorHandler';
import { formatNumber, formatTimestamp } from '../utils/formatters';
import { NavRoute } from '../layouts/AppLayout';

interface NotificationsPageProps {
  onNavigate: (route: NavRoute) => void;
}

export function NotificationsPage({ onNavigate }: NotificationsPageProps) {
  const { userProfile } = useAuth();
  const { notifications, inventory, products, accessibleWarehouses } = useWmsData();
  const { showToast } = useToast();

  const uid = userProfile?.uid || '';

  const productMap = useMemo(() => {
    const m = new Map<string, (typeof products)[number]>();
    products.forEach((p) => m.set(p.productId, p));
    return m;
  }, [products]);

  const warehouseMap = useMemo(() => {
    const m = new Map<string, string>();
    accessibleWarehouses.forEach((w) => m.set(w.warehouseId, w.warehouseName));
    return m;
  }, [accessibleWarehouses]);

  const liveLowAndOutStock = useMemo(() => {
    return inventory
      .filter((inv) => inv.availableQuantity <= inv.minimumStock)
      .sort((a, b) => a.availableQuantity - b.availableQuantity);
  }, [inventory]);

  const handleMarkRead = async (notifId: string) => {
    if (!uid) return;
    try {
      await markNotificationRead(notifId, uid);
      showToast('success', 'ทำเครื่องหมายว่าอ่านแล้ว');
    } catch (err) {
      showToast('error', 'อัปเดตสถานะไม่สำเร็จ', formatThaiFirebaseError(err));
    }
  };

  return (
    <div className="space-y-6">
      {/* Live Low Stock & Out-of-Stock Threshold Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-amber-600" />
            <h2 className="text-sm font-bold text-slate-900">
              สถานะสินค้าใกล้หมดและหมดสต็อกแบบ Real-time
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('stock-in')}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-900 hover:underline"
          >
            ไปหน้ารับสินค้าเข้า
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-semibold">สถานะ</th>
                <th className="py-2.5 px-4 font-semibold">รหัส / ชื่อสินค้า</th>
                <th className="py-2.5 px-4 font-semibold">คลังสินค้า</th>
                <th className="py-2.5 px-4 font-semibold text-right">คงเหลือพร้อมเบิก</th>
                <th className="py-2.5 px-4 font-semibold text-right">จำนวนขั้นต่ำ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {liveLowAndOutStock.map((inv) => {
                const prod = productMap.get(inv.productId);
                const isOut = inv.availableQuantity <= 0;
                return (
                  <tr key={inv.inventoryId} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-semibold">
                      {isOut ? (
                        <span className="inline-flex items-center gap-1 text-red-600">
                          <XCircle className="w-3.5 h-3.5" />
                          หมดสต็อก
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-700">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          ใกล้หมด
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4">
                      <span className="font-mono text-slate-500 mr-1.5">
                        {prod?.productCode}
                      </span>
                      <span className="font-semibold text-slate-900">
                        {prod?.productName || inv.productId}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">
                      {warehouseMap.get(inv.warehouseId) || inv.warehouseId}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono tabular-nums font-bold ${
                        isOut ? 'text-red-600' : 'text-amber-700'
                      }`}
                    >
                      {formatNumber(inv.availableQuantity)} {prod?.unit}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                      {formatNumber(inv.minimumStock)} {prod?.unit}
                    </td>
                  </tr>
                );
              })}
              {liveLowAndOutStock.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    สต็อกสินค้าทั้งหมดอยู่ในเกณฑ์ปกติ
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Saved Notifications Feed */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
          <Bell className="w-5 h-5 text-blue-900" />
          <h2 className="text-sm font-bold text-slate-900">ประวัติการแจ้งเตือนระบบ</h2>
        </div>
        <div className="divide-y divide-slate-100">
          {notifications.map((n) => {
            const isRead = n.readBy.includes(uid);
            return (
              <div
                key={n.notificationId}
                className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  isRead ? 'bg-white' : 'bg-blue-50/40'
                }`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-xs font-bold ${
                        n.severity === 'critical'
                          ? 'text-red-600'
                          : n.severity === 'warning'
                            ? 'text-amber-700'
                            : 'text-blue-900'
                      }`}
                    >
                      {n.title}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      · {formatTimestamp(n.updatedAt || n.createdAt)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">{n.message}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {n.productId && (
                    <button
                      type="button"
                      onClick={() => onNavigate('products')}
                      className="px-2.5 py-1.5 text-xs font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-lg"
                    >
                      ดูสินค้า
                    </button>
                  )}
                  {!isRead && (
                    <button
                      type="button"
                      onClick={() => void handleMarkRead(n.notificationId)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      อ่านแล้ว
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {notifications.length === 0 && (
            <div className="py-10 text-center text-sm text-slate-400">
              ยังไม่มีการแจ้งเตือนในระบบ
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
