import { Timestamp } from 'firebase/firestore';

export type UserRole = 'ADMIN' | 'STAFF';
export type UserStatus = 'active' | 'inactive' | 'pending';
export type EntityStatus = 'active' | 'inactive';

export type ProductType =
  | 'Raw Material'
  | 'Finished Goods'
  | 'Semi-Finished Goods'
  | 'Spare Parts'
  | 'Consumables'
  | 'Equipment';

export const PRODUCT_TYPE_LABELS: Record<ProductType, string> = {
  'Raw Material': 'วัตถุดิบ (Raw Material)',
  'Finished Goods': 'สินค้าสำเร็จรูป (Finished Goods)',
  'Semi-Finished Goods': 'สินค้ากึ่งสำเร็จรูป (Semi-Finished Goods)',
  'Spare Parts': 'อะไหล่ (Spare Parts)',
  Consumables: 'วัสดุสิ้นเปลือง (Consumables)',
  Equipment: 'อุปกรณ์โรงงาน (Equipment)',
};

export type TransactionType =
  | 'STOCK_IN'
  | 'STOCK_OUT'
  | 'TRANSFER_OUT'
  | 'TRANSFER_IN'
  | 'STOCK_ADJUSTMENT'
  | 'STOCK_COUNT';

export const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  STOCK_IN: 'รับสินค้าเข้า',
  STOCK_OUT: 'เบิกสินค้าออก',
  TRANSFER_OUT: 'โอนย้ายออก',
  TRANSFER_IN: 'รับโอนเข้า',
  STOCK_ADJUSTMENT: 'ปรับปรุงยอดสต็อก',
  STOCK_COUNT: 'ปรับยอดจากตรวจนับ',
};

export type TransferStatus =
  | 'Draft'
  | 'Pending'
  | 'Approved'
  | 'In Transit'
  | 'Completed'
  | 'Rejected'
  | 'Cancelled';

export const TRANSFER_STATUS_LABELS: Record<TransferStatus, string> = {
  Draft: 'ร่างเอกสาร',
  Pending: 'รออนุมัติ',
  Approved: 'อนุมัติแล้ว (รอจัดส่ง)',
  'In Transit': 'กำลังขนส่ง',
  Completed: 'รับสินค้าครบถ้วน',
  Rejected: 'ปฏิเสธคำขอ',
  Cancelled: 'ยกเลิก',
};

export type StockCountStatus = 'Draft' | 'Submitted' | 'Approved' | 'Rejected';

export const STOCK_COUNT_STATUS_LABELS: Record<StockCountStatus, string> = {
  Draft: 'กำลังตรวจนับ',
  Submitted: 'ส่งรอตรวจสอบ',
  Approved: 'อนุมัติและปรับยอดแล้ว',
  Rejected: 'ปฏิเสธผลตรวจนับ',
};

export type NotificationType =
  | 'LOW_STOCK'
  | 'OUT_OF_STOCK'
  | 'TRANSFER_PENDING'
  | 'STOCK_COUNT_PENDING'
  | 'SYSTEM';

export type NotificationSeverity = 'info' | 'warning' | 'critical';

export interface UserPermissions {
  canViewProducts: boolean;
  canManageProducts: boolean;
  canStockIn: boolean;
  canStockOut: boolean;
  canTransfer: boolean;
  canApproveTransfer: boolean;
  canStockCount: boolean;
  canAdjustStock: boolean;
  canViewReports: boolean;
}

export const DEFAULT_ADMIN_PERMISSIONS: UserPermissions = {
  canViewProducts: true,
  canManageProducts: true,
  canStockIn: true,
  canStockOut: true,
  canTransfer: true,
  canApproveTransfer: true,
  canStockCount: true,
  canAdjustStock: true,
  canViewReports: true,
};

