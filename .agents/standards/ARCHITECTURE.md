# ARCHITECTURE

## Goal

Vertexidea is a **thin web client** over a versioned HTTP API (`/api/v0`). Business authority, quota, search aggregation, and secrets live on **`apps/api`** (post FE–BE cutover). The browser renders UI, holds a session token, and calls the API. Phase truth: latest ACCEPTED `docs/acceptance/*` + `docs/architecture/backend-target.md` — keep `.cursor/rules` in sync (`05-rule-sync`).

## Packages

| Package | Role | Trust |
|---|---|---|
| `apps/web` | SPA shell, routes, forms — Vite `/api` → `apps/api` | **Untrusted** |
| `apps/api` | Trusted HTTP API + worker — **API authority** | Trusted |
| `packages/shared` | Envelopes, error codes, DTOs, module manifests, pure algo | Split: client vs server |
| `packages/ui` | Presentational design system | Untrusted (no secrets) |
| `packages/config` | Tooling configs | N/A |

## Thin-client rules (FAIL if violated)

1. `apps/web` **must not** import `@vertexidea/shared/algo/server`.
2. `apps/web` **must not** re-implement server-side business primitives (quota math, authoritative search ranking, job aggregation). Consume `/api/v0` results instead.
3. `apps/web` **must not** store or ship API provider keys, signing secrets, DB credentials, or long-lived service tokens.
4. Domain DTOs in `@vertexidea/shared` are **public shapes** — no secret fields.
5. Feature modules are declared in `packages/shared` manifests; web wires UI to API routes, not to hidden side channels.
6. **Read-path self-healing** — after a transient read failure, recover by **re-requesting** `/api/v0` (backoff, keep last-good, visibility/online). Do **not** invent success locally, and do **not** treat user click「刷新」/「重试」/F5 as a legitimate recovery strategy (ACCEPTANCE **A11** / `UI_QUALITY`).
7. **Guest preview + LoginGate** — product default entry is `/imagegen`; guests may switch **sidebar** routes and **scroll** public content. Any content-area click/input/upload is locked via **GuestBrowseLock** → **LoginGate**. Admin stays hard-auth. Hiding UI ≠ authz (ACCEPTANCE **A12**).

## Request path (current)

```
UI (apps/web)
  → fetch /api/v0/*
      → Vite proxy /api → apps/api :3001  [authority]
          → modules → infra (Postgres, Redis, …)
```

Detail: `docs/architecture/backend-target.md`. Pre-cutover MSW path is historical (`docs/acceptance/v0.0.0-foundation.md`).

## Auth model (boundary)

- Client sends `Authorization: Bearer <token>` (helpers in `@vertexidea/shared` `api/auth`).
- Mutating writes also send `Idempotency-Key` when required by API standard.
- `apps/api` validates token and enforces authorization; UI never “trusts itself.”

Detail: `.agents/standards/SECURITY.md`, `docs/architecture/security.md`.

## Layering

```
UI components (packages/ui + apps/web views)
  → feature hooks / API client (apps/web)
      → HTTP /api/v0 (envelope types from @vertexidea/shared)
          → apps/api
              → domain + algo/server + infra
```

## Module / Feature model

- Primary nav = **Module**; in-module capability = **Feature**.
- Routes: `/:moduleId` and `/:moduleId/:featureId`.
- Declare modules in `@vertexidea/shared` manifests; feature UI registers into the shell — do not hard-code giant `if/switch` page trees.
- Shared UX shells live in `packages/ui` / web shared-features; billing/job submit **only** via API.

## Channels / providers

Upstream channel enablement gates **catalog visibility** and **job routing**. Disabled channel ⇒ models absent from product pickers and rejected on create/execute. See `.agents/standards/CHANNELS.md` and `docs/architecture/provider-port.md`.

## Still-image thumbs

User uploads produce a `.thumb.webp` sibling. Compact UI / ordinary preview use thumb; lightbox / download / full-res job inputs use original. Store-backed lightbox opens via `objectKey` → `ensureMediaSignPairs` → `useMediaLightbox` (not cold `job.input` URLs). Canonical helpers: `displayThumbUrl` / `displayFullUrl` / `mediaThumbUrl`; API ingest: `resolveStillImageThumb`. Detail: `.agents/standards/MEDIA_THUMBS.md`.

## Postgres and Redis

Postgres is the durable authority. A user-facing read connects to it only to cold-load a missing hot entry. A write connects to it to commit the change. The same user reading the same query again hits Redis.

In-flight job status and progress live in Redis (`jobs:live:{jobId}`). Postgres is written when the job is created and again when it reaches a final status (`succeeded`, `failed`, `partial`, `cancelled`). List and detail reads overlay the live hash onto the cached row, so a progress tick does not invalidate that cache.

Redis holds the hot-read cache, the search index, quota reservation, idempotency replays, the job queue, and SSE fanout. Hot-read keys and TTLs live in `docs/architecture/read-cache.md`. Notification hot keys are per user in the org, because notification rows are not project-scoped.

| Failure | Required behavior |
|---|---|
| Penetration (穿透) | A missing id is a short-lived empty sentinel. The same id does not query Postgres again. A malformed id is rejected before the cache. Loader errors are not cached. |
| Stampede (击穿) | One in-process flight plus a Redis lock owns a cold load. After logical expiry, readers get the previous value while a single refresh runs. |
| Avalanche (雪崩) | TTL jitter. A write drops only that resource's keys. No full-database flush. |
| Redis down | Fall through to Postgres with a per-process cap on concurrent cold loads. |

Quota, sessions, idempotency, and the search index stay on their existing Redis keys. They are not wrapped by the hot-read cache.

## Non-goals (this phase)

- Production-grade multi-region / IdP federation (local demo auth remains seed-based).
- Reintroducing MSW/`packages/mock` for SPA happy path.
