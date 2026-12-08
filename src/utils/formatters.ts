import { Timestamp } from 'firebase/firestore';
import { FIELD_LIMITS } from '../types/wms';

export function generateSafeId(prefix = 'DOC'): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase() || 'DOC';
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${cleanPrefix}_${rand}`;
}

export function buildInventoryDocId(
  productId: string,
  warehouseId: string,
  locationId: string
): string {
  return `${productId}__${warehouseId}__${locationId}`;
}

export function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function assertValidId(id: string, label = 'รหัสอ้างอิง'): string {
  const cleaned = id.trim();
  if (!cleaned || cleaned.length > FIELD_LIMITS.ID_MAX || !FIELD_LIMITS.ID_REGEX.test(cleaned)) {
    throw new Error(`${label}ไม่ถูกต้อง (ใช้ได้เฉพาะตัวอักษรภาษาอังกฤษ ตัวเลข _ และ -)`);
  }
  return cleaned;
}

export function formatCurrency(amount: number, currency = 'THB'): string {
  const num = Number.isFinite(amount) ? amount : 0;
  try {
    return new Intl.NumberFormat('th-TH', {
      style: 'currency',
      currency: currency === 'THB' ? 'THB' : 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `${num.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
  }
}

export function formatNumber(value: number): string {
  const num = Number.isFinite(value) ? value : 0;
  return num.toLocaleString('th-TH');
}

export function formatTimestamp(ts?: Timestamp | Date | string | null, withTime = true): string {
  if (!ts) return '-';
  let date: Date;
  if (ts instanceof Timestamp) {
    date = ts.toDate();
  } else if (ts instanceof Date) {
    date = ts;
  } else {
    date = new Date(ts);
  }
  if (Number.isNaN(date.getTime())) return '-';

  return new Intl.DateTimeFormat('th-TH', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    ...(withTime
      ? {
          hour: '2-digit',
          minute: '2-digit',
        }
      : {}),
  }).format(date);
}

export function toDateInputValue(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const result: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val !== undefined) {
      result[key] = val;
    }
  }
  return result as T;
}

export function getStockStatus(
  availableQuantity: number,
  minimumStock: number
): 'OUT_OF_STOCK' | 'LOW_STOCK' | 'NORMAL' {
  if (availableQuantity <= 0) return 'OUT_OF_STOCK';
  if (availableQuantity <= minimumStock) return 'LOW_STOCK';
  return 'NORMAL';
}
