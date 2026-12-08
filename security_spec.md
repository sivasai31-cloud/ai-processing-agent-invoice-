# Veriflow AI — Firestore Security Specification

## 1. Data Invariants
1. A user profile at `/users/{userId}` can only be read, created, updated, or deleted by the authenticated owner whose `request.auth.uid == userId`, with `email_verified == true` required for writes.
2. No user can list `/users` to enumerate accounts or read another user's PII (`email`, `displayName`).
3. An invoice audit record at `/users/{userId}/invoices/{invoiceId}` cannot exist without its parent `/users/{userId}` document existing, and `ownerId` must strictly equal `request.auth.uid`.
4. All document IDs (`userId`, `invoiceId`) must match `^[a-zA-Z0-9_\-]+$` and stay within 128 characters.
5. `ownerId`, `id`, `workspace_mode`, `file_meta`, and `createdAt` are immutable after invoice creation; `createdAt` and `updatedAt` must equal `request.time`.
6. Unbounded arrays are prohibited; `line_items` is capped at 100 entries and validation check lists are capped at 50 entries.
7. List queries on `/users/{userId}/invoices` must verify both path ownership and `resource.data.ownerId == request.auth.uid`.

## 2. Adversarial Payloads ("Dirty Dozen")
1. **Unauthenticated read/write**: `auth = null` attempting `get`/`create` on `/users/u1/invoices/inv1` -> `PERMISSION_DENIED`.
2. **Cross-user read**: `auth.uid = "u2"` attempting `get` on `/users/u1/invoices/inv1` -> `PERMISSION_DENIED`.
3. **Cross-user list**: `auth.uid = "u2"` attempting `list` on `/users/u1/invoices` -> `PERMISSION_DENIED`.
4. **User enumeration**: `auth.uid = "u1"` attempting `list` on `/users` -> `PERMISSION_DENIED`.
5. **Owner spoofing on create**: `auth.uid = "u1"` writing `ownerId: "u2"` into `/users/u1/invoices/inv1` -> `PERMISSION_DENIED`.
6. **Shadow/Ghost field injection**: `auth.uid = "u1"` adding `isAdmin: true` or `bypassAudit: true` on `/users/u1` or `/users/u1/invoices/inv1` -> `PERMISSION_DENIED`.
7. **Unverified email write**: `auth.uid = "u1"` with `email_verified: false` creating `/users/u1` or `/users/u1/invoices/inv1` -> `PERMISSION_DENIED`.
8. **ID Poisoning**: Document ID containing `/`, spaces, or >128 chars -> `PERMISSION_DENIED`.
9. **Timestamp forgery**: Sending backdated client `createdAt` or `updatedAt != request.time` -> `PERMISSION_DENIED`.
10. **Immutable field mutation**: Updating `ownerId` or `createdAt` or `file_meta` on an existing invoice -> `PERMISSION_DENIED`.
11. **Array exhaustion / Denial of Wallet**: Sending `line_items` with 101+ items or non-map elements -> `PERMISSION_DENIED`.
12. **Orphaned invoice write**: Creating `/users/u1/invoices/inv1` when parent `/users/u1` does not exist -> `PERMISSION_DENIED`.
