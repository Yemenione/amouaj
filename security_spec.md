# Security Spec — Mawj Live (موج لايف)

## Data Invariants
1. User profiles (`/users/{userId}`) contain email PII and are strictly readable only by the profile owner (`request.auth.uid == userId`) or verified admin (`shihabhajbe@gmail.com`).
2. Wallet transactions (`/transactions/{txId}`) are readable and listable only when `resource.data.ownerId == request.auth.uid` or admin.
3. Payout requests (`/payoutRequests/{requestId}`) can only be created with `status == 'pending'`, and only verified admin can transition status to `'approved'` or `'rejected'`.
4. All document writes enforce strict ID format (`isValidId`), server timestamps (`request.time`), explicit key allowlists (`hasAll`/`hasOnly` on create, `affectedKeys().hasOnly(...)` on update), and string/array boundary caps.
5. Admin privilege checks always require `request.auth.token.email_verified == true`.
6. Once a `payoutRequest` reaches `'approved'` or `'rejected'`, non-admins cannot mutate it.

## Dirty Dozen Test Payloads
1. **Cross-user profile read**: Authenticated user A reads `/users/userB` -> DENIED.
2. **Email spoof admin escalation**: Unverified token with email `shihabhajbe@gmail.com` lists `/payoutRequests` -> DENIED.
3. **Self-assigned VIP/wealth on signup**: Create `/users/uid` with `coins: 999999` or `vipTier: 'emperor'` -> DENIED.
4. **Shadow field injection**: Update `/liveRooms/r1` including extra `isVerified: true` -> DENIED.
5. **Cross-user transaction creation**: Create `/transactions/tx1` with `ownerId: 'victim'` -> DENIED.
6. **Self-approved payout**: Create `/payoutRequests/p1` with `status: 'approved'` -> DENIED.
7. **Mutate finalized payout**: User updates `status` on approved payout -> DENIED.
8. **Oversized message payload**: Create room message with `text.size() == 5000` -> DENIED.
9. **ID poisoning**: Create document at `/liveRooms/../../evil$` -> DENIED.
10. **Forged client timestamp**: Create moment with arbitrary past `createdAt` -> DENIED.
11. **Voice seat overflow**: Update `/liveRooms/r1` with `seats.size() == 20` -> DENIED.
12. **Blanket transactions scrape**: Non-admin executes unfiltered list on `/transactions` -> DENIED.
