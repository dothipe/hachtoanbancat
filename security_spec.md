# Security Specification (`users/{uid}/customers/{customerId}/orders/{orderId}`)

## 1. Data Invariants
1. Only authenticated users (`request.auth != null`) may access documents under `/users/{uid}/...` where `request.auth.uid == uid`.
2. All writes require a verified Google account (`request.auth.token.email_verified == true`).
3. Every path variable (`uid`, `customerId`, `orderId`) must satisfy `isValidId()` (`^[a-zA-Z0-9_\-]+$`, length 1..128).
4. Customers have strict schema `{ name: string (1..120), createdAt: timestamp == request.time }`. `createdAt` is immutable on update; only `name` may be updated.
5. Orders cannot be orphaned: creating an order requires the parent customer document at `/users/{uid}/customers/{customerId}` to exist.
6. Orders have strict schema `{ code: string (<=120), buyer: string (<=120), by: string (<=120), state: string (2..900000), updatedAt: timestamp == request.time }`.
7. All other paths outside `/users/{uid}/customers/...` are denied by the catch-all rule.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated `get` on `/users/uid1/customers/c1`.
2. Cross-user `get` by `uid2` on `/users/uid1/customers/c1`.
3. Cross-user `list` by `uid2` on `/users/uid1/customers`.
4. Unverified email user (`email_verified: false`) attempting `create` on `/users/uid1/customers/c1`.
5. Shadow/ghost field injection (`{ name: "ABC", createdAt: serverTimestamp, isAdmin: true }`) on customer create.
6. Client-spoofed `createdAt` timestamp (not `request.time`) on customer create.
7. Mutating `createdAt` during customer update.
8. Empty or oversized `name` (`""` or 121+ chars) on customer create/update.
9. Invalid document ID (`customerId = "bad id/.."`) on customer or order write.
10. Orphaned order create when `/users/{uid}/customers/{customerId}` does not exist.
11. Oversized `state` (> 900000 chars) or non-string `state` (e.g., map/number) on order create/update.
12. Read/write attempt on arbitrary root collection `/customers/c1` or `/users/uid1`.
