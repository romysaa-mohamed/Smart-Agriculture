# Security Specification — Ghars (غرس) Firestore Rules

## 1. Data Invariants
1. **Identity Integrity**: Every user-owned document (`farms`, `plots`, `activities`, `expenses`, `diagnoses`, `consultations`, `harvests`) must store `ownerId == request.auth.uid` on creation, and `ownerId` is immutable after creation.
2. **Role Escalation Prevention**: A user creating their own `/users/{userId}` document may only assign `role == 'farmer'`, unless they are the verified bootstrapped admin (`romysaa.mohamed.qotb@gmail.com` with `email_verified == true`) or created by an existing admin. Normal users cannot update their own `role`.
3. **PII Isolation**: Farmer `email` and `phone` live exclusively in `/users/{userId}` and are readable only by the owner or an admin. Shared collections (`diagnoses`, `outbreakAlerts`) contain zero farmer names, emails, or phone numbers so Authority users see strictly anonymized regional data.
4. **Relational Existence**: Creating a `plot` requires the parent `farmId` to exist and belong to `request.auth.uid`. Creating `activities`, `expenses`, `diagnoses`, `consultations`, or `harvests` requires the referenced `plotId` to exist and belong to `request.auth.uid`.
5. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps on Firestore writes must use `request.time` (`timestamp`).
6. **Workflow State Integrity**:
   - `consultations`: Once `status == 'closed'`, non-admins cannot mutate fields unless the owner explicitly reopens with follow-up info (`status == 'open'`).
   - `outbreakAlerts`: Farmers can read only `status == 'approved'` alerts. Only engineers can move `draft` -> `engineer_confirmed` or `rejected`. Only authorities can move `engineer_confirmed` -> `approved` or `revision_requested`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Role Escalation**: User creates `/users/{uid}` with `role: "admin"` -> `PERMISSION_DENIED`.
2. **User Role Update Bypass**: Farmer updates `/users/{uid}` changing `role` to `"authority"` -> `PERMISSION_DENIED`.
3. **Cross-Tenant PII Read**: Farmer A attempts `get` on `/users/{farmerB}` -> `PERMISSION_DENIED`.
4. **Cross-Tenant Farm Write**: Farmer A creates `/farms/f1` with `ownerId: farmerB` -> `PERMISSION_DENIED`.
5. **Orphaned Plot Injection**: Farmer A creates `/plots/p1` referencing a non-existent `farmId` -> `PERMISSION_DENIED`.
6. **Shadow Ghost Field**: Farmer A updates `/plots/p1` adding `"isVerified": true` -> `PERMISSION_DENIED`.
7. **ID Poisoning**: User writes `/farms/${'a'.repeat(300)}` -> `PERMISSION_DENIED`.
8. **Unverified Email Bypass**: User with `email_verified: false` tries to create `/farms/f1` -> `PERMISSION_DENIED`.
9. **Spoofed Timestamp**: Client sends `createdAt: "2020-01-01T00:00:00Z"` instead of server `request.time` -> `PERMISSION_DENIED`.
10. **Farmer Approving Outbreak Alert**: Farmer updates `/outbreakAlerts/a1` setting `status: "approved"` -> `PERMISSION_DENIED`.
11. **Farmer Reading Unapproved Draft Alert**: Farmer reads `/outbreakAlerts/a1` when `status == "draft"` -> `PERMISSION_DENIED`.
12. **Blanket List Query Scraping**: Farmer runs `list` on `/farms` without `where('ownerId', '==', uid)` -> `PERMISSION_DENIED`.
