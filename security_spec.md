# SiamSound Studio v2.0 — Firestore Security Specification

## 1. Data Invariants
1. **Verified Authentication Gate**: All read/write operations require a verified Google account (`request.auth != null && request.auth.token.email_verified == true`).
2. **Member Data Isolation**: Transcript sessions (`/sessions/{sessionId}`), TTS clips (`/tts_clips/{clipId}`), member profiles (`/members/{uid}`), daily member usage (`/daily_usage/{usageId}`), and usage logs (`/usage_logs/{logId}`) are strictly scoped to `ownerId == request.auth.uid` or `uid == request.auth.uid`, unless accessed by an authenticated Admin.
3. **No Self-Assigned Admin or Quota Bypass**: When registering a `/members/{uid}` document, users MUST set `role == "member"`, `status == "active"`, and `0` for custom quota overrides (`dailyTokenLimit`, `dailyRequestLimit`, `dailyAudioMinutesLimit`). Users cannot modify `role`, `status`, or quota caps on update.
4. **Admin Bootstrapping & Authority**: Bootstrapped admin (`vintagebokeh@gmail.com` with `email_verified == true`) and UIDs present in `/admins/{uid}` manage `/system_config/{configId}` and member quota/status overrides.
5. **PII Isolation**: `/system_config` and `/system_stats` contain zero emails or display names, allowing verified members to check remaining daily pool thresholds without leaking other members' PII.
6. **Immutable Logs & Server Timestamps**: `/usage_logs` records cannot be edited by members. All `createdAt` and `updatedAt` timestamps must match `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Session Create**: `{ "id": "s1", "ownerId": "u1", "title": "Leak" }` with `auth = null`.
2. **Unverified Email Spoof Admin**: `auth.token = { email: "vintagebokeh@gmail.com", email_verified: false }` trying to write `/system_config/quota`.
3. **Self-Assigned Admin Registration**: Member `u2` creates `/members/u2` with `{ "uid": "u2", "role": "admin", "status": "active", ... }`.
4. **Privilege Escalation Update**: Member `u2` updates `/members/u2` changing `role` to `"admin"` or `status` from `"suspended"` to `"active"`.
5. **Shadow Ghost Field Injection**: Member `u2` creates `/sessions/s1` with extra ghost key `"isVerifiedByAdmin": true` not in `hasOnly(...)`.
6. **Owner Spoofing**: Member `u2` creates `/sessions/s2` setting `"ownerId": "u1"` while signed in as `u2`.
7. **Cross-Tenant Session Read / Scrape (`list`)**: Member `u2` calls `getDocs(collection(db, "sessions"))` without `where("ownerId", "==", "u2")`.
8. **Cross-Tenant PII Read**: Member `u2` calls `getDoc(doc(db, "members", "u1"))` or `getDoc(doc(db, "daily_usage", "2026-11-16_u1"))`.
9. **Client Timestamp Forgery**: Member `u2` sets `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
10. **ID Poisoning Attack**: Writing `/sessions/` with a 500-char or slash/dot-injected document ID (`"../admin"` or `"a".repeat(300)`).
11. **Member Overriding System Tier Budget**: Non-admin `u2` attempts `setDoc(doc(db, "system_config", "quota"), { dailySystemTokenLimit: 999999999 })`.
12. **Usage Log Tampering**: Member `u2` attempts `updateDoc` or `deleteDoc` on `/usage_logs/log1` to erase token consumption history.
