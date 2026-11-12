# ACCEPTANCE

**High-bar gate.** Any single FAIL blocks “done,” merge readiness for that version claim, and further feature claims that depend on the failed area. **FAIL forces rework** — do not waive.

Procedural checklist: skill `vertexidea-acceptance`. Records: `docs/acceptance/`.

## How to use

1. Pick the version record under `docs/acceptance/` (create/update after implementation).
2. Score each criterion: `PASS` | `FAIL` | `N/A`.
3. Overall = PASS only if zero FAILs (N/A allowed when explicitly out of scope for the version).
4. On FAIL: fix, re-run, update the record. Do not ship partial PASS as complete.

## Universal criteria (every version)

| ID | Criterion | FAIL if |
|---|---|---|
| A1 | Thin client | Web imports `algo/server` or embeds server business authority |
| A2 | Zero-trust UI | Privileged action trusted without API/mock authz |
| A3 | Bearer | Authenticated calls missing/incorrect `Authorization: Bearer` |
| A4 | No secrets in web | Any provider/signing/DB secret in client bundle or public env |
| A5 | Idempotency | Covered writes omit `Idempotency-Key` or mock/api ignores it |
| A6 | Envelopes | `/api/v0` responses not matching shared success/error shapes |
| A7 | XSS/CSP posture | Unsanitized HTML injection path or reckless `innerHTML` for user data |
| A8 | Quality gates | `lint` / `typecheck` / `test` / required `build` failing for touched packages |
| A9 | Docs sync | Version claims features not reflected in acceptance record |
| A10 | Ownership | Cross-owned packages changed without assignment |
| A11 | Self-healing reads | Product **read** surfaces (catalogs, lists, queue badge, media pickers, etc.) recover from **transient** network / 5xx / timeout **only** via user click of「刷新」「重试」or full-page F5; or swallow errors into an empty shell with no automatic re-fetch. PASS: background backoff + keep last-good data + visibility/online (or equivalent) revalidation. **Excludes:** login/register input errors; form validation copy; `RouteErrorBoundary` for JS crashes; user-initiated list refresh after changing filters. Treating “add a retry button” as the fix for transient failure is still FAIL. |
| A12 | Guest preview / LoginGate | Product default entry is not `/imagegen`; anonymous hard-kicked from product shell to `/login`; guest cannot **scroll-view** public pages or switch **sidebar** routes; content-area click/input/upload works without LoginGate; guest sees tenant private data; LoginGate missing on content clicks or cannot dismiss to keep scrolling; “go login” does not restore `from`; invent write success; Admin anonymous. PASS: default `/imagegen`; sidebar + scroll only for guests; **any content click** → LoginGate; dismiss keeps scroll preview; login returns to `from`; API authz (A2). |

## v0.0.0 foundation extras (historical)

| ID | Criterion | FAIL if |
|---|---|---|
| F1 | MSW authority (pre-cutover) | — superseded by cutover F1c |
| F2 | Mock parity | Mock invents non-standard payloads (N/A after web drops mock) |
| F3 | Shell IA | Primary nav modules from prototype not reachable in SPA shell (once web lands) |

## FE–BE cutover extras

| ID | Criterion | FAIL if |
|---|---|---|
| F1c | API authority | SPA still boots MSW / depends on `@vertexidea/mock` for happy path |
| F1d | Object media | Job/asset image/video cannot load via signed object-store URL |

## Media-preview extras

Apply when claiming product media preview / batch task-center cells (e.g. `v0.1.0-media-preview`). Universal **A\*** and cutover **F1d** still apply; these extras do not change their meaning.

| ID | Criterion | FAIL if |
|---|---|---|
| F1e | Preview signing | Product preview URL is not derived from a stored object key signature |
| F1f | Batch unit cells | Batch card cell count ≠ unit count, or a cell shows an image not belonging to that unit’s output rows |

Design ref: `docs/architecture/object-storage.md` (Product preview contract).

## Backend commercial gates (B1–B12)

Apply to **API foundation / commercial backend** version claims (e.g. `v0.1.0-api-foundation`).  
Universal **A1–A10** still apply. Foundation **F\*** may be N/A or inverted when the claim explicitly requires real `apps/api` instead of MSW.

Design refs: `docs/architecture/backend-target.md`, `data-model.md`, `realtime-sse.md`, `provider-port.md`; quality layers: `BACKEND_QUALITY.md`.

| ID | Criterion | FAIL if |
|---|---|---|
| B1 | Fastify + Node/TS API | Product HTTP is not Fastify/Node-TS, or `/api/v0` envelope/header parity with shared breaks |
| B2 | Postgres durability | Tenant/job/ledger/session authority not durable in Postgres (lost on process restart) |
| B3 | Redis coordination | Search, quota reservation, idempotency, queues, SSE fanout, or hot reads missing their Redis roles per data-model / `read-cache.md`. FAIL when a repeated identical user read hits Postgres again, or when penetration, stampede, or avalanche protection is absent. |
| B4 | Multi-tenant hierarchy | Missing `organization → project → resource_share`, or jobs not bound to `organizationId + projectId + userId` |
| B5 | Tenant authz isolation | Cross-org/project read or mutate succeeds without membership/`resource_share` |
| B6 | Quota reserve/commit | Job debit skips reserve→commit/release, double-charges, or leaks holds without reconcile path |
| B7 | Idempotent writes | Covered writes omit/`Idempotency-Key` ignored, or duplicate key double-creates / double-charges |
| B8 | ProviderPort Stub-only | Real vendor channels wired, or job execution bypasses ProviderPort; Stub not sole impl this phase |
| B9 | Thin public API | Provider upstream payloads, channel routing, or provider secrets appear in public DTOs / web env |
| B10 | SSE + Last-Event-ID | Event stream missing authz, unstable event contract, or reconnect without bounded catch-up / reset |
| B11 | Multi-instance fanout | Second API instance does not receive Redis-broadcast events for the same project stream |
| B12 | Compose + quality layers | Docker Compose deploy path unhealthy, or Unit/Integration/Contract/Realtime/Smoke layers absent for claimed scope |

**B\* FAIL ⇒ rework** under the same rules as A\*/F\*. Do not claim `ACCEPTED` with any applicable B\* FAIL.

## Recording

Write results to `docs/acceptance/vX.Y.Z-<slug>.md` with status header:

```markdown
# Acceptance — v0.0.0 foundation
Status: IN_PROGRESS | PASS | FAIL
Updated: YYYY-MM-DD
```

Report conclusion (foundation and later features): `ACCEPTED` (all applicable PASS) | `REJECTED` (has FAIL + rework list) | `IN_PROGRESS`.

**Rules:**

1. Evidence required per row (command summary, path, behavior) — no empty checks.
2. Any FAIL → do not announce complete; rework → re-score until all applicable PASS.
3. Do not lower the bar, abuse N/A, or ship with “known issues later.”
4. Agents claim done only with an `ACCEPTED` report for the scoped version claim.

Until implementation exists, the foundation file may remain **`IN_PROGRESS`** stub — see `docs/acceptance/README.md`.
