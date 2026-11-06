# MOCK_CONTRACT

## Authority

In **`v0.0.0` UI-mock**, `packages/mock` (MSW) is the **sole API authority**. `apps/api` is a stub and must not be required for the SPA to run.

Procedural how-to: skill `vertexidea-mock-contract`.

## Obligations

1. Handlers implement `/api/v0` per `API_STANDARD.md` (envelopes, codes, Bearer, Idempotency-Key).
2. Mock may use `@vertexidea/shared/algo/server` for authoritative list/search/quota behavior.
3. Seed data is deterministic enough for acceptance smoke tests; document reset hooks if any.
4. Auth: accept Bearer tokens issued by mock login; reject missing/invalid with `VERTEX_UNAUTHORIZED`.
5. Idempotency: store keys for covered writes; replay returns the original result or `VERTEX_IDEMPOTENCY` per shared semantics.
6. No secrets that belong in production providers — fake keys only if needed for shape tests, never real credentials.

## Web integration

- Enable MSW only in development / test builds as configured by the web package.
- Production builds must not ship mock handlers as the live backend (fail closed).

## Parity rule

Any contract change lands in `@vertexidea/shared` **first**, then mock handlers, then web. Do not special-case the SPA for mock-only response shapes.

## FAIL

- Web bypassing MSW with ad-hoc in-memory “fake stores” that diverge from envelopes.
- Mock returning non-envelope JSON for `/api/v0`.
- Missing auth checks on routes marked authenticated in the OpenAPI/module manifest.
