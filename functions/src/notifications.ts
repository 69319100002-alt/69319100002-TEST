import * as admin from 'firebase-admin';

export async function upsertLowStockNotification(params: {
  productId: string;
  productName: string;
  warehouseId: string;
  warehouseName: string;
  availableQuantity: number;
  minimumStock: number;
  unit: string;
  referenceId: string;
}): Promise<void> {
  const db = admin.firestore();
  const notifId = `NOTIF_STOCK_${params.productId}_${params.warehouseId}`;
  const isOut = params.availableQuantity <= 0;

  await db.collection('notifications').doc(notifId).set({
    notificationId: notifId,
    type: isOut ? 'OUT_OF_STOCK' : 'LOW_STOCK',
    title: isOut
      ? `สินค้าหมดสต็อก: ${params.productName}`
      : `สินค้าใกล้หมด: ${params.productName}`,
    message: `${params.productName} ในคลัง ${params.warehouseName} คงเหลือ ${params.availableQuantity} ${params.unit} (ขั้นต่ำ ${params.minimumStock} ${params.unit})`,
    severity: isOut ? 'critical' : 'warning',
    productId: params.productId,
    warehouseId: params.warehouseId,
    referenceId: params.referenceId,
    readBy: [],
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });
}
