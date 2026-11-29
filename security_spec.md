# Security Specification & Hardened Rules Audit (Smart Transportir)

## 1. Data Invariants
1. Every operational collection (`vendors`, `ritase`, `ritasePhotos`, `notaAdjustments`, `settings`) is strictly scoped under `/users/{userId}/...`.
2. Users must be authenticated with a verified email (`request.auth != null && request.auth.token.email_verified == true`) and `request.auth.uid == userId`.
3. Every document stores an immutable `ownerId` matching `request.auth.uid`, validated on both creation and update.
4. Temporal integrity is enforced via `serverCreatedAt == request.time` on creation (and immutable on update) and `serverUpdatedAt == request.time` on both creation and update.
5. Every `ritasePhotos` creation enforces relational integrity via `exists(/databases/$(database)/documents/users/$(userId)/ritase/$(incoming().ritaseId))`.
6. Every string has strict `.size()` bounds and IDs match `^[a-zA-Z0-9_\-]+$`. Numeric fields disallow negative values.
7. Every `allow list` validates `resource.data.ownerId == request.auth.uid` directly without extra `get()`/`exists()` calls.

## 2. Dirty Dozen Payloads (Must All Be Rejected with PERMISSION_DENIED)
1. **Unauthenticated read/list** on `/users/uid1/ritase`
2. **Unverified email write** (`email_verified: false`) on `/users/uid1/vendors/vnd1`
3. **Cross-tenant read/write** (`uid2` attempting to read or write `/users/uid1/ritase/rit1`)
4. **Identity spoofing on create** (`uid1` writing `ownerId: 'uid2'` in `/users/uid1/vendors/vnd1`)
5. **OwnerId mutation on update** (`uid1` attempting to change `ownerId` on existing ritase)
6. **Shadow/ghost field injection** (`isAdmin: true` or `extraField: 'x'` in ritase create or update)
7. **Timestamp forgery** (`serverCreatedAt` or `serverUpdatedAt` set to client timestamp instead of `request.time`)
8. **Immutable serverCreatedAt mutation** on update
9. **ID poisoning** (creating `/users/uid1/ritase/invalid$id` or 200-char ID)
10. **Oversized string / Denial of Wallet** (`dataUrl` > 600,000 chars or `name` > 150 chars)
11. **Negative numeric corruption** (`beratBongkarKg: -500` or `uangJalan: -10000`)
12. **Orphaned SJ Photo** (creating `/users/uid1/ritasePhotos/p1` referencing nonexistent `ritaseId`)
