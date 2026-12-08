import { auth } from './config';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function formatThaiFirebaseError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);

  // Check if wrapped JSON FirestoreErrorInfo
  let message = raw;
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed && parsed.error) {
      message = parsed.error;
    }
  } catch {
    // Plain error message
  }

  if (message.includes('Missing or insufficient permissions') || message.includes('permission-denied')) {
    return 'คุณไม่มีสิทธิ์ดำเนินการนี้ หรือสิทธิ์การเข้าถึงคลังสินค้าไม่เพียงพอ กรุณาติดต่อผู้ดูแลระบบ';
  }
  if (message.includes('Quota exceeded')) {
    return 'โควตาการใช้งานฐานข้อมูลประจำวันเต็มแล้ว กรุณาตรวจสอบแพ็กเกจ Firebase หรือรอรีเซ็ตในวันถัดไป';
  }
  if (message.includes('auth/invalid-credential') || message.includes('auth/wrong-password') || message.includes('auth/user-not-found')) {
    return 'อีเมลหรือรหัสผ่านไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง';
  }
  if (message.includes('auth/operation-not-allowed')) {
    return 'ยังไม่ได้เปิดใช้งานวิธีเข้าสู่ระบบด้วยอีเมล/รหัสผ่านใน Firebase Console (Authentication > Sign-in method) กรุณาใช้ปุ่มเข้าสู่ระบบด้วย Google หรือเปิดใช้งานใน Console';
  }
  if (message.includes('auth/popup-closed-by-user')) {
    return 'ยกเลิกการเข้าสู่ระบบด้วย Google';
  }
  if (message.includes('auth/too-many-requests')) {
    return 'มีการทำรายการบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่อีกครั้ง';
  }
  if (message.includes('auth/weak-password')) {
    return 'รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร';
  }
  if (message.includes('auth/requires-recent-login')) {
    return 'เพื่อความปลอดภัย กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่ก่อนเปลี่ยนรหัสผ่าน';
  }
  if (message.includes('unavailable') || message.includes('offline')) {
    return 'ไม่สามารถเชื่อมต่อฐานข้อมูลได้ กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ต';
  }
  return message;
}
