# AGENT_WORKFLOW

Multi-step procedure for Vertexidea agents (not an always-on rule). Indexing: [INDEXING.md](./INDEXING.md).

## Ownership

Respect package ownership notes in `package.json` descriptions. If another agent owns a package, **do not** rewrite its implementation unless the task explicitly assigns it. Docs under `.agents/` and `docs/architecture/` may be owned separately from code.

## Loop

1. **Read** `AGENTS.md` → applicable `.cursor/rules` → relevant `.agents/standards/*` and skills → existing code/contracts.
2. **Index** (when changing symbols/packages): follow [INDEXING.md](./INDEXING.md) before large edits.
3. **Scope** the smallest change that satisfies the request; list files you will touch.
4. **Implement** within ownership boundaries (docs-only tasks must not add app code).
5. **Gate** with skill `vertexidea-acceptance` / `.agents/standards/ACCEPTANCE.md` and package scripts.
6. **Stop** on FAIL: fix or report blockers — do not declare done.
7. **Report** file list / PASS-FAIL summary to the parent or user.

## Parallel work

- Prefer contracts in `@vertexidea/shared` before UI.
- Security types belong in shared; security **policy** docs may land first.

## Prohibitions

- No force-push, no git config changes, no commits unless asked.
- No production secrets in repo.
- No expanding scope into sibling-owned app code when the task says OWN ONLY docs.
- No claiming version complete without an `ACCEPTED` acceptance record for that claim.
