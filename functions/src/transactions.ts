import * as admin from 'firebase-admin';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { writeServerAuditLog } from './audit';
import { upsertLowStockNotification } from './notifications';

const db = admin.firestore();

export const processStockMovement = onCall(async (request) => {
  if (!request.auth || !request.auth.token.email_verified) {
    throw new HttpsError('unauthenticated', 'กรุณาเข้าสู่ระบบและยืนยันอีเมลก่อนดำเนินการ');
  }

  const uid = request.auth.uid;
  const userSnap = await db.collection('users').doc(uid).get();
  if (!userSnap.exists || userSnap.data()?.status !== 'active') {
    throw new HttpsError('permission-denied', 'บัญชีผู้ใช้งานไม่ได้รับอนุญาต');
  }

  const user = userSnap.data()!;
  const {
    idempotencyKey,
    transactionType,
    productId,
    warehouseId,
    locationId,
    quantity,
    note,
  } = request.data as {
    idempotencyKey: string;
    transactionType: 'STOCK_IN' | 'STOCK_OUT';
    productId: string;
    warehouseId: string;
    locationId: string;
    quantity: number;
    note?: string;
  };

  if (!idempotencyKey || !productId || !warehouseId || !locationId || !(quantity > 0)) {
    throw new HttpsError('invalid-argument', 'ข้อมูลธุรกรรมไม่ครบถ้วนหรือจำนวนไม่ถูกต้อง');
  }

  const canAccess =
    user.role === 'ADMIN' ||
    user.canAccessAllWarehouses === true ||
    (Array.isArray(user.allowedWarehouseIds) && user.allowedWarehouseIds.includes(warehouseId));

  if (!canAccess) {
    throw new HttpsError('permission-denied', 'ไม่มีสิทธิ์ดำเนินการในคลังสินค้านี้');
  }

  // Idempotency check
  const existingTx = await db
    .collection('stock_transactions')
    .where('idempotencyKey', '==', idempotencyKey)
    .limit(1)
    .get();
  if (!existingTx.empty) {
    return { status: 'duplicate_ignored', documentNumber: existingTx.docs[0].data().documentNumber };
  }

  const invId = `${productId}__${warehouseId}__${locationId}`;
  const docNo = await db.runTransaction(async (t) => {
    const prodSnap = await t.get(db.collection('products').doc(productId));
    const whSnap = await t.get(db.collection('warehouses').doc(warehouseId));
    const invSnap = await t.get(db.collection('inventory').doc(invId));

    if (!prodSnap.exists || prodSnap.data()?.status !== 'active') {
      throw new HttpsError('failed-precondition', 'สินค้าไม่พร้อมใช้งาน');
    }
    if (!whSnap.exists || whSnap.data()?.status !== 'active') {
      throw new HttpsError('failed-precondition', 'คลังสินค้าไม่พร้อมใช้งาน');
    }

    const prod = prodSnap.data()!;
    const wh = whSnap.data()!;
    const prevQty = invSnap.exists ? Number(invSnap.data()?.quantity || 0) : 0;
    const reservedQty = invSnap.exists ? Number(invSnap.data()?.reservedQuantity || 0) : 0;
    const newQty = transactionType === 'STOCK_IN' ? prevQty + quantity : prevQty - quantity;

    if (newQty - reservedQty < 0) {
      throw new HttpsError('failed-precondition', 'ยอดคงเหลือพร้อมเบิกไม่เพียงพอ');
    }

    const txRef = db.collection('stock_transactions').doc();
    const generatedDocNo = `${transactionType === 'STOCK_IN' ? 'RCV' : 'ISS'}-${new Date().getFullYear()}-${txRef.id.slice(0, 6).toUpperCase()}`;

    t.set(txRef, {
      transactionId: txRef.id,
      documentNumber: generatedDocNo,
      idempotencyKey,
      transactionType,
      productId,
      productCode: prod.productCode,
      productName: prod.productName,
      warehouseId,
      warehouseName: wh.warehouseName,
      locationId,
      quantityIn: transactionType === 'STOCK_IN' ? quantity : 0,
      quantityOut: transactionType === 'STOCK_OUT' ? quantity : 0,
      previousBalance: prevQty,
      newBalance: newQty,
      unit: prod.unit,
      performedBy: uid,
      performedByName: user.displayName,
      note: note || '',
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    t.set(
      db.collection('inventory').doc(invId),
      {
        productId,
        warehouseId,
        locationId,
        quantity: newQty,
        reservedQuantity: reservedQty,
        availableQuantity: newQty - reservedQty,
        minimumStock: invSnap.exists ? invSnap.data()?.minimumStock : prod.minimumStock,
        lastTransactionId: txRef.id,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    if (transactionType === 'STOCK_OUT' && newQty - reservedQty <= Number(prod.minimumStock || 0)) {
      await upsertLowStockNotification({
        productId,
        productName: prod.productName,
        warehouseId,
        warehouseName: wh.warehouseName,
        availableQuantity: newQty - reservedQty,
        minimumStock: Number(prod.minimumStock || 0),
        unit: prod.unit,
        referenceId: generatedDocNo,
      });
    }

    return generatedDocNo;
  });

  await writeServerAuditLog({
    userId: uid,
    userName: user.displayName,
    action: transactionType,
    collectionName: 'stock_transactions',
    documentId: docNo,
    description: `${transactionType} ${productId} (${quantity}) at ${warehouseId}`,
  });

  return { status: 'ok', documentNumber: docNo };
});
