# API_STANDARD

Canonical HTTP contract for Vertexidea **`/api/v0`**. Types live in `@vertexidea/shared` (`api/envelope`, `api/errors`, `api/auth`).

## Base

- Prefix: `/api/v0`
- Content-Type: `application/json` unless multipart upload
- Responses are envelopes: `ApiSuccess<T>` or `ApiError`

### Success

```json
{
  "ok": true,
  "data": {},
  "meta": { "requestId": "…", "traceId": "…" }
}
```

### Error

```json
{
  "ok": false,
  "error": { "code": "VERTEX_…", "message": "safe text", "details": {} },
  "meta": { "requestId": "…" }
}
```

Clients branch on `ok`; never invent Vertexidea error codes on the client.

## Headers

| Header | When |
|---|---|
| `Authorization: Bearer <token>` | Authenticated routes |
| `Content-Type: application/json` | JSON bodies |
| `Idempotency-Key: <uuid>` | Required mutating writes (create/debit/export/bind/etc.) |

Use `buildAuthHeaders` from `@vertexidea/shared` rather than hand-rolling.

## Error codes (shared)

| Code | Typical HTTP |
|---|---|
| `VERTEX_UNAUTHORIZED` | 401 |
| `VERTEX_FORBIDDEN` | 403 |
| `VERTEX_VALIDATION` | 400 |
| `VERTEX_NOT_FOUND` | 404 |
| `VERTEX_CONFLICT` | 409 |
| `VERTEX_QUOTA` | 402 |
| `VERTEX_RATE_LIMIT` | 429 |
| `VERTEX_IDEMPOTENCY` | 409 |
| `VERTEX_INTERNAL` | 500 |

HTTP status is authoritative on mock/api; mapping helpers exist in shared for consistency.

## Versioning

- Path version (`v0`) changes only on breaking envelope or auth changes.
- Additive fields are preferred; removals require VERSIONING + acceptance update.

## Client rules

1. Parse with shared type guards (`isApiSuccess` / `isApiError`).
2. Show `error.message` (or mapped i18n); log `meta.requestId` for support.
3. Do not treat HTTP 200 with `{ ok: false }` as success (should not happen; still guard).
4. Retries on safe GETs are OK; retries on writes **reuse** the same Idempotency-Key.

## Mock parity

In `v0.0.0`, `packages/mock` **is** the API. Handlers must obey this standard identically to the future `apps/api` so the SPA needs no fork. See `MOCK_CONTRACT.md`.
