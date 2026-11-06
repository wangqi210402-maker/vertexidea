# ARCHITECTURE

## Goal

Vertexidea is a **thin web client** over a versioned HTTP API (`/api/v0`). Business authority, quota, search aggregation, and secrets live on the server (or MSW mock authority in `v0.0.0`). The browser renders UI, holds a session token, and calls the API.

## Packages

| Package | Role | Trust |
|---|---|---|
| `apps/web` | SPA shell, routes, forms, MSW consumer | **Untrusted** |
| `apps/api` | Real HTTP API (stub until post-mock) | Trusted |
| `packages/mock` | MSW handlers — **API authority in v0.0.0** | Trusted (dev) |
| `packages/shared` | Envelopes, error codes, DTOs, module manifests, pure algo | Split: client vs server |
| `packages/ui` | Presentational design system | Untrusted (no secrets) |
| `packages/config` | Tooling configs | N/A |

## Thin-client rules (FAIL if violated)

1. `apps/web` **must not** import `@vertexidea/shared/algo/server`.
2. `apps/web` **must not** re-implement server-side business primitives (quota math, authoritative search ranking, job aggregation). Consume `/api/v0` results instead.
3. `apps/web` **must not** store or ship API provider keys, signing secrets, DB credentials, or long-lived service tokens.
4. Domain DTOs in `@vertexidea/shared` are **public shapes** — no secret fields.
5. Feature modules are declared in `packages/shared` manifests; web wires UI to API routes, not to hidden side channels.

## Request path (v0.0.0)

```
UI (apps/web)
  → fetch /api/v0/*
      → MSW (packages/mock)  [authority]
          → uses @vertexidea/shared (incl. algo/server as needed)
```

Later (target): MSW replaced by `apps/api` with the same contracts — see `docs/architecture/backend-target.md`.

## Auth model (boundary)

- Client sends `Authorization: Bearer <token>` (helpers in `@vertexidea/shared` `api/auth`).
- Mutating writes also send `Idempotency-Key` when required by API standard.
- Server/mock validates token and enforces authorization; UI never “trusts itself.”

Detail: `.agents/standards/SECURITY.md`, `docs/architecture/security.md`.

## Layering

```
UI components (packages/ui + apps/web views)
  → feature hooks / API client (apps/web)
      → HTTP /api/v0 (envelope types from @vertexidea/shared)
          → mock or api
              → domain + algo/server
```

## Module / Feature model

- Primary nav = **Module**; in-module capability = **Feature**.
- Routes: `/:moduleId` and `/:moduleId/:featureId`.
- Declare modules in `@vertexidea/shared` manifests; feature UI registers into the shell — do not hard-code giant `if/switch` page trees.
- Shared UX shells live in `packages/ui` / web shared-features; billing/job submit **only** via API.

## Non-goals (this phase)

- Real model providers, billing gateways, or production auth IdP.
- Shipping `apps/api` as production — stub only until contracts stabilize.
