---
name: vertexidea-feature-extension
description: >-
  Adds Vertexidea modules/features safely via shared manifest → API contract → mock
  authority → web UI → acceptance. Use when creating a new module, feature,
  route, or extending the product surface.
---

# Vertexidea feature extension

## When

New Module, Feature, HTTP surface, or SPA route that claims product capability.

## Steps

Copy and track:

```
Extension progress:
- [ ] 1. Declare manifest + DTOs in @vertexidea/shared
- [ ] 2. Update OpenAPI / envelope types if HTTP changes
- [ ] 3. Implement `apps/api` handlers (authz + algo/server as needed)
- [ ] 4. Wire apps/web routes/views + @vertexidea/ui primitives
- [ ] 5. Update docs/acceptance for the version claim
- [ ] 6. Run acceptance gates — FAIL ⇒ rework
```

## Hard checks

- Web does **not** import `algo/server` or mock stores.
- Mutating routes: Bearer + Idempotency-Key when covered.
- Empty / loading / error UI present.
- No duplicate DTOs in web; no prototype DATA mocks copied in.

## References

- Deep doc: [FEATURE_EXTENSION.md](../../standards/FEATURE_EXTENSION.md)
- Architecture: [ARCHITECTURE.md](../../standards/ARCHITECTURE.md)
- API: `docs/architecture/backend-target.md` (mock package removed post-cutover)
- Acceptance: skill `vertexidea-acceptance`
