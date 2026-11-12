# SECURITY

**Binding security standard for Vertexidea.** Types and header helpers live in `@vertexidea/shared` (sibling-owned code). Always-on enforcement: `.cursor/rules/10-security.mdc`. This doc owns the **full threat model**; implementation must match. Deep dive: `docs/architecture/security.md`.

## Zero-trust frontend

Treat `apps/web` as a hostile environment:

- Every privileged read/write is authorized **server-side** (or by MSW mock authority in v0.0.0).
- UI visibility (hiding a button) is **not** an access control.
- Tokens prove identity to the API; they do not grant local privilege to invent data or skip checks.
- Never trust `localStorage`, query params, or client-only flags for authorization decisions.

## Bearer authentication

- Authenticated requests use `Authorization: Bearer <token>` exactly.
- Use `@vertexidea/shared` helpers (`bearerAuthorization`, `parseBearerToken`, `buildAuthHeaders`) — do not invent alternate schemes in the SPA.
- On `401` / `VERTEX_UNAUTHORIZED`, clear local session. **Product shell:** open **LoginGate** (dismissible dialog → `/login` with `from`, or stay and continue preview) — do **not** hard-kick the guest out of the shell. **Admin** and dedicated auth pages may still hard-navigate to `/login`. Do not retry forever with a dead token. UI visibility is never authorization (A2 / A12).
- **Public read whitelist (guest):** anonymous GET allowed only for system catalog (`/catalog/models`, `/catalog/products`, `/catalog/product-sets`, system-origin templates). Tenant resources (`/products`, `/image-sets`, `/library`, `/assets`, `/jobs`, `/me`, …) and all writes stay Bearer-gated.
- **GuestBrowseLock:** product shell lets guests switch sidebar and scroll content only; content-area click/input/upload opens LoginGate (UI gate ≠ authz).
- Prefer httpOnly cookie strategies only when the API explicitly adopts them; until then, Bearer is the contract. Never log raw tokens.

## No secrets in web

**Forbidden in `apps/web`, `packages/ui`, client bundles, public env, or committed frontend config:**

- Provider API keys (OpenAI, image/video vendors, etc.)
- HMAC / JWT signing secrets
- Database / Redis / object-store credentials
- Service-account tokens
- Webhook signing secrets
- SMTP passwords and email verification codes (ciphertext and Redis hashes stay on the API; web DTOs expose `secretConfigured` only)

**Allowed in web:** public API base URL, feature flags that are not authz, non-secret build IDs, the user’s own session token issued by the auth API (still treat as sensitive — no analytics/log dumps).

Server-only material belongs in `apps/api` / mock env (never prefixed `VITE_` / `NEXT_PUBLIC_` equivalents if those ship to the client).

## XSS / CSP

- Default to text rendering; sanitize or tightly allowlist any HTML.
- Do not use `dangerouslySetInnerHTML` / `innerHTML` with untrusted content.
- Prefer framework-escaped JSX.
- Ship a Content-Security-Policy appropriate to the host:
  - default-src `'self'`
  - script-src without `'unsafe-eval'` in production
  - connect-src: API origin(s) plus HTTPS object-storage/CDN hosts (signed GET for catalog zip / media must not transit `apps/api`)
  - img/media-src as needed for asset CDNs only
- Never inject user-controlled URLs into `javascript:` links or event-handler attributes.

## Idempotency

- State-changing requests that can be retried (create job, debit quota, export, bind phone, etc.) **must** send `Idempotency-Key` per `.agents/standards/API_STANDARD.md`.
- Keys are client-generated UUIDs (or equivalent); reuse the same key on retry of the **same** logical operation.
- Server/mock must treat duplicate keys as replay-safe (`VERTEX_IDEMPOTENCY` / conflict semantics as defined in shared error codes) — never double-charge or double-create.

## Thin-client security rules

1. No `@vertexidea/shared/algo/server` in web.
2. No client-side “admin mode” that bypasses API checks.
3. Upload paths: validate type/size on client for UX, **re-validate** on server/mock.
4. Error `message` fields may be shown; never echo stack traces or internal paths to end users in production builds.
5. CORS and credential policy are server concerns; web must not disable security headers for convenience.

## Threat notes (minimum)

| Threat | Control |
|---|---|
| Token theft (XSS) | CSP + no HTML injection + short-lived tokens |
| CSRF | Bearer-in-header (not cookie-only) reduces CSRF; if cookies added later, require SameSite + CSRF token |
| Replay of writes | Idempotency-Key + server store |
| Privilege escalation via UI | Server authz on every route |
| Secret exfil via bundle | Lint/review for forbidden env keys; code owners on shared |

## FAIL conditions

Any PR that ships secrets to the client, skips Bearer on authenticated routes, omits required Idempotency-Key on covered writes, or moves authz into the SPA alone is an **ACCEPTANCE FAIL**.
