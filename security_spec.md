# Security Specification — Factory Inventory & Warehouse Management System

## 1. Data Invariants

1. **Authentication & Verification Gate**: Unauthenticated users or users with `email_verified != true` cannot read or write any collection.
2. **RBAC Role Integrity**: A user cannot self-assign `ADMIN` role on registration unless their verified email matches the bootstrapped admin (`69319100002@intrachai.ac.th`) or an active `user_invites` record created by an Admin exists for their verified email. Staff users cannot modify their own `role`, `status`, `allowedWarehouseIds`, `canAccessAllWarehouses`, or `permissions`.
3. **PII Isolation**: User profile documents (`/users/{userId}`) contain PII (`email`, `phone`) and may only be read (`get`/`list`) by the document owner (`userId == request.auth.uid`) or an `ADMIN`.
4. **Non-Negative & Consistent Inventory**: Inventory records (`/inventory/{inventoryId}`) must always enforce `quantity >= 0`, `reservedQuantity >= 0`, `availableQuantity == quantity - reservedQuantity`, and `availableQuantity >= 0`.
5. **Atomic Ledger Coupling (No Direct Inventory Manipulation)**: Any create or update to `/inventory/{inventoryId}` must atomically co-create a matching `/stock_transactions/{lastTransactionId}` document in the same Firestore transaction (`existsAfter` / `getAfter` validation), or be performed by a verified `ADMIN` during initial setup/reconciliation.
6. **Immutable Ledgers**: `/stock_transactions` and `/audit_logs` are strictly append-only (`allow update, delete: if false;`). Neither Staff nor Admin can alter or delete historical transactions or audit logs from the client.
7. **Warehouse Scope Enforcement**: Staff users can only view/transact inventory, locations, transfers, and stock counts for warehouses in their `allowedWarehouseIds` (unless `canAccessAllWarehouses == true`).
8. **Transfer Integrity & Terminal Locking**: Transfers require `sourceWarehouseId != destinationWarehouseId`. Once a `stock_transfers` document reaches `Completed`, `Rejected`, or `Cancelled`, or a `stock_counts` document reaches `Approved` or `Rejected`, non-admin updates are blocked.
9. **Temporal & ID Integrity**: All `createdAt` and `updatedAt` timestamps must match `request.time`; all document IDs must match `^[a-zA-Z0-9_-]+$` and `<= 128` chars.

## 2. The "Dirty Dozen" Attack Payloads

1. **Privilege Escalation on Signup**: Staff creates `/users/{uid}` with `role: "ADMIN"` without invite or admin email -> `PERMISSION_DENIED`.
2. **Self-Role Mutation**: Staff updates `/users/{uid}` changing `role: "ADMIN"` or `allowedWarehouseIds` -> `PERMISSION_DENIED`.
3. **Unverified Email Spoofing**: Request with `email: "69319100002@intrachai.ac.th"` and `email_verified: false` -> `PERMISSION_DENIED`.
4. **PII Harvesting**: Staff attempts `list` or `get` on another user's `/users/{otherUid}` -> `PERMISSION_DENIED`.
5. **Shadow Field Injection**: Creating a `/products/{id}` document with an extra `isApprovedBySystem: true` ghost field -> `PERMISSION_DENIED`.
6. **Direct Inventory Tampering**: Staff updates `/inventory/{id}` directly without creating a matching `/stock_transactions/{lastTransactionId}` in the same transaction -> `PERMISSION_DENIED`.
7. **Negative Stock Attack**: Writing `/inventory/{id}` with `quantity: -5` or `availableQuantity: -1` -> `PERMISSION_DENIED`.
8. **Ledger Erasure / History Rewrite**: Admin or Staff attempts `update` or `delete` on `/stock_transactions/{txId}` or `/audit_logs/{auditId}` -> `PERMISSION_DENIED`.
9. **Unauthorized Warehouse Access**: Staff assigned only to `WH001` attempts to create a `stock_transactions` or `inventory` write for `WH002` -> `PERMISSION_DENIED`.
10. **Same-Warehouse Transfer**: Creating `/stock_transfers/{id}` where `sourceWarehouseId == destinationWarehouseId` -> `PERMISSION_DENIED`.
11. **Terminal State Mutation**: Staff updates a `Completed` transfer back to `Pending` -> `PERMISSION_DENIED`.
12. **Resource Poisoning / Timestamp Spoofing**: Creating a product with a 50KB `productCode` or backdated `createdAt` (`!= request.time`) -> `PERMISSION_DENIED`.