export const DEFAULT_STAFF_PERMISSIONS: UserPermissions = {
  canViewProducts: true,
  canManageProducts: false,
  canStockIn: true,
  canStockOut: true,
  canTransfer: true,
  canApproveTransfer: false,
  canStockCount: true,
  canAdjustStock: false,
  canViewReports: true,
};

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: UserStatus;
  department?: string;
  phone?: string;
  canAccessAllWarehouses: boolean;
  allowedWarehouseIds: string[];
  permissions: UserPermissions;
  claimedInviteId?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserInvite {
  inviteId: string;
  email: string;
  displayName: string;
  role: UserRole;
  department?: string;
  phone?: string;
  canAccessAllWarehouses: boolean;
  allowedWarehouseIds: string[];
  permissions: UserPermissions;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Product {
  productId: string;
  productCode: string;
  barcode: string;
  qrCode: string;
  productName: string;
  description?: string;
  categoryId: string;
  productType: ProductType;
  unit: string;
  costPrice: number;
  sellingPrice?: number;
  minimumStock: number;
  imageUrl?: string;
  status: EntityStatus;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Category {
  categoryId: string;
  categoryCode: string;
  categoryName: string;
  description?: string;
  status: EntityStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Warehouse {
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  address?: string;
  description?: string;
  manager?: string;
  status: EntityStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface WarehouseLocation {
  locationId: string;
  warehouseId: string;
  locationCode: string;
  locationName: string;
  zone?: string;
  shelf?: string;
  description?: string;
  status: EntityStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface InventoryRecord {
  inventoryId: string;
  productId: string;
  warehouseId: string;
  locationId: string;
  quantity: number;
  reservedQuantity: number;
  availableQuantity: number;
  minimumStock: number;
  lastTransactionId: string;
  updatedAt?: Timestamp;
}

export interface StockTransaction {
  transactionId: string;
  documentNumber: string;
  idempotencyKey: string;
  transactionType: TransactionType;
  productId: string;
  productCode?: string;
  productName?: string;
  warehouseId: string;
  warehouseName?: string;
  locationId: string;
  locationName?: string;
  quantityIn: number;
  quantityOut: number;
  previousBalance: number;
  newBalance: number;
  unit?: string;
  unitCost?: number;
  lotNumber?: string;
  manufacturedDate?: string;
  expiryDate?: string;
  supplierId?: string;
  department?: string;
  purpose?: string;
  referenceDocId?: string;
  performedBy: string;
  performedByName: string;
  note?: string;
  attachmentUrl?: string;
  createdAt?: Timestamp;
}

export interface TransferLineItem {
  productId: string;
  productCode: string;
  productName: string;
  sourceLocationId: string;
  sourceLocationName: string;
  destinationLocationId: string;
  destinationLocationName: string;
  quantity: number;
  unit: string;
}

export interface StockTransfer {
  transferId: string;
  documentNumber: string;
  sourceWarehouseId: string;
  sourceWarehouseName?: string;
  destinationWarehouseId: string;
  destinationWarehouseName?: string;
  transferDate: string;
  items: TransferLineItem[];
  requestedBy: string;
  requestedByName: string;
  approvedBy?: string;
  shippedBy?: string;
  receivedBy?: string;
  receivedByName?: string;
  status: TransferStatus;
  note?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StockCountLineItem {
  productId: string;
  productCode: string;
  productName: string;
  locationId: string;
  locationName: string;
  unit: string;
  systemQuantity: number;
  actualQuantity: number;
  variance: number;
  note?: string;
}

export interface StockCount {
  countId: string;
  documentNumber: string;
  warehouseId: string;
  warehouseName?: string;
  countDate: string;
  items: StockCountLineItem[];
  status: StockCountStatus;
  createdBy: string;
  createdByName: string;
  approvedBy?: string;
  approvedByName?: string;
  note?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Supplier {
  supplierId: string;
  supplierCode: string;
  supplierName: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  address?: string;
  taxId?: string;
  note?: string;
  status: EntityStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface WmsNotification {
  notificationId: string;
  type: NotificationType;
  title: string;
  message: string;
  severity: NotificationSeverity;
  productId?: string;
  warehouseId?: string;
  referenceId?: string;
  readBy: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AuditLog {
  auditId: string;
  userId: string;
  userName: string;
  action: string;
  collectionName: string;
  documentId: string;
  oldData?: Record<string, unknown>;
  newData?: Record<string, unknown>;
  description: string;
  createdAt?: Timestamp;
}

export interface SystemSettings {
  factoryName: string;
  logoUrl?: string;
  address?: string;
  phone?: string;
  docPrefixIn: string;
  docPrefixOut: string;
  docPrefixTransfer: string;
  docPrefixCount: string;
  units: string[];
  currency: string;
  dateFormat: string;
  lowStockAlertEnabled: boolean;
  requireTransferApproval: boolean;
  requireCountApproval: boolean;
  reportFooterNote?: string;
  updatedBy: string;
  updatedAt?: Timestamp;
}

export const DEFAULT_SETTINGS: Omit<SystemSettings, 'updatedBy' | 'updatedAt'> = {
  factoryName: 'โรงงานอุตสาหกรรมต้นแบบ (Factory WMS)',
  logoUrl: '/src/assets/images/factory_logo_mark_1796701542949.jpg',
  address: '',
  phone: '',
  docPrefixIn: 'RCV',
  docPrefixOut: 'ISS',
  docPrefixTransfer: 'TRF',
  docPrefixCount: 'CNT',
  units: ['ชิ้น', 'กิโลกรัม', 'เมตร', 'ลิตร', 'กล่อง', 'แผ่น', 'ชุด', 'ม้วน'],
  currency: 'THB',
  dateFormat: 'dd/MM/yyyy',
  lowStockAlertEnabled: true,
  requireTransferApproval: true,
  requireCountApproval: true,
  reportFooterNote: 'เอกสารออกจากระบบ Factory Inventory & Warehouse Management System',
};

// Validation Synchronicity Constants (synchronized with firebase-blueprint.json & firestore.rules)
export const FIELD_LIMITS = {
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  ID_MAX: 128,
  EMAIL_MAX: 160,
  DISPLAY_NAME_MAX: 120,
  PRODUCT_CODE_MAX: 64,
  BARCODE_MAX: 128,
  QRCODE_MAX: 256,
  PRODUCT_NAME_MAX: 200,
  DESCRIPTION_MAX: 1000,
  SHORT_DESC_MAX: 500,
  UNIT_MAX: 40,
  NOTE_MAX: 500,
  URL_MAX: 1000,
  ADDRESS_MAX: 400,
  PHONE_MAX: 40,
} as const;
