# BACKEND_QUALITY

Quality bar for Vertexidea **commercial backend** (`apps/api`, workers, `packages/db` when present). Complements `CODE_QUALITY.md` (repo-wide) and is scored via acceptance gates **B1–B12**.

**ACCEPTANCE FAIL ⇒ rework.** Do not ship with red tests or missing layers for the claimed scope.

## Principles

1. Contracts in `@vertexidea/shared` are the source of HTTP truth — tests assert envelopes, codes, Bearer, Idempotency-Key.
2. Authority is server-side (Postgres + Redis). Tests must not rely on web inventing success.
3. Provider isolation: CI default path uses **StubProvider** only (`docs/architecture/provider-port.md`).
4. Multi-instance realtime is a first-class layer, not a manual afterthought.

## Test layers

| Layer | Purpose | Typical tools | Must cover |
|---|---|---|---|
| **Unit** | Pure domain + algo | Vitest | `algo/server` quota/job helpers; validators; idempotency key hashing; authz predicate helpers |
| **Integration** | API + Postgres + Redis | Vitest/supertest or Fastify `.inject` + testcontainers/compose | Job create reserve/commit; tenant isolation; session authn; ledger rows |
| **Contract** | `/api/v0` parity with shared | Vitest + shared type guards | Success/error envelopes; error codes; header requirements; DTO shapes vs OpenAPI/shared |
| **Realtime** | SSE + fanout | Dedicated harness | `Last-Event-ID` catch-up; heartbeat; **two instances** Redis pub/sub/stream delivery |
| **Smoke** | Compose deploy path | Scripted curl/fetch against compose | Health/ready; login or fixture Bearer; create job; observe terminal or SSE event |

### Layer rules

| Rule | Detail |
|---|---|
| Unit stays pure | No network; no real Redis/Postgres in unit tests |
| Integration is authoritative | Prefer real Postgres/Redis over deep mocks for quota and idempotency |
| Contract forbids drift | If mock still exists, contract fixtures may be shared — API must not invent parallel shapes |
| Realtime is mandatory for B10/B11 | Skipping multi-instance test ⇒ B11 FAIL when claiming fanout |
| Smoke is mandatory for B12 | Document commands in acceptance evidence |

## Suggested package layout (when implementing)

```
apps/api/
  src/
  test/
    unit/
    integration/
    contract/
    realtime/
packages/db/          # migrations + repositories (future)
```

Names may vary; **layers must remain distinguishable in CI job names or test path tags**.

## CI mapping (target)

| Gate | Command (illustrative) | Blocks |
|---|---|---|
| Lint / types | `pnpm lint` / `pnpm typecheck` | A8, B1 |
| Unit | `pnpm --filter @vertexidea/api test:unit` | B6–B8 logic |
| Integration | `pnpm --filter @vertexidea/api test:integration` | B2–B7 |
| Contract | `pnpm --filter @vertexidea/api test:contract` | B1, B9, A3–A6 |
| Realtime | `pnpm --filter @vertexidea/api test:realtime` | B10, B11 |
| Smoke | `pnpm --filter @vertexidea/api test:smoke` or compose script | B12 |

Exact script names land with implementation; acceptance records must cite the commands actually run.

## Security checks inside quality

Every Integration/Contract suite that touches privileged routes must include:

- Missing Bearer → `401` / `VERTEX_UNAUTHORIZED`
- Cross-tenant access → `403` / `VERTEX_FORBIDDEN`
- Covered write without Idempotency-Key → validation/idempotency failure per API standard
- No secret fields in response fixtures (scan or explicit assertions)

Maps to A2–A5 and B5, B7, B9.

## Local compose expectations

Smoke and many integration tests assume:

```text
docker compose up -d   # api, postgres, redis, optional worker
```

Health endpoints must fail readiness when Postgres or Redis is unreachable. Debug steps: `docs/ops/DEBUG_RUNBOOK.md`.

## Hot-read cache

`apps/api/src/infra/read-cache.test.ts` is the contract for B3 hot reads (the loader stands in for Postgres; unit tests do not open a real database):

- A second identical read does not call the loader.
- A missing id is not loaded again.
- Concurrent cold loads of one key call the loader once.

A change that drops any of those three is a B3 FAIL. See `.agents/standards/ARCHITECTURE.md` and `docs/architecture/read-cache.md`.

## Definition of done (backend claim)

1. Applicable **A1–A10** PASS (F\* per claim notes).
2. Applicable **B1–B12** PASS with evidence.
3. All five layers executed for the scoped packages (or explicitly N/A with reason — N/A abuse is FAIL).
4. Acceptance record updated; conclusion `ACCEPTED` only when zero FAIL.

## Related

- `.agents/standards/ACCEPTANCE.md`
- `.agents/standards/CODE_QUALITY.md`
- `.agents/standards/API_STANDARD.md`
- `.agents/standards/SECURITY.md`
- `docs/architecture/backend-target.md`
- `docs/ops/DEBUG_RUNBOOK.md`
