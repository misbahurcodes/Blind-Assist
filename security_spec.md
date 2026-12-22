# BLIND ASSIST — Firestore Security Specification

## 1. Data Invariants
1. **Strict Ownership (PII Isolation)**: A user's `users/{userId}` document (which holds `email`) is readable, creatable, and updatable ONLY by the authenticated owner (`request.auth.uid == userId`) with a verified email (`request.auth.token.email_verified == true`).
2. **Master Gate on Subcollections**: A document under `users/{userId}/settings/{settingsId}` or `users/{userId}/activity/{activityId}` can only be created when the parent `users/{userId}` document exists and belongs to `request.auth.uid`.
3. **Immutable Identity & Timestamps**: `uid` / `user_id` and `created_at` cannot change after creation. `created_at` and `updated_at` must equal `request.time`.
4. **No Camera Media**: Only lightweight strings, booleans, numbers, and timestamps are permitted. Zero unbounded arrays or image/video blobs.
5. **Strict Key Allowlists**: Shadow/ghost fields (such as `isAdmin`, `role`, `isVerified`) are rejected on every create and update.

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. **Cross-User Profile Read**: User A attempts `get` on `/users/{userB}` → DENIED.
2. **Cross-User Profile Write**: User A writes `/users/{userB}` with `{ uid: userB, ... }` → DENIED.
3. **Shadow Role Escalation**: User A creates `/users/{userA}` with extra field `{ role: "admin" }` → DENIED (`hasOnly`).
4. **Unverified Email Write**: Auth user with `email_verified: false` attempts write → DENIED.
5. **Spoofed UID in Payload**: User A creates `/users/{userA}` with `{ uid: userB }` → DENIED (`data.uid == request.auth.uid`).
6. **Client Timestamp Forgery**: User A creates activity with `created_at` in the past → DENIED (`== request.time`).
7. **ID Poisoning**: Creating `/users/{userA}/activity/{1500_char_string}` → DENIED (`isValidId`).
8. **Speech Speed Out-of-Bounds**: Updating settings with `speech_speed: 99` → DENIED (`>= 0.5 && <= 2.0`).
9. **Invalid Theme Enum**: Updating settings with `theme_preference: "neon-hack"` → DENIED (enum allowlist).
10. **Immutable Owner Change**: Updating activity/settings to change `user_id` → DENIED (`affectedKeys().hasOnly` + equality).
11. **Oversized Description (DoW)**: Creating activity with 10,000-char `description` → DENIED (`.size() <= 280`).
12. **Blanket Activity List**: User A lists `/users/{userB}/activity` or omits/exceeds `limit <= 50` → DENIED (`isOwner(userId) && existing().user_id == request.auth.uid && request.query.limit <= 50`).

## 3. Server API Safeguards (`/api/vision/detect`)
- Requires a valid Firebase ID token via `Authorization: Bearer <token>`, verified server-side with `firebase-admin/auth`.
- Enforces same-origin validation when an `Origin` header is present (no wildcard CORS).
- Applies dual sliding-window rate limits (15 req / 10s per IP, 8 req / 10s per authenticated user) with `Retry-After` headers.
- Caps JSON body at `1.5mb` and decoded binary image size at `900 KB`, rejects unexpected keys, and verifies JPEG/PNG/WebP magic bytes match the declared MIME type.
- Returns generic status-mapped error messages and never exposes internal keys, environment variable names, or stack traces.

