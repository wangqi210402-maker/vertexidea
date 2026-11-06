---
name: vertexidea-mock-contract
description: >-
  Extends Vertexidea MSW mock as the v0.0.0 API authority with envelope parity,
  Bearer auth, and Idempotency-Key. Use when adding or changing /api/v0 handlers
  in packages/mock.
---

# Vertexidea mock contract

## Authority reminder

In **v0.0.0**, `packages/mock` **is** the backend. SPA must not depend on real `apps/api` for happy path.

## Extend a handler

```
Mock change progress:
- [ ] 1. Land types/errors in @vertexidea/shared first
- [ ] 2. Update OpenAPI if path/shape changes
- [ ] 3. Implement MSW handler with ApiSuccess / ApiError envelopes
- [ ] 4. Authenticated routes: reject missing/invalid Bearer → VERTEX_UNAUTHORIZED
- [ ] 5. Covered writes: Idempotency-Key store + replay-safe behavior
- [ ] 6. Use algo/server for authoritative list/search/quota/job logic
- [ ] 7. Keep seed data deterministic for smoke tests
- [ ] 8. Confirm web still only talks HTTP /api/v0 (no store imports)
```

## FAIL patterns

- Non-envelope JSON on `/api/v0`
- Web ad-hoc fake stores diverging from contracts
- Auth skipped on authenticated routes
- Real provider credentials in mock

## References

- [MOCK_CONTRACT.md](../../standards/MOCK_CONTRACT.md)
- [API_STANDARD.md](../../standards/API_STANDARD.md)
