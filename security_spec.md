# Security Specification (`users/{uid}`, `customers`, `orders`)

## 1. Data Invariants & RBAC
1. Admin is defined strictly by verified token email: `request.auth.token.email == 'aosomi@gmail.com' && request.auth.token.email_verified == true`.
2. Users collection `/users/{uid}`:
   - `get`: owner (`uid == request.auth.uid`) or Admin.
   - `list`: Admin only (regular users cannot enumerate other users).
   - `create`: verified owner only, forced `plan == 'trial'`, `paidUntil == null`, `adminNote == ''`, `ordersCreated >= 0`, `createdAt == request.time`, `lastLoginAt == request.time`.
   - `update`:
     - Admin may update `plan`, `paidUntil`, `adminNote`, `ordersCreated`, `lastLoginAt`, `displayName`, `email` (with `createdAt` immutable).
     - Regular owner may NEVER modify `plan`, `paidUntil`, `adminNote`, or `createdAt`; only allowed to update login metadata (`lastLoginAt`, `displayName`, `email`) OR increment `ordersCreated` by `+1` when not locked and within active quota.
   - `delete`: denied for everyone.
3. Customers & Orders (`/users/{uid}/customers/{customerId}/orders/{orderId}`):
   - Verified owner or Admin may read (`get`/`list`).
   - Creating an order by non-Admin requires `users/{uid}` to exist, not `'locked'`, within quota (`plan == 'trial' && ordersCreated < 30` or `plan == 'paid' && paidUntil > request.time`), parent customer to exist, AND atomic `+1` increment of `users/{uid}.ordersCreated` in the same batch/transaction (`getAfter`).
   - Updating/deleting customers or orders is blocked if `plan == 'locked'` (unless Admin); expired `'paid'` and exhausted `'trial'` retain full read/edit/export/delete access to existing orders.
4. All other paths outside `/users/{uid}/...` are denied by the catch-all rule.

## 2. Adversarial Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated `get`/`list` on `/users/uid1` or `/users/uid1/customers/c1`.
2. Non-admin `list` on `/users`, or `get` on `/users/uid2`.
3. Regular user attempting to update own `plan` to `'paid'`, extend `paidUntil`, edit `adminNote`, or reset `ordersCreated` downward.
4. Unverified admin email (`email_verified: false`) attempting admin actions.
5. Non-admin `'trial'` user creating an order when `ordersCreated >= 30`.
6. Non-admin creating an order without atomically incrementing `users/{uid}.ordersCreated` by `+1`.
7. Non-admin `'paid'` user with `paidUntil <= request.time` attempting to create a new order.
8. Non-admin `'locked'` user attempting to create/update/delete an order or customer.
9. Shadow/ghost field injection on `users/{uid}`, `customers/{id}`, or `orders/{id}`.
10. Orphaned order create when parent `/users/{uid}/customers/{customerId}` does not exist.
11. Oversized `state` (> 900000 chars) or invalid document ID.
12. Read/write attempt on arbitrary root collections.
