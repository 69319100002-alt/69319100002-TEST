import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  deleteDoc,
  where,
  writeBatch,
  arrayUnion,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, storage } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errorHandler';
import {
  AuditLog,
  Category,
  FIELD_LIMITS,
  InventoryRecord,
  Product,
  ProductType,
  StockCount,
  StockCountLineItem,
  StockTransaction,
  StockTransfer,
  Supplier,
  SystemSettings,
  TransferLineItem,
  UserInvite,
  UserProfile,
  Warehouse,
  WarehouseLocation,
} from '../types/wms';
import {
  assertValidId,
  buildInventoryDocId,
  generateSafeId,
  sanitizeString,
  stripUndefined,
} from '../utils/formatters';

interface ActorInfo {
  uid: string;
  displayName: string;
}

function buildAuditEntry(
  actor: ActorInfo,
  action: string,
  collectionName: string,
  documentId: string,
  description: string,
  oldData?: Record<string, unknown>,
  newData?: Record<string, unknown>
): Omit<AuditLog, 'createdAt'> & { createdAt: ReturnType<typeof serverTimestamp> } {
  const auditId = generateSafeId('AUD');
  return stripUndefined({
    auditId,
    userId: actor.uid,
    userName: sanitizeString(actor.displayName || 'ผู้ใช้งาน', FIELD_LIMITS.DISPLAY_NAME_MAX),
    action: sanitizeString(action, 64),
    collectionName: sanitizeString(collectionName, 64),
    documentId: sanitizeString(documentId, FIELD_LIMITS.ID_MAX),
    oldData,
    newData,
    description: sanitizeString(description, FIELD_LIMITS.SHORT_DESC_MAX),
    createdAt: serverTimestamp(),
  });
}

// Upload product image or document attachment to Firebase Storage
export async function uploadFileToStorage(file: File, folder: string): Promise<string> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storageRef = ref(storage, `${folder}/${Date.now()}_${safeName}`);
  await uploadBytes(storageRef, file);
  return await getDownloadURL(storageRef);
}

