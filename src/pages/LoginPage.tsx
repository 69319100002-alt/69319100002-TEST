import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  ShieldAlert,
  Warehouse,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { formatThaiFirebaseError } from '../firebase/errorHandler';

export function LoginPage() {
  const {
    firebaseUser,
    userProfile,
    loginWithGoogle,
    loginWithEmail,
    requestPasswordReset,
    resendVerificationEmail,
    logout,
  } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [showResetMode, setShowResetMode] = useState(false);

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setInfoMsg('');
    setSubmitting(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      setErrorMsg(formatThaiFirebaseError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    if (!email.trim()) {
      setErrorMsg('กรุณากรอกอีเมล');
      return;
    }

    setSubmitting(true);
    try {
      if (showResetMode) {
        await requestPasswordReset(email);
        setInfoMsg('ส่งลิงก์รีเซ็ตรหัสผ่านไปยังอีเมลของคุณแล้ว กรุณาตรวจสอบกล่องจดหมาย');
        setShowResetMode(false);
      } else {
        if (!password) {
          setErrorMsg('กรุณากรอกรหัสผ่าน');
          setSubmitting(false);
          return;
        }
        await loginWithEmail(email, password);
      }
    } catch (err) {
      setErrorMsg(formatThaiFirebaseError(err));
    } finally {
      setSubmitting(false);
    }
  };

  // Case 1: Logged in with unverified email
  if (firebaseUser && !firebaseUser.emailVerified) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8">
          <div className="w-12 h-12 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center mb-4">
            <Mail className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900 mb-2">กรุณายืนยันอีเมลก่อนเข้าใช้งาน</h1>
          <p className="text-sm text-slate-600 leading-relaxed mb-6">
            บัญชี <span className="font-mono font-medium text-slate-900">{firebaseUser.email}</span>{' '}
            ยังไม่ได้ยืนยันอีเมล เพื่อความปลอดภัยของระบบคลังสินค้า กรุณายืนยันอีเมลหรือเข้าสู่ระบบด้วย Google
          </p>
          {infoMsg && (
            <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
              {infoMsg}
            </div>
          )}
          {errorMsg && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {errorMsg}
            </div>
          )}
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={async () => {
                setSubmitting(true);
                try {
                  await resendVerificationEmail();
                  setInfoMsg('ส่งอีเมลยืนยันเรียบร้อยแล้ว กรุณาตรวจสอบอีเมลและรีเฟรชหน้านี้');
                } catch (err) {
                  setErrorMsg(formatThaiFirebaseError(err));
                } finally {
                  setSubmitting(false);
                }
              }}
              disabled={submitting}
              className="w-full py-2.5 px-4 bg-blue-900 text-white text-sm font-medium rounded-lg hover:bg-blue-950 transition-colors"
            >
              ส่งลิงก์ยืนยันอีเมลอีกครั้ง
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="w-full py-2.5 px-4 bg-white border border-slate-300 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors inline-flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              ออกจากระบบ
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Case 2: Logged in & verified, but pending Admin approval or deactivated
  if (firebaseUser && userProfile && userProfile.status !== 'active') {
    const isPending = userProfile.status === 'pending';
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8">
          <div
            className={`w-12 h-12 rounded-lg flex items-center justify-center mb-4 ${
              isPending ? 'bg-amber-50 text-amber-600' : 'bg-red-50 text-red-600'
            }`}
          >
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900 mb-2">
            {isPending ? 'บัญชีอยู่ระหว่างรอผู้ดูแลระบบอนุมัติ' : 'บัญชีถูกปิดการใช้งาน'}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed mb-4">
            {isPending
              ? 'บัญชีของคุณถูกสร้างเรียบร้อยแล้ว กรุณาแจ้งผู้ดูแลระบบ (Admin) เพื่อเปิดใช้งานและกำหนดสิทธิ์คลังสินค้าที่รับผิดชอบ'
              : 'บัญชีผู้ใช้งานนี้ถูกปิดการใช้งานโดยผู้ดูแลระบบ กรุณาติดต่อฝ่ายบริหารคลังสินค้า'}
          </p>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs text-slate-700 space-y-1 mb-6">
            <div>
              <span className="text-slate-500">ชื่อผู้ใช้:</span> {userProfile.displayName}
            </div>
            <div>
              <span className="text-slate-500">อีเมล:</span>{' '}
              <span className="font-mono">{userProfile.email}</span>
            </div>
            <div>
              <span className="text-slate-500">สถานะ:</span>{' '}
              <span className={isPending ? 'text-amber-700 font-medium' : 'text-red-700 font-medium'}>
                {isPending ? 'รออนุมัติสิทธิ์ (Pending)' : 'ปิดใช้งาน (Inactive)'}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full py-2.5 px-4 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 transition-colors inline-flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            ออกจากระบบ
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 grid lg:grid-cols-12">
      {/* Left Industrial Hero Panel */}
      <div className="hidden lg:flex lg:col-span-7 relative bg-slate-900 overflow-hidden flex-col justify-between p-12 text-white">
        <img
          src="/src/assets/images/factory_login_hero_1796701543646.jpg"
          alt="คลังสินค้าอุตสาหกรรมสมัยใหม่"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-900/65 to-slate-900/40" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-white/10 border border-white/20 flex items-center justify-center backdrop-blur-sm">
            <Warehouse className="w-5 h-5 text-white" />
          </div>
          <span className="text-base font-bold tracking-tight">Factory Inventory &amp; WMS</span>
        </div>

        <div className="relative z-10 max-w-xl space-y-5">
          <h2 className="text-3xl font-bold leading-tight text-white">
            ระบบบริหารจัดการสต็อกและคลังสินค้าโรงงานอุตสาหกรรมแบบ Real-time
          </h2>
          <p className="text-sm text-slate-200 leading-relaxed">
            รองรับการจัดการหลายคลังสินค้า ตำแหน่งจัดเก็บ การรับเข้า-เบิกออก โอนย้ายระหว่างคลัง
            ตรวจนับสต็อก สแกนบาร์โค้ด/QR Code และรายงานครบวงจรบนฐานข้อมูล Cloud Firestore
          </p>
          <div className="grid grid-cols-3 gap-4 pt-4 border-t border-white/15 text-xs">
            <div>
              <p className="font-semibold text-white">Multi-Warehouse</p>
              <p className="text-slate-300 mt-0.5">แยกยอดคงเหลือชัดเจนทุกคลัง</p>
            </div>
            <div>
              <p className="font-semibold text-white">Atomic Ledger</p>
              <p className="text-slate-300 mt-0.5">ป้องกันสต็อกติดลบและทำซ้ำ</p>
            </div>
            <div>
              <p className="font-semibold text-white">RBAC &amp; Audit Log</p>
              <p className="text-slate-300 mt-0.5">ควบคุมสิทธิ์และตรวจสอบย้อนหลัง</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Login Form Panel */}
      <div className="lg:col-span-5 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8">
          <div className="flex items-center gap-3 mb-6">
            <img
              src="/src/assets/images/factory_logo_mark_1796701542949.jpg"
              alt="โลโก้ระบบคลังสินค้า"
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-lg object-cover border border-slate-200"
            />
            <div>
              <h1 className="text-lg font-bold text-slate-900">เข้าสู่ระบบคลังสินค้า</h1>
              <p className="text-xs text-slate-500">Factory Inventory &amp; Warehouse Management</p>
            </div>
          </div>

          {errorMsg && (
            <div className="mb-4 p-3.5 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="mb-4 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 flex items-start gap-2.5 text-xs text-emerald-800">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{infoMsg}</span>
            </div>
          )}

          {/* Primary Google Sign-In */}
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={submitting}
            className="w-full py-2.5 px-4 bg-blue-900 hover:bg-blue-950 text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2.5 disabled:opacity-50"
          >
            <svg className="w-4 h-4 bg-white rounded-full p-0.5" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
              />
            </svg>
            เข้าสู่ระบบด้วยบัญชี Google
          </button>

          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="px-3 bg-white text-slate-500">
                {showResetMode ? 'รีเซ็ตรหัสผ่าน' : 'หรือเข้าสู่ระบบด้วยอีเมลและรหัสผ่าน'}
              </span>
            </div>
          </div>

          <form onSubmit={handleEmailSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                อีเมลผู้ใช้งาน
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                  required
                />
              </div>
            </div>

            {!showResetMode && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  รหัสผ่าน
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                    required
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => {
                  setShowResetMode(!showResetMode);
                  setErrorMsg('');
                  setInfoMsg('');
                }}
                className="text-blue-900 hover:underline font-medium inline-flex items-center gap-1"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {showResetMode ? 'กลับไปหน้าเข้าสู่ระบบ' : 'ลืมรหัสผ่าน?'}
              </button>
              <span className="text-slate-500">บัญชีเจ้าหน้าที่สร้างโดย Admin</span>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50"
            >
              {submitting
                ? 'กำลังดำเนินการ...'
                : showResetMode
                  ? 'ส่งลิงก์รีเซ็ตรหัสผ่าน'
                  : 'เข้าสู่ระบบ'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
