import * as admin from 'firebase-admin';
import { onDocumentUpdated } from 'firebase-functions/v2/firestore';
import { writeServerAuditLog } from './audit';

export const onTransferStatusChange = onDocumentUpdated(
  'stock_transfers/{transferId}',
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after || before.status === after.status) return;

    await writeServerAuditLog({
      userId: after.approvedBy || after.receivedBy || after.requestedBy || 'system',
      userName: after.receivedByName || after.requestedByName || 'System',
      action: `TRANSFER_STATE_${after.status}`,
      collectionName: 'stock_transfers',
      documentId: event.params.transferId,
      oldData: { status: before.status },
      newData: { status: after.status },
      description: `สถานะใบโอนย้าย ${after.documentNumber} เปลี่ยนจาก ${before.status} เป็น ${after.status}`,
    });
  }
);

export const syncCustomClaimsOnUserWrite = onDocumentUpdated(
  'users/{userId}',
  async (event) => {
    const after = event.data?.after.data();
    if (!after) return;
    await admin.auth().setCustomUserClaims(event.params.userId, {
      role: after.role,
      status: after.status,
    });
  }
);
