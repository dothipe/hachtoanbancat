# Security Specification (`config/app`, `stats/public`, `testimonials`, `users/{uid}`, `customers`, `orders`)

## 1. Data Invariants & RBAC
1. Admin is defined strictly by verified token email: `request.auth.token.email == 'aosomi@gmail.com' && request.auth.token.email_verified == true`.
2. `config/app`:
   - `get`: any authenticated user (`isSignedIn()`).
   - `create`/`update`: Admin only; `trialStartsAt` must be a valid timestamp.
   - If `config/app` does not exist yet, rules use default `2028-01-01T00:00:00+07:00`.
3. `stats/public`:
   - `get`: public (`true`).
   - `create`/`update`: Admin only; `users >= 0`, `orders >= 0`, `updatedAt == request.time`.
4. `testimonials/{testimonialId}`:
   - `get`/`list`: public (`true`).
   - `create`/`update`/`delete`: Admin only; strict schema `{ workshop (1..120), person (<=120), quote (1..600), createdAt, visible (bool) }`.
5. `users/{uid}`:
   - `get`: owner (`uid == request.auth.uid`) or Admin.
   - `list`: Admin only.
   - `create`: verified owner only, forced `plan == 'trial'`, `paidUntil == null`, `adminNote == ''`, `trialOrders == 0`, `ordersCreated >= 0`, `createdAt == request.time`, `lastLoginAt == request.time`.
   - `update`:
     - Admin may update `plan`, `paidUntil`, `adminNote`, `ordersCreated`, `trialOrders`, `lastLoginAt`, `displayName`, `email`.
     - Regular owner may NEVER modify `plan`, `paidUntil`, `adminNote`, or `createdAt`.
     - Login refresh may update `lastLoginAt`, `displayName`, `email`, and backfill missing `trialOrders = 0`.
     - Before `trialStartsAt` (`request.time < trialStartsAt`): order creation atomically increments `ordersCreated` by `+1` only (unlimited except `'locked'`).
     - At/after `trialStartsAt` (`request.time >= trialStartsAt`): order creation atomically increments BOTH `ordersCreated` `+1` and `trialOrders` `+1`, requiring `!locked` and `(plan == 'trial' && trialOrders < 30)` or `(plan == 'paid' && paidUntil > request.time)`.
6. Orders `create` couples strictly via `getAfter(/databases/$(database)/documents/users/$(uid))` to prevent bypassing `ordersCreated` or `trialOrders` increments.
7. Updating/deleting customers or orders is blocked if `plan == 'locked'` (unless Admin).
