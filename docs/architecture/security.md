# Security boundary

Policy summary: `.agents/standards/SECURITY.md` (short rule: `.cursor/rules/10-security.mdc`). **Types and header helpers** live in `@vertexidea/shared` (`api/auth`, `api/errors`, `api/envelope`) — owned by the shared package agent. This document records the **boundary** so docs and code stay aligned.

## Trust zones

```
┌─────────────────────────────────────────────┐
│  Untrusted: apps/web, packages/ui, browser  │
│  - session token (sensitive, not a secret   │
│    key material)                            │
│  - public config only                       │
└─────────────────┬───────────────────────────┘
                  │ HTTPS + Bearer
                  │ Idempotency-Key on writes
┌─────────────────▼───────────────────────────┐
│  Trusted: apps/api (+ worker)               │
│  - authn/authz                              │
│  - quota, jobs, assets, object-store signs  │
│  - provider & S3/MinIO credentials          │
│  - may use @vertexidea/shared/algo/server   │
│  packages/mock is not SPA authority         │
└─────────────────────────────────────────────┘
```

## Zero-trust frontend

- UI never grants capability by itself.
- Hiding controls ≠ authorization.
- All mutating and sensitive reads go through `/api/v0` and are checked by mock/api.

## Bearer

Contract helpers (shared):

- `AuthHeader.Authorization`
- `bearerAuthorization(token)`
- `parseBearerToken(header)`
- `buildAuthHeaders(token, { idempotencyKey?, contentType? })`

Rules:

- Scheme is **Bearer** only for SPA↔API.
- Do not put tokens in query strings or fragment for API calls.
- Do not log Authorization headers.

## No secrets in web

Client may hold:

- User access token issued by auth endpoints
- Public API base URL / public feature flags

Client must never hold:

- Vendor API keys, HMAC secrets, DB URLs with passwords, service accounts
- SMTP passwords, Aliyun SMS access keys, or verification codes (API stores SMTP secrets as ciphertext and SMS code hashes in Redis; web only sees `secretConfigured` for mail, and never a phone in full — only `phoneMasked`)

DTOs in shared must not define secret fields “for convenience.”

## XSS / CSP

- Escape by default; disallow raw HTML for user/model text unless a reviewed sanitizer path exists.
- Production CSP should restrict `script-src` and `connect-src` to known origins.
- Report-only CSP may land first; enforce before public launch.

## Idempotency

- Header: `Idempotency-Key` (`AuthHeader.IdempotencyKey`).
- Required for debiting/creating side-effecting operations (jobs, exports, bind phone, quota spend).
- Server/mock persists key → response; conflicts surface as `VERTEX_IDEMPOTENCY` / HTTP 409 per shared mapping.

## Thin client

| Allowed in web | Forbidden in web |
|---|---|
| `@vertexidea/shared` client API/domain/modules/`algo/client` | `@vertexidea/shared/algo/server` |
| Display of API results | Recomputing authoritative quota/search |
| Client-side UX validation | Final authz decisions |

## Acceptance mapping

Security FAILs map to acceptance IDs **A2–A5, A7** in `.agents/standards/ACCEPTANCE.md`. Any FAIL forces rework.
