# SafeMap AI Security Specification (Firestore Rules TDD)

## 1. Data Invariants
- Public incident documents (`/incidents/{incidentId}`) NEVER contain reporter phone numbers or emails.
- Optional reporter contact PII is isolated in `/incidents/{incidentId}/private/contact`, readable only by verified admins.
- Incident coordinates must fall within Uzbekistan bounding box (`lat: 37.0..45.7`, `lng: 55.8..73.3`).
- Every new incident created by a citizen must start in `status: 'new'` with server timestamp `createdAt == request.time`.
- Only verified admins (`email_verified == true` bootstrapped email or `/admins/{uid}` document) may modify incident statuses, dispatch patrols, delete incidents, manage patrols, or publish alerts.
- Document IDs must match `^[a-zA-Z0-9_-]+$` and be `<= 128` characters.

## 2. The "Dirty Dozen" Attack Payloads
1. Shadow field on incident create (`isVerified: true`) -> DENIED by `keys().hasOnly(...)`.
2. PII leak inside `/incidents/{id}` (`reporterContact: '+998901234567'`) -> DENIED by `keys().hasOnly(...)`.
3. Non-admin reading `/incidents/{id}/private/contact` -> DENIED by `isAdmin()`.
4. Citizen spoofing `status: 'resolved'` on create -> DENIED by `incoming().status == 'new'`.
5. Coordinates outside Uzbekistan (`lat: 55.75, lng: 37.61`) -> DENIED by bounds check.
6. Client-spoofed `createdAt` timestamp -> DENIED by `createdAt == request.time`.
7. Malicious 1.5KB junk ID path -> DENIED by `isValidId()`.
8. Oversized description (`> 1200` chars) -> DENIED by `.size() <= 1200`.
9. Unverified admin email spoof (`email_verified: false`) -> DENIED by `request.auth.token.email_verified == true`.
10. Anonymous client creating a fake patrol unit -> DENIED by `isAdmin()`.
11. Anonymous client creating fake citizen alerts -> DENIED by `isAdmin()`.
12. Value poisoning on `update` (setting `estimatedEtaMinutes` to a string or negative number) -> DENIED by `isValidIncident(incoming())`.

## 3. Server-side hardening (Express)
- Privileged REST endpoints require `Authorization: Bearer $ADMIN_API_TOKEN`; without a configured token they fail closed (503).
- Reporter contact PII is stripped from `/api/state`, WebSocket `state:init` and every incident broadcast.
- Per-IP rate limits: 120 req/min general, 10 incident writes / 10 min, 12 uploads / 10 min, 8 staff-code attempts / 15 min, 3 AI analyses / min (+45 s response cache).
- Staff roles (officer, call center) require a server-verified `STAFF_ACCESS_CODE`.
- Security headers on every response; WebSocket frames capped at 4 KB.