// ============================================================================
// Master Data CRUD: Categories
// ============================================================================
export async function saveCategory(
  data: {
    categoryId?: string;
    categoryCode: string;
    categoryName: string;
    description?: string;
    status: 'active' | 'inactive';
  },
  actor: ActorInfo,
  existing?: Category
): Promise<string> {
  const categoryId = data.categoryId ? assertValidId(data.categoryId) : generateSafeId('CAT');
  const path = `categories/${categoryId}`;
  try {
    const batch = writeBatch(db);
    const catRef = doc(db, 'categories', categoryId);

    const payload = stripUndefined({
      categoryId,
      categoryCode: sanitizeString(data.categoryCode, 40),
      categoryName: sanitizeString(data.categoryName, 120),
      description: sanitizeString(data.description || '', FIELD_LIMITS.SHORT_DESC_MAX),
      status: data.status,
      updatedAt: serverTimestamp(),
      ...(existing ? {} : { createdAt: serverTimestamp() }),
    });

    if (existing) {
      batch.update(catRef, payload);
    } else {
      batch.set(catRef, payload);
    }

    const audit = buildAuditEntry(
      actor,
      existing ? 'UPDATE_CATEGORY' : 'CREATE_CATEGORY',
      'categories',
      categoryId,
      `${existing ? 'แก้ไข' : 'เพิ่ม'}หมวดหมู่สินค้า ${payload.categoryName} (${payload.categoryCode})`,
      existing ? { categoryCode: existing.categoryCode, categoryName: existing.categoryName, status: existing.status } : undefined,
      { categoryCode: payload.categoryCode, categoryName: payload.categoryName, status: payload.status }
    );
    batch.set(doc(db, 'audit_logs', audit.auditId), audit);

    await batch.commit();
    return categoryId;
  } catch (error) {
    handleFirestoreError(error, existing ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

// ============================================================================
// Master Data CRUD: Warehouses & Locations
// ============================================================================
export async function saveWarehouse(
  data: {
    warehouseId?: string;
    warehouseCode: string;
    warehouseName: string;
    address?: string;
    description?: string;
    manager?: string;
    status: 'active' | 'inactive';
  },
  actor: ActorInfo,
  existing?: Warehouse
): Promise<string> {
  const warehouseId = data.warehouseId ? assertValidId(data.warehouseId) : generateSafeId('WH');
  const path = `warehouses/${warehouseId}`;
  try {
    const batch = writeBatch(db);
    const whRef = doc(db, 'warehouses', warehouseId);

    const payload = stripUndefined({
      warehouseId,
      warehouseCode: sanitizeString(data.warehouseCode, 40),
      warehouseName: sanitizeString(data.warehouseName, 160),
      address: sanitizeString(data.address || '', FIELD_LIMITS.ADDRESS_MAX),
      description: sanitizeString(data.description || '', FIELD_LIMITS.SHORT_DESC_MAX),
      manager: sanitizeString(data.manager || '', FIELD_LIMITS.DISPLAY_NAME_MAX),
      status: data.status,
      updatedAt: serverTimestamp(),
      ...(existing ? {} : { createdAt: serverTimestamp() }),
    });

    if (existing) {
      batch.update(whRef, payload);
    } else {
      batch.set(whRef, payload);
    }

    const audit = buildAuditEntry(
      actor,
      existing ? 'UPDATE_WAREHOUSE' : 'CREATE_WAREHOUSE',
      'warehouses',
      warehouseId,
      `${existing ? 'แก้ไข' : 'เพิ่ม'}คลังสินค้า ${payload.warehouseName} (${payload.warehouseCode})`,
      existing ? { warehouseCode: existing.warehouseCode, warehouseName: existing.warehouseName, status: existing.status } : undefined,
      { warehouseCode: payload.warehouseCode, warehouseName: payload.warehouseName, status: payload.status }
    );
    batch.set(doc(db, 'audit_logs', audit.auditId), audit);

    await batch.commit();
    return warehouseId;
  } catch (error) {
    handleFirestoreError(error, existing ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function saveWarehouseLocation(
  data: {
    locationId?: string;
    warehouseId: string;
    locationCode: string;
    locationName: string;
    zone?: string;
    shelf?: string;
    description?: string;
    status: 'active' | 'inactive';
  },
  actor: ActorInfo,
  existing?: WarehouseLocation
): Promise<string> {
  const locationId = data.locationId ? assertValidId(data.locationId) : generateSafeId('LOC');
  const warehouseId = assertValidId(data.warehouseId, 'รหัสคลังสินค้า');
  const path = `warehouse_locations/${locationId}`;
  try {
    const batch = writeBatch(db);
    const locRef = doc(db, 'warehouse_locations', locationId);

    const payload = stripUndefined({
      locationId,
      warehouseId,
      locationCode: sanitizeString(data.locationCode, 64),
      locationName: sanitizeString(data.locationName, 160),
      zone: sanitizeString(data.zone || '', 80),
      shelf: sanitizeString(data.shelf || '', 80),
      description: sanitizeString(data.description || '', FIELD_LIMITS.SHORT_DESC_MAX),
      status: data.status,
      updatedAt: serverTimestamp(),
      ...(existing ? {} : { createdAt: serverTimestamp() }),
    });

    if (existing) {
      batch.update(locRef, payload);
    } else {
      batch.set(locRef, payload);
    }

    const audit = buildAuditEntry(
      actor,
      existing ? 'UPDATE_LOCATION' : 'CREATE_LOCATION',
      'warehouse_locations',
      locationId,
      `${existing ? 'แก้ไข' : 'เพิ่ม'}ตำแหน่งจัดเก็บ ${payload.locationCode} - ${payload.locationName}`,
      existing ? { locationCode: existing.locationCode, status: existing.status } : undefined,
      { locationCode: payload.locationCode, status: payload.status }
    );
    batch.set(doc(db, 'audit_logs', audit.auditId), audit);

    await batch.commit();
    return locationId;
  } catch (error) {
    handleFirestoreError(error, existing ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

// ============================================================================
// Master Data CRUD: Products
// ============================================================================
export async function saveProduct(
  data: {
    productId?: string;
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
    status: 'active' | 'inactive';
  },
  actor: ActorInfo,
  existing?: Product
): Promise<string> {
  const productId = data.productId ? assertValidId(data.productId) : generateSafeId('PROD');
  const categoryId = assertValidId(data.categoryId, 'รหัสหมวดหมู่');
  const path = `products/${productId}`;

  try {
    const batch = writeBatch(db);
    const prodRef = doc(db, 'products', productId);

    const payload = stripUndefined({
      productId,
      productCode: sanitizeString(data.productCode, FIELD_LIMITS.PRODUCT_CODE_MAX),
      barcode: sanitizeString(data.barcode || data.productCode, FIELD_LIMITS.BARCODE_MAX),
      qrCode: sanitizeString(data.qrCode || data.productCode, FIELD_LIMITS.QRCODE_MAX),
      productName: sanitizeString(data.productName, FIELD_LIMITS.PRODUCT_NAME_MAX),
      description: sanitizeString(data.description || '', FIELD_LIMITS.DESCRIPTION_MAX),
      categoryId,
      productType: data.productType,
      unit: sanitizeString(data.unit, FIELD_LIMITS.UNIT_MAX),
      costPrice: Math.max(0, Number(data.costPrice) || 0),
      sellingPrice: data.sellingPrice !== undefined ? Math.max(0, Number(data.sellingPrice) || 0) : 0,
      minimumStock: Math.max(0, Number(data.minimumStock) || 0),
      imageUrl: sanitizeString(data.imageUrl || '', FIELD_LIMITS.URL_MAX),
      status: data.status,
      updatedAt: serverTimestamp(),
      ...(existing ? {} : { createdBy: actor.uid, createdAt: serverTimestamp() }),
    });

    if (existing) {
      batch.update(prodRef, payload);
    } else {
      batch.set(prodRef, payload);
    }

    const audit = buildAuditEntry(
      actor,
      existing ? 'UPDATE_PRODUCT' : 'CREATE_PRODUCT',
      'products',
      productId,
      `${existing ? 'แก้ไข' : 'เพิ่ม'}สินค้า ${payload.productName} (${payload.productCode})`,
      existing
        ? {
            productCode: existing.productCode,
            productName: existing.productName,
            costPrice: existing.costPrice,
            minimumStock: existing.minimumStock,
            status: existing.status,
          }
        : undefined,
      {
        productCode: payload.productCode,
        productName: payload.productName,
        costPrice: payload.costPrice,
        minimumStock: payload.minimumStock,
        status: payload.status,
      }
    );
    batch.set(doc(db, 'audit_logs', audit.auditId), audit);

    await batch.commit();
    return productId;
  } catch (error) {
    handleFirestoreError(error, existing ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

// ============================================================================
// Master Data CRUD: Suppliers
// ============================================================================
export async function saveSupplier(
  data: {
    supplierId?: string;
    supplierCode: string;
    supplierName: string;
    contactPerson?: string;
    phone?: string;
    email?: string;
    address?: string;
    taxId?: string;
    note?: string;
    status: 'active' | 'inactive';
  },
  actor: ActorInfo,
  existing?: Supplier
): Promise<string> {
  const supplierId = data.supplierId ? assertValidId(data.supplierId) : generateSafeId('SUP');
  const path = `suppliers/${supplierId}`;
  try {
    const batch = writeBatch(db);
    const supRef = doc(db, 'suppliers', supplierId);

    const payload = stripUndefined({
      supplierId,
      supplierCode: sanitizeString(data.supplierCode, 40),
      supplierName: sanitizeString(data.supplierName, FIELD_LIMITS.PRODUCT_NAME_MAX),
      contactPerson: sanitizeString(data.contactPerson || '', FIELD_LIMITS.DISPLAY_NAME_MAX),
      phone: sanitizeString(data.phone || '', FIELD_LIMITS.PHONE_MAX),
      email: sanitizeString(data.email || '', FIELD_LIMITS.EMAIL_MAX),
      address: sanitizeString(data.address || '', FIELD_LIMITS.ADDRESS_MAX),
      taxId: sanitizeString(data.taxId || '', 32),
      note: sanitizeString(data.note || '', FIELD_LIMITS.NOTE_MAX),
      status: data.status,
      updatedAt: serverTimestamp(),
      ...(existing ? {} : { createdAt: serverTimestamp() }),
    });

    if (existing) {
      batch.update(supRef, payload);
    } else {
      batch.set(supRef, payload);
    }

    const audit = buildAuditEntry(
      actor,
      existing ? 'UPDATE_SUPPLIER' : 'CREATE_SUPPLIER',
      'suppliers',
      supplierId,
      `${existing ? 'แก้ไข' : 'เพิ่ม'}ผู้จำหน่าย ${payload.supplierName}`,
      existing ? { supplierCode: existing.supplierCode, status: existing.status } : undefined,
      { supplierCode: payload.supplierCode, status: payload.status }
    );
    batch.set(doc(db, 'audit_logs', audit.auditId), audit);

    await batch.commit();
    return supplierId;
  } catch (error) {
    handleFirestoreError(error, existing ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

// ============================================================================
// Atomic Stock In (Receive)
// ============================================================================
export interface StockInLineInput {
  productId: string;
  locationId: string;
  locationName: string;
  quantity: number;
  unitCost: number;
  lotNumber?: string;
  manufacturedDate?: string;
  expiryDate?: string;
}

export async function executeStockIn(
  input: {
    idempotencyKey: string;
    docPrefix: string;
    warehouseId: string;
    warehouseName: string;
    supplierId?: string;
    note?: string;
    attachmentUrl?: string;
    items: StockInLineInput[];
  },
  actor: ActorInfo
): Promise<string> {
  const warehouseId = assertValidId(input.warehouseId, 'รหัสคลังสินค้า');
  if (!input.items.length) throw new Error('กรุณาเพิ่มรายการสินค้าอย่างน้อย 1 รายการ');

  const path = 'stock_transactions';
  try {
    const year = new Date().getFullYear();
    const counterId = `IN_${year}`;

    const docNumber = await runTransaction(db, async (transaction) => {
      // 1. ALL READS FIRST
      const counterRef = doc(db, 'counters', counterId);
      const counterSnap = await transaction.get(counterRef);

      const itemSnapshots = await Promise.all(
        input.items.map(async (item) => {
          const productId = assertValidId(item.productId, 'รหัสสินค้า');
          const locationId = assertValidId(item.locationId, 'รหัสตำแหน่งจัดเก็บ');
          const invId = buildInventoryDocId(productId, warehouseId, locationId);
          const prodSnap = await transaction.get(doc(db, 'products', productId));
          const invSnap = await transaction.get(doc(db, 'inventory', invId));
          return { item, productId, locationId, invId, prodSnap, invSnap };
        })
      );

      // 2. VALIDATIONS
      for (const snap of itemSnapshots) {
        if (!snap.prodSnap.exists()) {
          throw new Error(`ไม่พบข้อมูลสินค้า ${snap.productId}`);
        }
        const prod = snap.prodSnap.data() as Product;
        if (prod.status !== 'active') {
          throw new Error(`ไม่สามารถรับสินค้าที่ปิดใช้งานได้ (${prod.productName})`);
        }
        if (!Number.isFinite(snap.item.quantity) || snap.item.quantity <= 0) {
          throw new Error(`จำนวนรับเข้าของ ${prod.productName} ต้องมากกว่า 0`);
        }
      }

      // 3. COMPUTE DOC NUMBER
      const nextSeq = counterSnap.exists() ? Number(counterSnap.data().seq || 0) + 1 : 1;
      const generatedDocNo = `${sanitizeString(input.docPrefix || 'RCV', 16)}-${year}-${String(nextSeq).padStart(4, '0')}`;

      // 4. ALL WRITES
      if (counterSnap.exists()) {
        transaction.update(counterRef, { seq: nextSeq, updatedAt: serverTimestamp() });
      } else {
        transaction.set(counterRef, { seq: 1, updatedAt: serverTimestamp() });
      }

      for (let i = 0; i < itemSnapshots.length; i++) {
        const { item, productId, locationId, invId, prodSnap, invSnap } = itemSnapshots[i];
        const prod = prodSnap.data() as Product;
        const prevQty = invSnap.exists() ? Number(invSnap.data().quantity || 0) : 0;
        const reservedQty = invSnap.exists() ? Number(invSnap.data().reservedQuantity || 0) : 0;
        const newQty = prevQty + Number(item.quantity);
        const newAvailable = newQty - reservedQty;
        const minStock = invSnap.exists()
          ? Number(invSnap.data().minimumStock ?? prod.minimumStock)
          : Number(prod.minimumStock || 0);

        const txId = generateSafeId('TXIN');
        const txRef = doc(db, 'stock_transactions', txId);
        const invRef = doc(db, 'inventory', invId);

        const txPayload = stripUndefined({
          transactionId: txId,
          documentNumber: generatedDocNo,
          idempotencyKey: `${sanitizeString(input.idempotencyKey, 96)}_${i}`,
          transactionType: 'STOCK_IN' as const,
          productId,
          productCode: prod.productCode,
          productName: prod.productName,
          warehouseId,
          warehouseName: sanitizeString(input.warehouseName, 160),
          locationId,
          locationName: sanitizeString(item.locationName, 160),
          quantityIn: Number(item.quantity),
          quantityOut: 0,
          previousBalance: prevQty,
          newBalance: newQty,
          unit: prod.unit,
          unitCost: Math.max(0, Number(item.unitCost ?? prod.costPrice) || 0),
          lotNumber: sanitizeString(item.lotNumber || '', 80),
          manufacturedDate: sanitizeString(item.manufacturedDate || '', 32),
          expiryDate: sanitizeString(item.expiryDate || '', 32),
          supplierId: sanitizeString(input.supplierId || '', 128),
          performedBy: actor.uid,
          performedByName: sanitizeString(actor.displayName, FIELD_LIMITS.DISPLAY_NAME_MAX),
          note: sanitizeString(input.note || '', FIELD_LIMITS.NOTE_MAX),
          attachmentUrl: sanitizeString(input.attachmentUrl || '', FIELD_LIMITS.URL_MAX),
          createdAt: serverTimestamp(),
        });

        transaction.set(txRef, txPayload);

        const invPayload: Omit<InventoryRecord, 'inventoryId' | 'updatedAt'> & {
          updatedAt: ReturnType<typeof serverTimestamp>;
        } = {
          productId,
          warehouseId,
          locationId,
          quantity: newQty,
          reservedQuantity: reservedQty,
          availableQuantity: newAvailable,
          minimumStock: minStock,
          lastTransactionId: txId,
          updatedAt: serverTimestamp(),
        };

        if (invSnap.exists()) {
          transaction.update(invRef, invPayload);
        } else {
          transaction.set(invRef, invPayload);
        }
      }

      const audit = buildAuditEntry(
        actor,
        'STOCK_IN',
        'stock_transactions',
        generatedDocNo,
        `รับสินค้าเข้าคลัง ${input.warehouseName} เลขที่ ${generatedDocNo} (${itemSnapshots.length} รายการ)`,
        undefined,
        { documentNumber: generatedDocNo, warehouseId, itemCount: itemSnapshots.length }
      );
      transaction.set(doc(db, 'audit_logs', audit.auditId), audit);

      return generatedDocNo;
    });

    return docNumber;
  } catch (error) {
    if (error instanceof Error && !error.message.includes('permission')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ============================================================================
// Atomic Stock Out (Issue) with Low-Stock Alert Trigger
// ============================================================================
export interface StockOutLineInput {
  productId: string;
  locationId: string;
  locationName: string;
  quantity: number;
}

export async function executeStockOut(
  input: {
    idempotencyKey: string;
    docPrefix: string;
    warehouseId: string;
    warehouseName: string;
    department: string;
    purpose: string;
    note?: string;
    lowStockAlertEnabled?: boolean;
    items: StockOutLineInput[];
  },
  actor: ActorInfo
): Promise<string> {
  const warehouseId = assertValidId(input.warehouseId, 'รหัสคลังสินค้า');
  if (!input.items.length) throw new Error('กรุณาเพิ่มรายการเบิกสินค้าอย่างน้อย 1 รายการ');

  const path = 'stock_transactions';
  try {
    const year = new Date().getFullYear();
    const counterId = `OUT_${year}`;

    const result = await runTransaction(db, async (transaction) => {
      // 1. ALL READS FIRST
      const counterRef = doc(db, 'counters', counterId);
      const counterSnap = await transaction.get(counterRef);

      const itemSnapshots = await Promise.all(
        input.items.map(async (item) => {
          const productId = assertValidId(item.productId, 'รหัสสินค้า');
          const locationId = assertValidId(item.locationId, 'รหัสตำแหน่งจัดเก็บ');
          const invId = buildInventoryDocId(productId, warehouseId, locationId);
          const prodSnap = await transaction.get(doc(db, 'products', productId));
          const invSnap = await transaction.get(doc(db, 'inventory', invId));
          return { item, productId, locationId, invId, prodSnap, invSnap };
        })
      );

      // 2. VALIDATE STOCK & ACTIVE PRODUCT
      for (const snap of itemSnapshots) {
        if (!snap.prodSnap.exists()) {
          throw new Error(`ไม่พบข้อมูลสินค้า ${snap.productId}`);
        }
        const prod = snap.prodSnap.data() as Product;
        if (prod.status !== 'active') {
          throw new Error(`ไม่สามารถเบิกสินค้าที่ปิดใช้งานได้ (${prod.productName})`);
        }
        if (!Number.isFinite(snap.item.quantity) || snap.item.quantity <= 0) {
          throw new Error(`จำนวนเบิกของ ${prod.productName} ต้องมากกว่า 0`);
        }
        if (!snap.invSnap.exists()) {
          throw new Error(`ไม่มีสต็อกสินค้า ${prod.productName} ในตำแหน่งที่เลือก`);
        }
        const inv = snap.invSnap.data() as InventoryRecord;
        if (inv.availableQuantity < snap.item.quantity) {
          throw new Error(
            `ยอดคงเหลือพร้อมเบิกของ ${prod.productName} ไม่เพียงพอ (คงเหลือ ${inv.availableQuantity} ${prod.unit})`
          );
        }
      }

      const nextSeq = counterSnap.exists() ? Number(counterSnap.data().seq || 0) + 1 : 1;
      const generatedDocNo = `${sanitizeString(input.docPrefix || 'ISS', 16)}-${year}-${String(nextSeq).padStart(4, '0')}`;

      // 3. ALL WRITES
      if (counterSnap.exists()) {
        transaction.update(counterRef, { seq: nextSeq, updatedAt: serverTimestamp() });
      } else {
        transaction.set(counterRef, { seq: 1, updatedAt: serverTimestamp() });
      }

      const alertCandidates: Array<{
        productId: string;
        productName: string;
        newAvailable: number;
        minStock: number;
        unit: string;
      }> = [];

      for (let i = 0; i < itemSnapshots.length; i++) {
        const { item, productId, locationId, invId, prodSnap, invSnap } = itemSnapshots[i];
        const prod = prodSnap.data() as Product;
        const inv = invSnap.data() as InventoryRecord;
        const prevQty = Number(inv.quantity);
        const reservedQty = Number(inv.reservedQuantity || 0);
        const newQty = prevQty - Number(item.quantity);
        const newAvailable = newQty - reservedQty;
        const minStock = Number(inv.minimumStock ?? prod.minimumStock ?? 0);

        const txId = generateSafeId('TXOUT');
        const txRef = doc(db, 'stock_transactions', txId);
        const invRef = doc(db, 'inventory', invId);

        const txPayload = stripUndefined({
          transactionId: txId,
          documentNumber: generatedDocNo,
          idempotencyKey: `${sanitizeString(input.idempotencyKey, 96)}_${i}`,
          transactionType: 'STOCK_OUT' as const,
          productId,
          productCode: prod.productCode,
          productName: prod.productName,
          warehouseId,
          warehouseName: sanitizeString(input.warehouseName, 160),
          locationId,
          locationName: sanitizeString(item.locationName, 160),
          quantityIn: 0,
          quantityOut: Number(item.quantity),
          previousBalance: prevQty,
          newBalance: newQty,
          unit: prod.unit,
          unitCost: prod.costPrice,
          department: sanitizeString(input.department, 120),
          purpose: sanitizeString(input.purpose, 300),
          performedBy: actor.uid,
          performedByName: sanitizeString(actor.displayName, FIELD_LIMITS.DISPLAY_NAME_MAX),
          note: sanitizeString(input.note || '', FIELD_LIMITS.NOTE_MAX),
          createdAt: serverTimestamp(),
        });

        transaction.set(txRef, txPayload);
        transaction.update(invRef, {
          quantity: newQty,
          reservedQuantity: reservedQty,
          availableQuantity: newAvailable,
          minimumStock: minStock,
          lastTransactionId: txId,
          updatedAt: serverTimestamp(),
        });

        if (newAvailable <= minStock) {
          alertCandidates.push({
            productId,
            productName: prod.productName,
            newAvailable,
            minStock,
            unit: prod.unit,
          });
        }
      }

      const audit = buildAuditEntry(
        actor,
        'STOCK_OUT',
        'stock_transactions',
        generatedDocNo,
        `เบิกสินค้าออกจากคลัง ${input.warehouseName} เลขที่ ${generatedDocNo} แผนก ${input.department}`,
        undefined,
        { documentNumber: generatedDocNo, warehouseId, department: input.department }
      );
      transaction.set(doc(db, 'audit_logs', audit.auditId), audit);

      return { generatedDocNo, alertCandidates };
    });

    // Deterministic Non-Spam Low Stock Notification upsert
    if (input.lowStockAlertEnabled !== false && result.alertCandidates.length > 0) {
      for (const candidate of result.alertCandidates) {
        const notifId = `NOTIF_STOCK_${candidate.productId}_${warehouseId}`;
        const isOut = candidate.newAvailable <= 0;
        await setDoc(doc(db, 'notifications', notifId), {
          notificationId: notifId,
          type: isOut ? 'OUT_OF_STOCK' : 'LOW_STOCK',
          title: isOut
            ? `สินค้าหมดสต็อก: ${candidate.productName}`
            : `สินค้าใกล้หมด: ${candidate.productName}`,
          message: `${candidate.productName} ในคลัง ${input.warehouseName} คงเหลือ ${candidate.newAvailable} ${candidate.unit} (ขั้นต่ำ ${candidate.minStock} ${candidate.unit})`,
          severity: isOut ? 'critical' : 'warning',
          productId: candidate.productId,
          warehouseId,
          referenceId: result.generatedDocNo,
          readBy: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    return result.generatedDocNo;
  } catch (error) {
    if (error instanceof Error && !error.message.includes('permission')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ============================================================================
// Stock Adjustment (Admin / Authorized Staff)
// ============================================================================
export async function executeStockAdjustment(
  input: {
    idempotencyKey: string;
    productId: string;
    warehouseId: string;
    warehouseName: string;
    locationId: string;
    locationName: string;
    newQuantity: number;
    reason: string;
  },
  actor: ActorInfo
): Promise<string> {
  const productId = assertValidId(input.productId);
  const warehouseId = assertValidId(input.warehouseId);
  const locationId = assertValidId(input.locationId);
  const invId = buildInventoryDocId(productId, warehouseId, locationId);

  if (!Number.isFinite(input.newQuantity) || input.newQuantity < 0) {
    throw new Error('จำนวนสต็อกใหม่ต้องไม่ติดลบ');
  }
  if (!input.reason.trim()) {
    throw new Error('กรุณาระบุเหตุผลในการปรับยอดสต็อก');
  }

  try {
    const docNumber = await runTransaction(db, async (transaction) => {
      const prodSnap = await transaction.get(doc(db, 'products', productId));
      const invSnap = await transaction.get(doc(db, 'inventory', invId));
      if (!prodSnap.exists()) throw new Error('ไม่พบข้อมูลสินค้า');

      const prod = prodSnap.data() as Product;
      const prevQty = invSnap.exists() ? Number(invSnap.data().quantity || 0) : 0;
      const reservedQty = invSnap.exists() ? Number(invSnap.data().reservedQuantity || 0) : 0;
      const newQty = Number(input.newQuantity);
      if (newQty < reservedQty) {
        throw new Error(`ไม่สามารถปรับยอดต่ำกว่าจำนวนที่จองไว้ (${reservedQty}) ได้`);
      }

      const diff = newQty - prevQty;
      const txId = generateSafeId('TXADJ');
      const generatedDocNo = `ADJ-${new Date().getFullYear()}-${txId.slice(-5)}`;

      transaction.set(
        doc(db, 'stock_transactions', txId),
        stripUndefined({
          transactionId: txId,
          documentNumber: generatedDocNo,
          idempotencyKey: sanitizeString(input.idempotencyKey, 128),
          transactionType: 'STOCK_ADJUSTMENT',
          productId,
          productCode: prod.productCode,
          productName: prod.productName,
          warehouseId,
          warehouseName: sanitizeString(input.warehouseName, 160),
          locationId,
          locationName: sanitizeString(input.locationName, 160),
          quantityIn: diff > 0 ? diff : 0,
          quantityOut: diff < 0 ? Math.abs(diff) : 0,
          previousBalance: prevQty,
          newBalance: newQty,
          unit: prod.unit,
          unitCost: prod.costPrice,
          performedBy: actor.uid,
          performedByName: sanitizeString(actor.displayName, FIELD_LIMITS.DISPLAY_NAME_MAX),
          note: sanitizeString(input.reason, FIELD_LIMITS.NOTE_MAX),
          createdAt: serverTimestamp(),
        })
      );

      const invPayload = {
        productId,
        warehouseId,
        locationId,
        quantity: newQty,
        reservedQuantity: reservedQty,
        availableQuantity: newQty - reservedQty,
        minimumStock: invSnap.exists() ? Number(invSnap.data().minimumStock ?? prod.minimumStock) : prod.minimumStock,
        lastTransactionId: txId,
        updatedAt: serverTimestamp(),
      };

      if (invSnap.exists()) {
        transaction.update(doc(db, 'inventory', invId), invPayload);
      } else {
        transaction.set(doc(db, 'inventory', invId), invPayload);
      }

      const audit = buildAuditEntry(
        actor,
        'STOCK_ADJUSTMENT',
        'inventory',
        invId,
        `ปรับยอดสต็อก ${prod.productName} คลัง ${input.warehouseName} จาก ${prevQty} เป็น ${newQty} (${input.reason})`,
        { quantity: prevQty },
        { quantity: newQty, reason: input.reason }
      );
      transaction.set(doc(db, 'audit_logs', audit.auditId), audit);

      return generatedDocNo;
    });

    return docNumber;
  } catch (error) {
    if (error instanceof Error && !error.message.includes('permission')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `inventory/${invId}`);
  }
}

// ============================================================================
// Multi-Warehouse Stock Transfer Workflow
// ============================================================================
export async function createStockTransfer(
  input: {
    docPrefix: string;
    sourceWarehouseId: string;
    sourceWarehouseName: string;
    destinationWarehouseId: string;
    destinationWarehouseName: string;
    transferDate: string;
    items: TransferLineItem[];
    note?: string;
    requireApproval: boolean;
    asDraft?: boolean;
  },
  actor: ActorInfo
): Promise<string> {
  const sourceWarehouseId = assertValidId(input.sourceWarehouseId);
  const destinationWarehouseId = assertValidId(input.destinationWarehouseId);
  if (sourceWarehouseId === destinationWarehouseId) {
    throw new Error('คลังต้นทางและคลังปลายทางต้องไม่เป็นคลังเดียวกัน');
  }
  if (!input.items.length) {
    throw new Error('กรุณาเพิ่มรายการสินค้าที่จะโอนย้ายอย่างน้อย 1 รายการ');
  }

  const transferId = generateSafeId('TRF');
  const year = new Date().getFullYear();
  const counterId = `TRF_${year}`;

  try {
    const docNumber = await runTransaction(db, async (transaction) => {
      const counterRef = doc(db, 'counters', counterId);
      const counterSnap = await transaction.get(counterRef);

      // Verify available stock at source warehouse before submitting
      for (const item of input.items) {
        if (item.quantity <= 0) {
          throw new Error(`จำนวนโอนของ ${item.productName} ต้องมากกว่า 0`);
        }
        const invId = buildInventoryDocId(item.productId, sourceWarehouseId, item.sourceLocationId);
        const invSnap = await transaction.get(doc(db, 'inventory', invId));
        const avail = invSnap.exists() ? Number(invSnap.data().availableQuantity || 0) : 0;
        if (avail < item.quantity) {
          throw new Error(
            `สต็อกในคลังต้นทางไม่เพียงพอสำหรับ ${item.productName} (พร้อมโอน ${avail} ${item.unit})`
          );
        }
      }

      const nextSeq = counterSnap.exists() ? Number(counterSnap.data().seq || 0) + 1 : 1;
      const generatedDocNo = `${sanitizeString(input.docPrefix || 'TRF', 16)}-${year}-${String(nextSeq).padStart(4, '0')}`;

      if (counterSnap.exists()) {
        transaction.update(counterRef, { seq: nextSeq, updatedAt: serverTimestamp() });
      } else {
        transaction.set(counterRef, { seq: 1, updatedAt: serverTimestamp() });
      }

      const initialStatus = input.asDraft ? 'Draft' : input.requireApproval ? 'Pending' : 'Approved';

      transaction.set(
        doc(db, 'stock_transfers', transferId),
        stripUndefined({
          transferId,
          documentNumber: generatedDocNo,
          sourceWarehouseId,
          sourceWarehouseName: sanitizeString(input.sourceWarehouseName, 160),
          destinationWarehouseId,
          destinationWarehouseName: sanitizeString(input.destinationWarehouseName, 160),
          transferDate: sanitizeString(input.transferDate, 32),
          items: input.items,
          requestedBy: actor.uid,
          requestedByName: sanitizeString(actor.displayName, FIELD_LIMITS.DISPLAY_NAME_MAX),
          status: initialStatus,
          note: sanitizeString(input.note || '', FIELD_LIMITS.NOTE_MAX),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      const audit = buildAuditEntry(
        actor,
        'CREATE_TRANSFER',
        'stock_transfers',
        transferId,
        `สร้างใบโอนย้ายสินค้า ${generatedDocNo} จาก ${input.sourceWarehouseName} ไป ${input.destinationWarehouseName}`,
        undefined,
        { documentNumber: generatedDocNo, status: initialStatus }
      );
      transaction.set(doc(db, 'audit_logs', audit.auditId), audit);

      return generatedDocNo;
    });

    return docNumber;
  } catch (error) {
    if (error instanceof Error && !error.message.includes('permission')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, `stock_transfers/${transferId}`);
  }
}

export async function updateTransferStatusSimple(
  transfer: StockTransfer,
  nextStatus: 'Pending' | 'Approved' | 'Rejected' | 'Cancelled',
  actor: ActorInfo,
  note?: string
): Promise<void> {
  const path = `stock_transfers/${transfer.transferId}`;
  try {
    const batch = writeBatch(db);
    const refDoc = doc(db, 'stock_transfers', transfer.transferId);
    const updates: Record<string, unknown> = {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    };
    if (nextStatus === 'Approved' || nextStatus === 'Rejected') {
      updates.approvedBy = actor.uid;
    }
    if (note !== undefined) {
      updates.note = sanitizeString(note, FIELD_LIMITS.NOTE_MAX);
    }
    batch.update(refDoc, updates);

    const audit = buildAuditEntry(
      actor,
      `TRANSFER_${nextStatus.toUpperCase()}`,
      'stock_transfers',
      transfer.transferId,
      `อัปเดตสถานะใบโอน ${transfer.documentNumber} เป็น ${nextStatus}`,
      { status: transfer.status },
      { status: nextStatus }
    );
    batch.set(doc(db, 'audit_logs', audit.auditId), audit);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// Step 8: Deduct source warehouse inventory when confirming shipment (Approved -> In Transit)
export async function shipStockTransfer(
  transfer: StockTransfer,
  actor: ActorInfo
): Promise<void> {
  if (transfer.status !== 'Approved') {
    throw new Error('สามารถยืนยันส่งสินค้าได้เฉพาะใบโอนที่อนุมัติแล้วเท่านั้น');
  }
  const path = `stock_transfers/${transfer.transferId}`;
  try {
    await runTransaction(db, async (transaction) => {
      const trRef = doc(db, 'stock_transfers', transfer.transferId);
      const trSnap = await transaction.get(trRef);
      if (!trSnap.exists()) throw new Error('ไม่พบเอกสารโอนย้าย');
      const liveTr = trSnap.data() as StockTransfer;
      if (liveTr.status !== 'Approved') {
        throw new Error('สถานะเอกสารเปลี่ยนแปลงแล้ว กรุณารีเฟรชหน้าจอ');
      }

      const itemSnaps = await Promise.all(
        liveTr.items.map(async (item) => {
          const invId = buildInventoryDocId(
            item.productId,
            liveTr.sourceWarehouseId,
            item.sourceLocationId
          );
          const prodSnap = await transaction.get(doc(db, 'products', item.productId));
          const invSnap = await transaction.get(doc(db, 'inventory', invId));
          return { item, invId, prodSnap, invSnap };
        })
      );

      for (const s of itemSnaps) {
        if (!s.invSnap.exists()) {
          throw new Error(`ไม่พบสต็อกต้นทางของ ${s.item.productName}`);
        }
        const inv = s.invSnap.data() as InventoryRecord;
        if (inv.availableQuantity < s.item.quantity) {
          throw new Error(
            `สต็อกต้นทางของ ${s.item.productName} ไม่เพียงพอ (คงเหลือ ${inv.availableQuantity})`
          );
        }
      }

      for (let i = 0; i < itemSnaps.length; i++) {
        const { item, invId, prodSnap, invSnap } = itemSnaps[i];
        const prod = prodSnap.data() as Product | undefined;
        const inv = invSnap.data() as InventoryRecord;
        const prevQty = Number(inv.quantity);
        const reservedQty = Number(inv.reservedQuantity || 0);
        const newQty = prevQty - Number(item.quantity);

        const txId = generateSafeId('TXTOUT');
        transaction.set(
          doc(db, 'stock_transactions', txId),
          stripUndefined({
            transactionId: txId,
            documentNumber: liveTr.documentNumber,
            idempotencyKey: `TRF_OUT_${liveTr.transferId}_${i}`,
            transactionType: 'TRANSFER_OUT',
            productId: item.productId,
            productCode: item.productCode,
            productName: item.productName,
            warehouseId: liveTr.sourceWarehouseId,
            warehouseName: liveTr.sourceWarehouseName || '',
            locationId: item.sourceLocationId,
            locationName: item.sourceLocationName,
            quantityIn: 0,
            quantityOut: Number(item.quantity),
            previousBalance: prevQty,
            newBalance: newQty,
            unit: item.unit,
            unitCost: prod?.costPrice || 0,
            referenceDocId: liveTr.transferId,
            performedBy: actor.uid,
            performedByName: sanitizeString(actor.displayName, FIELD_LIMITS.DISPLAY_NAME_MAX),
            note: `ส่งออกโอนย้ายไปยัง ${liveTr.destinationWarehouseName || liveTr.destinationWarehouseId}`,
            createdAt: serverTimestamp(),
          })
        );

        transaction.update(doc(db, 'inventory', invId), {
          quantity: newQty,
          reservedQuantity: reservedQty,
          availableQuantity: newQty - reservedQty,
          minimumStock: inv.minimumStock,
          lastTransactionId: txId,
          updatedAt: serverTimestamp(),
        });
      }

      transaction.update(trRef, {
        status: 'In Transit',
        shippedBy: actor.uid,
        updatedAt: serverTimestamp(),
      });

      const audit = buildAuditEntry(
        actor,
        'TRANSFER_SHIPPED',
        'stock_transfers',
        liveTr.transferId,
        `ยืนยันส่งสินค้าโอนย้าย ${liveTr.documentNumber} ออกจากคลังต้นทาง`,
        { status: 'Approved' },
        { status: 'In Transit' }
      );
      transaction.set(doc(db, 'audit_logs', audit.auditId), audit);
    });
  } catch (error) {
    if (error instanceof Error && !error.message.includes('permission')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// Step 9: Increase destination warehouse inventory when confirming receipt (In Transit -> Completed)
export async function receiveStockTransfer(
  transfer: StockTransfer,
  actor: ActorInfo
): Promise<void> {
  if (transfer.status !== 'In Transit') {
    throw new Error('สามารถรับสินค้าเข้าคลังปลายทางได้เฉพาะใบโอนสถานะกำลังขนส่งเท่านั้น');
  }
  const path = `stock_transfers/${transfer.transferId}`;
  try {
    await runTransaction(db, async (transaction) => {
      const trRef = doc(db, 'stock_transfers', transfer.transferId);
      const trSnap = await transaction.get(trRef);
      if (!trSnap.exists()) throw new Error('ไม่พบเอกสารโอนย้าย');
      const liveTr = trSnap.data() as StockTransfer;
      if (liveTr.status !== 'In Transit') {
        throw new Error('สถานะเอกสารเปลี่ยนแปลงแล้ว (ป้องกันการรับโอนซ้ำ)');
      }

      const itemSnaps = await Promise.all(
        liveTr.items.map(async (item) => {
          const invId = buildInventoryDocId(
            item.productId,
            liveTr.destinationWarehouseId,
            item.destinationLocationId
          );
          const prodSnap = await transaction.get(doc(db, 'products', item.productId));
          const invSnap = await transaction.get(doc(db, 'inventory', invId));
          return { item, invId, prodSnap, invSnap };
        })
      );

      for (let i = 0; i < itemSnaps.length; i++) {
        const { item, invId, prodSnap, invSnap } = itemSnaps[i];
        const prod = prodSnap.data() as Product | undefined;
        const prevQty = invSnap.exists() ? Number(invSnap.data().quantity || 0) : 0;
        const reservedQty = invSnap.exists() ? Number(invSnap.data().reservedQuantity || 0) : 0;
        const newQty = prevQty + Number(item.quantity);
        const minStock = invSnap.exists()
          ? Number(invSnap.data().minimumStock ?? prod?.minimumStock ?? 0)
          : Number(prod?.minimumStock ?? 0);

        const txId = generateSafeId('TXTIN');
        transaction.set(
          doc(db, 'stock_transactions', txId),
          stripUndefined({
            transactionId: txId,
            documentNumber: liveTr.documentNumber,
            idempotencyKey: `TRF_IN_${liveTr.transferId}_${i}`,
            transactionType: 'TRANSFER_IN',
            productId: item.productId,
            productCode: item.productCode,
            productName: item.productName,
            warehouseId: liveTr.destinationWarehouseId,
            warehouseName: liveTr.destinationWarehouseName || '',
            locationId: item.destinationLocationId,
            locationName: item.destinationLocationName,
            quantityIn: Number(item.quantity),
            quantityOut: 0,
            previousBalance: prevQty,
            newBalance: newQty,
            unit: item.unit,
            unitCost: prod?.costPrice || 0,
            referenceDocId: liveTr.transferId,
            performedBy: actor.uid,
            performedByName: sanitizeString(actor.displayName, FIELD_LIMITS.DISPLAY_NAME_MAX),
            note: `รับโอนเข้าจาก ${liveTr.sourceWarehouseName || liveTr.sourceWarehouseId}`,
            createdAt: serverTimestamp(),
          })
        );

        const invPayload = {
          productId: item.productId,
          warehouseId: liveTr.destinationWarehouseId,
          locationId: item.destinationLocationId,
          quantity: newQty,
          reservedQuantity: reservedQty,
          availableQuantity: newQty - reservedQty,
          minimumStock: minStock,
          lastTransactionId: txId,
          updatedAt: serverTimestamp(),
        };
        if (invSnap.exists()) {
          transaction.update(doc(db, 'inventory', invId), invPayload);
        } else {
          transaction.set(doc(db, 'inventory', invId), invPayload);
        }
      }

      transaction.update(trRef, {
        status: 'Completed',
        receivedBy: actor.uid,
        receivedByName: sanitizeString(actor.displayName, FIELD_LIMITS.DISPLAY_NAME_MAX),
        updatedAt: serverTimestamp(),
      });

      const audit = buildAuditEntry(
        actor,
        'TRANSFER_COMPLETED',
        'stock_transfers',
        liveTr.transferId,
        `รับสินค้าโอนย้าย ${liveTr.documentNumber} เข้าคลังปลายทางครบถ้วน`,
        { status: 'In Transit' },
        { status: 'Completed' }
      );
      transaction.set(doc(db, 'audit_logs', audit.auditId), audit);
    });
  } catch (error) {
    if (error instanceof Error && !error.message.includes('permission')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ============================================================================
// Stock Count & Approval Reconciliation
// ============================================================================
export async function saveStockCount(
  input: {
    countId?: string;
    docPrefix: string;
    warehouseId: string;
    warehouseName: string;
    countDate: string;
    items: StockCountLineItem[];
    status: 'Draft' | 'Submitted';
    note?: string;
  },
  actor: ActorInfo,
  existing?: StockCount
): Promise<string> {
  const warehouseId = assertValidId(input.warehouseId);
  if (!input.items.length) throw new Error('กรุณาเลือกรายการตรวจนับอย่างน้อย 1 รายการ');

  const countId = existing ? existing.countId : generateSafeId('CNT');
  const year = new Date().getFullYear();
  const counterId = `CNT_${year}`;

  try {
    const docNumber = await runTransaction(db, async (transaction) => {
      let generatedDocNo = existing?.documentNumber || '';
      if (!existing) {
        const counterRef = doc(db, 'counters', counterId);
        const counterSnap = await transaction.get(counterRef);
        const nextSeq = counterSnap.exists() ? Number(counterSnap.data().seq || 0) + 1 : 1;
        generatedDocNo = `${sanitizeString(input.docPrefix || 'CNT', 16)}-${year}-${String(nextSeq).padStart(4, '0')}`;
        if (counterSnap.exists()) {
          transaction.update(counterRef, { seq: nextSeq, updatedAt: serverTimestamp() });
        } else {
          transaction.set(counterRef, { seq: 1, updatedAt: serverTimestamp() });
        }
      }

      const normalizedItems = input.items.map((item) => ({
        ...item,
        variance: Number(item.actualQuantity) - Number(item.systemQuantity),
      }));

      if (existing) {
        transaction.update(doc(db, 'stock_counts', countId), {
          items: normalizedItems,
          status: input.status,
          note: sanitizeString(input.note || '', FIELD_LIMITS.NOTE_MAX),
          updatedAt: serverTimestamp(),
        });
      } else {
        transaction.set(
          doc(db, 'stock_counts', countId),
          stripUndefined({
            countId,
            documentNumber: generatedDocNo,
            warehouseId,
            warehouseName: sanitizeString(input.warehouseName, 160),
            countDate: sanitizeString(input.countDate, 32),
            items: normalizedItems,
            status: input.status,
            createdBy: actor.uid,
            createdByName: sanitizeString(actor.displayName, FIELD_LIMITS.DISPLAY_NAME_MAX),
            note: sanitizeString(input.note || '', FIELD_LIMITS.NOTE_MAX),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      }

      const audit = buildAuditEntry(
        actor,
        input.status === 'Submitted' ? 'SUBMIT_STOCK_COUNT' : 'SAVE_STOCK_COUNT',
        'stock_counts',
        countId,
        `${input.status === 'Submitted' ? 'ส่งผลตรวจนับสต็อก' : 'บันทึกร่างตรวจนับสต็อก'} ${generatedDocNo}`,
        existing ? { status: existing.status } : undefined,
        { status: input.status }
      );
      transaction.set(doc(db, 'audit_logs', audit.auditId), audit);

      return generatedDocNo;
    });

    return docNumber;
  } catch (error) {
    if (error instanceof Error && !error.message.includes('permission')) {
      throw error;
    }
    handleFirestoreError(error, existing ? OperationType.UPDATE : OperationType.CREATE, `stock_counts/${countId}`);
  }
}

export async function approveOrRejectStockCount(
  stockCount: StockCount,
  decision: 'Approved' | 'Rejected',
  actor: ActorInfo
): Promise<void> {
  const path = `stock_counts/${stockCount.countId}`;
  try {
    await runTransaction(db, async (transaction) => {
      const cntRef = doc(db, 'stock_counts', stockCount.countId);
      const cntSnap = await transaction.get(cntRef);
      if (!cntSnap.exists()) throw new Error('ไม่พบเอกสารตรวจนับ');
      const live = cntSnap.data() as StockCount;
      if (live.status === 'Approved' || live.status === 'Rejected') {
        throw new Error('เอกสารตรวจนับนี้ได้รับการพิจารณาไปแล้ว');
      }

      if (decision === 'Approved') {
        const varianceItems = live.items.filter((i) => i.variance !== 0);
        const snaps = await Promise.all(
          varianceItems.map(async (item) => {
            const invId = buildInventoryDocId(item.productId, live.warehouseId, item.locationId);
            const prodSnap = await transaction.get(doc(db, 'products', item.productId));
            const invSnap = await transaction.get(doc(db, 'inventory', invId));
            return { item, invId, prodSnap, invSnap };
          })
        );

        for (let i = 0; i < snaps.length; i++) {
          const { item, invId, prodSnap, invSnap } = snaps[i];
          const prod = prodSnap.data() as Product | undefined;
          const prevQty = invSnap.exists() ? Number(invSnap.data().quantity || 0) : 0;
          const reservedQty = invSnap.exists() ? Number(invSnap.data().reservedQuantity || 0) : 0;
          const targetQty = Math.max(0, Number(item.actualQuantity));
          if (targetQty < reservedQty) {
            throw new Error(`ยอดจริงของ ${item.productName} ต่ำกว่ายอดจอง (${reservedQty})`);
          }
          const diff = targetQty - prevQty;
          const txId = generateSafeId('TXCNT');

          transaction.set(
            doc(db, 'stock_transactions', txId),
            stripUndefined({
              transactionId: txId,
              documentNumber: live.documentNumber,
              idempotencyKey: `CNT_${live.countId}_${i}`,
              transactionType: 'STOCK_COUNT',
              productId: item.productId,
              productCode: item.productCode,
              productName: item.productName,
              warehouseId: live.warehouseId,
              warehouseName: live.warehouseName || '',
              locationId: item.locationId,
              locationName: item.locationName,
              quantityIn: diff > 0 ? diff : 0,
              quantityOut: diff < 0 ? Math.abs(diff) : 0,
              previousBalance: prevQty,
              newBalance: targetQty,
              unit: item.unit,
              unitCost: prod?.costPrice || 0,
              referenceDocId: live.countId,
              performedBy: actor.uid,
              performedByName: sanitizeString(actor.displayName, FIELD_LIMITS.DISPLAY_NAME_MAX),
              note: `ปรับยอดจากการตรวจนับ ${live.documentNumber} (ผลต่าง ${diff > 0 ? '+' : ''}${diff})`,
              createdAt: serverTimestamp(),
            })
          );

          const invPayload = {
            productId: item.productId,
            warehouseId: live.warehouseId,
            locationId: item.locationId,
            quantity: targetQty,
            reservedQuantity: reservedQty,
            availableQuantity: targetQty - reservedQty,
            minimumStock: invSnap.exists()
              ? Number(invSnap.data().minimumStock ?? prod?.minimumStock ?? 0)
              : Number(prod?.minimumStock ?? 0),
            lastTransactionId: txId,
            updatedAt: serverTimestamp(),
          };
          if (invSnap.exists()) {
            transaction.update(doc(db, 'inventory', invId), invPayload);
          } else {
            transaction.set(doc(db, 'inventory', invId), invPayload);
          }
        }
      }

      transaction.update(cntRef, {
        status: decision,
        approvedBy: actor.uid,
        approvedByName: sanitizeString(actor.displayName, FIELD_LIMITS.DISPLAY_NAME_MAX),
        updatedAt: serverTimestamp(),
      });

      const audit = buildAuditEntry(
        actor,
        decision === 'Approved' ? 'APPROVE_STOCK_COUNT' : 'REJECT_STOCK_COUNT',
        'stock_counts',
        live.countId,
        `${decision === 'Approved' ? 'อนุมัติและปรับยอดสต็อก' : 'ปฏิเสธผลตรวจนับ'} ${live.documentNumber}`,
        { status: live.status },
        { status: decision }
      );
      transaction.set(doc(db, 'audit_logs', audit.auditId), audit);
    });
  } catch (error) {
    if (error instanceof Error && !error.message.includes('permission')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ============================================================================
// Notifications, Settings, Users & Invites
// ============================================================================
export async function markNotificationRead(notificationId: string, uid: string): Promise<void> {
  const path = `notifications/${notificationId}`;
  try {
    await updateDoc(doc(db, 'notifications', notificationId), {
      readBy: arrayUnion(uid),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveSystemSettings(
  settings: Omit<SystemSettings, 'updatedBy' | 'updatedAt'>,
  actor: ActorInfo
): Promise<void> {
  const path = 'settings/general';
  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'settings', 'general'),
      stripUndefined({
        factoryName: sanitizeString(settings.factoryName, 200),
        logoUrl: sanitizeString(settings.logoUrl || '', FIELD_LIMITS.URL_MAX),
        address: sanitizeString(settings.address || '', FIELD_LIMITS.ADDRESS_MAX),
        phone: sanitizeString(settings.phone || '', FIELD_LIMITS.PHONE_MAX),
        docPrefixIn: sanitizeString(settings.docPrefixIn, 16),
        docPrefixOut: sanitizeString(settings.docPrefixOut, 16),
        docPrefixTransfer: sanitizeString(settings.docPrefixTransfer, 16),
        docPrefixCount: sanitizeString(settings.docPrefixCount, 16),
        units: settings.units.slice(0, 50).map((u) => sanitizeString(u, 40)).filter(Boolean),
        currency: sanitizeString(settings.currency, 16),
        dateFormat: sanitizeString(settings.dateFormat, 32),
        lowStockAlertEnabled: Boolean(settings.lowStockAlertEnabled),
        requireTransferApproval: Boolean(settings.requireTransferApproval),
        requireCountApproval: Boolean(settings.requireCountApproval),
        reportFooterNote: sanitizeString(settings.reportFooterNote || '', 300),
        updatedBy: actor.uid,
        updatedAt: serverTimestamp(),
      })
    );

    const audit = buildAuditEntry(
      actor,
      'UPDATE_SETTINGS',
      'settings',
      'general',
      `อัปเดตการตั้งค่าระบบโรงงาน (${settings.factoryName})`,
      undefined,
      { factoryName: settings.factoryName, currency: settings.currency }
    );
    batch.set(doc(db, 'audit_logs', audit.auditId), audit);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveUserInvite(
  invite: Omit<UserInvite, 'inviteId' | 'createdBy' | 'createdAt' | 'updatedAt'> & { inviteId?: string },
  actor: ActorInfo
): Promise<string> {
  const inviteId = invite.inviteId ? assertValidId(invite.inviteId) : generateSafeId('INV');
  const path = `user_invites/${inviteId}`;
  try {
    const batch = writeBatch(db);
    const emailNormalized = sanitizeString(invite.email.toLowerCase(), FIELD_LIMITS.EMAIL_MAX);
    const payload = stripUndefined({
      email: emailNormalized,
      displayName: sanitizeString(invite.displayName, FIELD_LIMITS.DISPLAY_NAME_MAX),
      role: invite.role,
      department: sanitizeString(invite.department || '', 100),
      phone: sanitizeString(invite.phone || '', FIELD_LIMITS.PHONE_MAX),
      canAccessAllWarehouses: Boolean(invite.canAccessAllWarehouses),
      allowedWarehouseIds: invite.allowedWarehouseIds.slice(0, 50),
      permissions: invite.permissions,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (invite.inviteId) {
      const updatePayload = stripUndefined({
        email: emailNormalized,
        displayName: sanitizeString(invite.displayName, FIELD_LIMITS.DISPLAY_NAME_MAX),
        role: invite.role,
        department: sanitizeString(invite.department || '', 100),
        phone: sanitizeString(invite.phone || '', FIELD_LIMITS.PHONE_MAX),
        canAccessAllWarehouses: Boolean(invite.canAccessAllWarehouses),
        allowedWarehouseIds: invite.allowedWarehouseIds.slice(0, 50),
        permissions: invite.permissions,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'user_invites', inviteId), updatePayload);
    } else {
      batch.set(doc(db, 'user_invites', inviteId), payload);
    }

    const audit = buildAuditEntry(
      actor,
      invite.inviteId ? 'UPDATE_USER_INVITE' : 'CREATE_USER_INVITE',
      'user_invites',
      inviteId,
      `${invite.inviteId ? 'แก้ไข' : 'เชิญ'}ผู้ใช้งาน ${emailNormalized} (${invite.role})`,
      undefined,
      { email: emailNormalized, role: invite.role }
    );
    batch.set(doc(db, 'audit_logs', audit.auditId), audit);
    await batch.commit();
    return inviteId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteUserInvite(inviteId: string, actor: ActorInfo): Promise<void> {
  const path = `user_invites/${inviteId}`;
  try {
    await deleteDoc(doc(db, 'user_invites', inviteId));
    await setDoc(
      doc(db, 'audit_logs', generateSafeId('AUD')),
      buildAuditEntry(actor, 'DELETE_USER_INVITE', 'user_invites', inviteId, `ลบคำเชิญผู้ใช้งาน ${inviteId}`)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateUserAccess(
  targetUser: UserProfile,
  updates: Pick<
    UserProfile,
    'displayName' | 'role' | 'status' | 'department' | 'phone' | 'canAccessAllWarehouses' | 'allowedWarehouseIds' | 'permissions'
  >,
  actor: ActorInfo
): Promise<void> {
  const path = `users/${targetUser.uid}`;
  try {
    const batch = writeBatch(db);
    batch.update(
      doc(db, 'users', targetUser.uid),
      stripUndefined({
        displayName: sanitizeString(updates.displayName, FIELD_LIMITS.DISPLAY_NAME_MAX),
        role: updates.role,
        status: updates.status,
        department: sanitizeString(updates.department || '', 100),
        phone: sanitizeString(updates.phone || '', FIELD_LIMITS.PHONE_MAX),
        canAccessAllWarehouses: Boolean(updates.canAccessAllWarehouses),
        allowedWarehouseIds: updates.allowedWarehouseIds.slice(0, 50),
        permissions: updates.permissions,
        updatedAt: serverTimestamp(),
      })
    );

    const audit = buildAuditEntry(
      actor,
      'UPDATE_USER_ACCESS',
      'users',
      targetUser.uid,
      `แก้ไขสิทธิ์ผู้ใช้งาน ${targetUser.email} เป็น ${updates.role} (${updates.status})`,
      { role: targetUser.role, status: targetUser.status },
      { role: updates.role, status: updates.status, allowedWarehouseIds: updates.allowedWarehouseIds }
    );
    batch.set(doc(db, 'audit_logs', audit.auditId), audit);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ============================================================================
// Bounded Query Loaders for History, Audit Logs, Users, Reports
// ============================================================================
export async function fetchTransactions(params: {
  warehouseIds?: string[];
  canAccessAllWarehouses?: boolean;
  startDate?: Date;
  endDate?: Date;
  maxLimit?: number;
}): Promise<StockTransaction[]> {
  const path = 'stock_transactions';
  try {
    const lim = Math.min(params.maxLimit || 200, 500);
    if (params.canAccessAllWarehouses) {
      const constraints: Parameters<typeof query>[1][] = [];
      if (params.startDate) {
        constraints.push(where('createdAt', '>=', Timestamp.fromDate(params.startDate)));
      }
      if (params.endDate) {
        constraints.push(where('createdAt', '<=', Timestamp.fromDate(params.endDate)));
      }
      constraints.push(orderBy('createdAt', 'desc'), limit(lim));
      const snap = await getDocs(query(collection(db, path), ...constraints));
      return snap.docs.map((d) => d.data() as StockTransaction);
    }

    const whIds = params.warehouseIds || [];
    if (whIds.length === 0) return [];
    const chunks: string[][] = [];
    for (let i = 0; i < whIds.length; i += 10) {
      chunks.push(whIds.slice(i, i + 10));
    }
    const results: StockTransaction[] = [];
    for (const chunk of chunks) {
      const q = query(
        collection(db, path),
        where('warehouseId', 'in', chunk),
        orderBy('createdAt', 'desc'),
        limit(lim)
      );
      const snap = await getDocs(q);
      snap.docs.forEach((d) => results.push(d.data() as StockTransaction));
    }
    return results.sort((a, b) => {
      const ta = a.createdAt?.toMillis() || 0;
      const tb = b.createdAt?.toMillis() || 0;
      return tb - ta;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAuditLogs(maxLimit = 200): Promise<AuditLog[]> {
  const path = 'audit_logs';
  try {
    const snap = await getDocs(
      query(collection(db, path), orderBy('createdAt', 'desc'), limit(maxLimit))
    );
    return snap.docs.map((d) => d.data() as AuditLog);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllUsers(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const snap = await getDocs(query(collection(db, path), limit(200)));
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllUserInvites(): Promise<UserInvite[]> {
  const path = 'user_invites';
  try {
    const snap = await getDocs(query(collection(db, path), limit(200)));
    return snap.docs.map((d) => ({ ...d.data(), inviteId: d.id } as UserInvite));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
