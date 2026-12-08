import * as admin from 'firebase-admin';

export const db = admin.firestore();

export async function writeServerAuditLog(params: {
  userId: string;
  userName: string;
  action: string;
  collectionName: string;
  documentId: string;
  description: string;
  oldData?: Record<string, unknown>;
  newData?: Record<string, unknown>;
}): Promise<void> {
  const ref = db.collection('audit_logs').doc();
  await ref.set({
    auditId: ref.id,
    userId: params.userId,
    userName: params.userName,
    action: params.action,
    collectionName: params.collectionName,
    documentId: params.documentId,
    oldData: params.oldData || {},
    newData: params.newData || {},
    description: params.description,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });
}
