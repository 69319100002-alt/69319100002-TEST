import React, { useEffect, useState } from 'react';
import { Settings, Upload, Plus, X, Save } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWmsData } from '../contexts/WmsDataContext';
import { useToast } from '../contexts/ToastContext';
import { saveSystemSettings, uploadFileToStorage } from '../services/wmsService';
import { formatThaiFirebaseError } from '../firebase/errorHandler';

export function SettingsPage() {
  const { userProfile, isAdmin } = useAuth();
  const { settings } = useWmsData();
  const { showToast } = useToast();

  const [factoryName, setFactoryName] = useState(settings.factoryName);
  const [logoUrl, setLogoUrl] = useState(settings.logoUrl || '');
  const [address, setAddress] = useState(settings.address || '');
  const [phone, setPhone] = useState(settings.phone || '');
  const [docPrefixIn, setDocPrefixIn] = useState(settings.docPrefixIn);
  const [docPrefixOut, setDocPrefixOut] = useState(settings.docPrefixOut);
  const [docPrefixTransfer, setDocPrefixTransfer] = useState(settings.docPrefixTransfer);
  const [docPrefixCount, setDocPrefixCount] = useState(settings.docPrefixCount);
  const [units, setUnits] = useState<string[]>(settings.units);
  const [newUnit, setNewUnit] = useState('');
  const [currency, setCurrency] = useState(settings.currency);
  const [dateFormat, setDateFormat] = useState(settings.dateFormat);
  const [lowStockAlertEnabled, setLowStockAlertEnabled] = useState(settings.lowStockAlertEnabled);
  const [requireTransferApproval, setRequireTransferApproval] = useState(
    settings.requireTransferApproval
  );
  const [requireCountApproval, setRequireCountApproval] = useState(settings.requireCountApproval);
  const [reportFooterNote, setReportFooterNote] = useState(settings.reportFooterNote || '');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setFactoryName(settings.factoryName);
    setLogoUrl(settings.logoUrl || '');
    setAddress(settings.address || '');
    setPhone(settings.phone || '');
    setDocPrefixIn(settings.docPrefixIn);
    setDocPrefixOut(settings.docPrefixOut);
    setDocPrefixTransfer(settings.docPrefixTransfer);
    setDocPrefixCount(settings.docPrefixCount);
    setUnits(settings.units);
    setCurrency(settings.currency);
    setDateFormat(settings.dateFormat);
    setLowStockAlertEnabled(settings.lowStockAlertEnabled);
    setRequireTransferApproval(settings.requireTransferApproval);
    setRequireCountApproval(settings.requireCountApproval);
    setReportFooterNote(settings.reportFooterNote || '');
  }, [settings]);

  if (!isAdmin) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
        หน้านี้สงวนสิทธิ์เฉพาะผู้ดูแลระบบ (Admin) เท่านั้น
      </div>
    );
  }

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const url = await uploadFileToStorage(file, 'settings');
      setLogoUrl(url);
      showToast('success', 'อัปโหลดโลโก้โรงงานเรียบร้อย');
    } catch (err) {
      showToast('error', 'อัปโหลดโลโก้ไม่สำเร็จ', formatThaiFirebaseError(err));
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleAddUnit = () => {
    const u = newUnit.trim();
    if (!u || units.includes(u)) return;
    setUnits((prev) => [...prev, u]);
    setNewUnit('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    if (units.length === 0) {
      showToast('error', 'ต้องมีหน่วยนับสินค้าอย่างน้อย 1 หน่วย');
      return;
    }
    setSaving(true);
    try {
      await saveSystemSettings(
        {
          factoryName: factoryName.trim(),
          logoUrl: logoUrl.trim(),
          address: address.trim(),
          phone: phone.trim(),
          docPrefixIn: docPrefixIn.trim(),
          docPrefixOut: docPrefixOut.trim(),
          docPrefixTransfer: docPrefixTransfer.trim(),
          docPrefixCount: docPrefixCount.trim(),
          units,
          currency,
          dateFormat,
          lowStockAlertEnabled,
          requireTransferApproval,
          requireCountApproval,
          reportFooterNote: reportFooterNote.trim(),
        },
        { uid: userProfile.uid, displayName: userProfile.displayName }
      );
      showToast('success', 'บันทึกการตั้งค่าระบบเรียบร้อย');
    } catch (err) {
      showToast('error', 'บันทึกการตั้งค่าไม่สำเร็จ', formatThaiFirebaseError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-4xl">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
          <Settings className="w-5 h-5 text-blue-900" />
          <h2 className="text-base font-bold text-slate-900">ข้อมูลโรงงานและโลโก้</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">ชื่อโรงงาน *</label>
            <input
              type="text"
              value={factoryName}
              onChange={(e) => setFactoryName(e.target.value)}
              required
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
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">ที่อยู่โรงงาน</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">โลโก้โรงงาน</label>
            <div className="flex flex-wrap items-center gap-3">
              {logoUrl && (
                <img
                  src={logoUrl}
                  alt="โลโก้"
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-lg object-cover border border-slate-200"
                />
              )}
              <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg text-xs font-medium cursor-pointer">
                <Upload className="w-4 h-4" />
                {uploadingLogo ? 'กำลังอัปโหลด...' : 'อัปโหลดโลโก้'}
                <input type="file" accept="image/*" onChange={handleUploadLogo} className="hidden" />
              </label>
              <input
                type="text"
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                placeholder="URL โลโก้โรงงาน"
                className="flex-1 min-w-[200px] px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Document Numbers & Units */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <h3 className="text-sm font-bold text-slate-900 border-b border-slate-200 pb-3">
          รูปแบบเลขที่เอกสาร สกุลเงิน และหน่วยนับสินค้า
        </h3>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">นำหน้าใบรับเข้า</label>
            <input
              type="text"
              value={docPrefixIn}
              onChange={(e) => setDocPrefixIn(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">นำหน้าใบเบิกออก</label>
            <input
              type="text"
              value={docPrefixOut}
              onChange={(e) => setDocPrefixOut(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">นำหน้าใบโอนย้าย</label>
            <input
              type="text"
              value={docPrefixTransfer}
              onChange={(e) => setDocPrefixTransfer(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">นำหน้าใบตรวจนับ</label>
            <input
              type="text"
              value={docPrefixCount}
              onChange={(e) => setDocPrefixCount(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">สกุลเงิน</label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="THB">THB (บาท)</option>
              <option value="USD">USD (ดอลลาร์สหรัฐ)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">รูปแบบวันที่</label>
            <select
              value={dateFormat}
              onChange={(e) => setDateFormat(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="dd/MM/yyyy">dd/MM/yyyy</option>
              <option value="yyyy-MM-dd">yyyy-MM-dd</option>
            </select>
          </div>
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-medium text-slate-700">หน่วยนับสินค้า</label>
          <div className="flex flex-wrap gap-2">
            {units.map((u) => (
              <span
                key={u}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 border border-slate-200 rounded-md text-xs text-slate-800"
              >
                {u}
                <button
                  type="button"
                  onClick={() => setUnits((prev) => prev.filter((item) => item !== u))}
                  className="text-slate-400 hover:text-red-600"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-2 max-w-xs pt-1">
            <input
              type="text"
              value={newUnit}
              onChange={(e) => setNewUnit(e.target.value)}
              placeholder="เพิ่มหน่วยนับใหม่..."
              className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
            <button
              type="button"
              onClick={handleAddUnit}
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-900 text-white text-xs rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              เพิ่ม
            </button>
          </div>
        </div>
      </div>

      {/* Workflow & Alerts */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="text-sm font-bold text-slate-900 border-b border-slate-200 pb-3">
          การอนุมัติรายการ การแจ้งเตือน และรายงาน
        </h3>

        <label className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={lowStockAlertEnabled}
            onChange={(e) => setLowStockAlertEnabled(e.target.checked)}
          />
          <span>เปิดใช้งานแจ้งเตือนอัตโนมัติเมื่อสินค้าต่ำกว่าจำนวนขั้นต่ำหรือหมดสต็อก</span>
        </label>

        <label className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={requireTransferApproval}
            onChange={(e) => setRequireTransferApproval(e.target.checked)}
          />
          <span>บังคับให้ผู้ดูแลระบบ (Admin) อนุมัติใบโอนย้ายสินค้าก่อนส่งออกจากคลังต้นทาง</span>
        </label>

        <label className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={requireCountApproval}
            onChange={(e) => setRequireCountApproval(e.target.checked)}
          />
          <span>บังคับให้ผู้ดูแลระบบอนุมัติผลตรวจนับสต็อกก่อนปรับยอดคงเหลือ</span>
        </label>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            ข้อความท้ายรายงาน (Report Footer)
          </label>
          <input
            type="text"
            value={reportFooterNote}
            onChange={(e) => setReportFooterNote(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving || uploadingLogo}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-900 hover:bg-blue-950 text-white text-sm font-medium rounded-lg disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          {saving ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่าระบบ'}
        </button>
      </div>
    </form>
  );
}
