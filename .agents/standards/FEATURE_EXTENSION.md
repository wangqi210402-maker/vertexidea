# FEATURE_EXTENSION

Canonical deep doc for adding modules/features. Procedural checklist: skill `vertexidea-feature-extension`.

## Process

1. **Declare** the module/feature in `@vertexidea/shared` (manifest + DTOs + error usage).
2. **Contract** OpenAPI or equivalent under `packages/shared` if HTTP surface changes.
3. **Mock** handlers in `packages/mock` implementing the contract (authority + authz).
4. **UI** routes/views in `apps/web` + any `@vertexidea/ui` primitives.
5. **Acceptance** update under `docs/acceptance/` when the version claims the feature.
6. Run gates in `ACCEPTANCE.md` — FAIL ⇒ rework before calling done.

## Checklist

- [ ] Thin-client: no server algo imported into web
- [ ] Authz on every new mutating route
- [ ] Idempotency-Key on covered writes
- [ ] Empty/loading/error UI states
- [ ] Types exported from shared; no duplicate DTOs in web
- [ ] VERSIONING note if breaking
- [ ] No sibling-module rewrites; shell discovers via registry

## Anti-patterns

- Adding a feature only in the HTML prototype folder
- Hard-coding business rules in React components that belong on the server
- Shipping “temporary” secrets in `VITE_*` for convenience
- Web importing mock stores or inventing mock-only response shapes
