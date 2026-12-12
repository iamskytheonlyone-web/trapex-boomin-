# Security Specification & Payload-First TDD — TRAPEX BOOMIN

## 1. Data Invariants
1. **Beat Catalog Integrity**: Only verified administrators can create, edit, or delete beats, or publish/unpublish listings. Storefront visitors may only read/list beats where `isPublished == true`. An exclusive beat can only be marked `isExclusiveSold == true` by an admin or synchronously when linked to a verified `paid` order belonging to `request.auth.uid`.
2. **License & Pricing Integrity**: Only verified administrators can create, modify, or delete licensing tiers (`licenses`) and promotional discounts (`discounts`). Visitors can look up a single `discounts/{code}` document by exact code ID without being able to list/scrape all active promo codes.
3. **PII Isolation & Zero Self-Assigned Roles**: Customer profiles (`users/{userId}`) contain PII (`email`, `phone`, `country`) and are strictly restricted to the owning `userId` (with `email_verified == true`) or verified administrators. Users cannot assign or escalate admin roles; admin status is derived strictly from verified admin email (`iamskytheonlyone@gmail.com`) or the admin-managed `/admins/{uid}` registry.
4. **Payment State Integrity**: Customer orders (`orders/{orderId}`) must always be created with `status == 'requested'`, `userId == request.auth.uid`, and `createdAt == request.time`. A client cannot create an order directly in `'paid'` or `'awaiting_payment'` status. Only an approved Cashier or Admin can approve a request to `'awaiting_payment'` and issue `paymentNumber`; only the order owner may move `'awaiting_payment'` -> `'payment_sent'` (entering an optional `paymentReference` or leaving it blank); and only an approved Cashier or Admin can mark `'paid'` with a valid `verificationToken` to unlock downloads. Once an order reaches `'paid'`, it is terminally locked against customer modification.
5. **Contact Message Privacy**: Any visitor may submit a `contactMessages/{messageId}` inquiry with `status == 'new'`, but reading, listing, updating, or deleting inquiries is strictly restricted to administrators.
6. **Buyer ↔ Cashier Order Chat Isolation**: Messages in `/orders/{orderId}/messages/{messageId}` may only be read or created by the verified buyer owning the parent order (`userId == request.auth.uid`), an approved Cashier, or an Admin. Sender role and `senderId == request.auth.uid` are validated on create, and messages are immutable (`allow update: if false`).

## 2. The "Dirty Dozen" Attack Payloads
1. **Self-Paid Order Creation**: Customer sends `create` on `/orders/ord_1` with `status: "paid"` or updates `status: "paid"` -> `PERMISSION_DENIED` (create requires `status == 'requested'`; marking `'paid'` requires `isCashier()`).
2. **Order Ownership Spoofing**: User A sends `create` on `/orders/ord_2` with `userId: "user_B"` -> `PERMISSION_DENIED` (`userId == request.auth.uid` enforced).
3. **Order Scraping (`list` bypass)**: User A runs `getDocs(collection(db, 'orders'))` without filtering to `userId == uid` -> `PERMISSION_DENIED` (`allow list` requires `resource.data.userId == request.auth.uid || isAdmin()`).
4. **Shadow Field Injection on Profile**: User sends `update` on `/users/uid` adding `isAdmin: true` -> `PERMISSION_DENIED` (`affectedKeys().hasOnly(...)` & `keys().hasOnly(...)` reject extra fields).
5. **Admin Registry Escalation**: Non-admin user attempts `setDoc` on `/admins/{uid}` -> `PERMISSION_DENIED`.
6. **Unverified Email Spoofing**: Attacker signs in with unverified token matching admin email (`email_verified: false`) -> `PERMISSION_DENIED` (`email_verified == true` required).
7. **PII Blanket Read**: Signed-in User A calls `getDoc(doc(db, 'users', 'user_B'))` -> `PERMISSION_DENIED` (`isOwner(userId) || isAdmin()`).
8. **ID Poisoning**: Attacker creates `/orders/<2000-char-id>` or `/orders/../../admin` -> `PERMISSION_DENIED` (`isValidId` enforces `<= 128` chars and `^[a-zA-Z0-9_\-]+$`).
9. **Price / License Tampering**: Non-admin attempts `updateDoc` on `/licenses/wav` to set `price: 0.01` -> `PERMISSION_DENIED` (`isAdmin()` required).
10. **Promo Code Scraping**: Customer runs `getDocs(collection(db, 'discounts'))` -> `PERMISSION_DENIED` (`allow list: if isAdmin()`).
11. **Terminal Order Mutation**: Customer attempts to alter `items` or `total` on an already `'paid'` order -> `PERMISSION_DENIED` (terminal state lock on `existing().status == 'paid'`).
12. **Contact Inquiry & Chat Eavesdropping**: Non-admin User B attempts to read `contactMessages` or `/orders/ord_A/messages` belonging to User A -> `PERMISSION_DENIED`.
