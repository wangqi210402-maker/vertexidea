# Vertexidea — Agent router

**Vertexidea** monorepo · **testing 0.1.0** · `apps/api` is API authority (`docs/acceptance/v0.1.1-fe-be-cutover.md`).

## Taxonomy

| Kind | Where | Use |
|---|---|---|
| **Rules** | [`.cursor/rules/`](.cursor/rules/) | Always-on / glob constraints (thin client, security, architecture, UI, TS, API, **worktrees**, **rule-sync**, **deploy stamps**) |
| **Skills** | [`.agents/skills/`](.agents/skills/) | Procedural how-tos (feature, mock parity, acceptance, workbench) |
| **Workflows** | [`.agents/workflows/`](.agents/workflows/) | Session loop + indexing |
| **Standards** | [`.agents/standards/`](.agents/standards/) | Deep reference — do not dump into rules |
| **Acceptance** | [`docs/acceptance/`](docs/acceptance/) | Version PASS/FAIL records — **phase truth** |

Map and usage: [`.agents/README.md`](.agents/README.md).

## Start here

1. Workflow: [`.agents/workflows/AGENT_WORKFLOW.md`](.agents/workflows/AGENT_WORKFLOW.md)
2. Indexing: [`.agents/workflows/INDEXING.md`](.agents/workflows/INDEXING.md)
3. Skills as the task demands (`vertexidea-acceptance` before claiming done)
4. Standards for depth (security, architecture, API, UI, performance, …)

## Architecture notes

- [`docs/architecture/backend-target.md`](docs/architecture/backend-target.md) — SPA → `apps/api`; MSW not authority
- [`docs/architecture/security.md`](docs/architecture/security.md)

## Hard constraints (pointer)

Enforced in rules; detail in standards:

1. Thin client — no `algo/server` / secrets / local authority in web 
2. Zero-trust FE — Bearer + **`apps/api`** authz 
3. Idempotency-Key on covered writes 
4. Channel gate — closed channel ⇒ no catalog models, no job route/upstream (`.agents/standards/CHANNELS.md`)
5. **ACCEPTANCE FAIL ⇒ rework**
6. **Rule sync** — when runtime/authority changes, update `.cursor/rules` + this file (`05-rule-sync`)
7. **Worktree removal** — delete the directory shell too, including pnpm junction leftovers (`15-worktrees`)
8. **Hot reads** — Postgres for cold load and final save; a repeated identical read hits Redis (`.agents/standards/ARCHITECTURE.md`)
9. **Self-healing reads (A11)** — transient read failures must auto-recover via re-fetch; user click refresh/retry/F5 as sole recovery is FAIL (`.agents/standards/ACCEPTANCE.md`)
10. **Guest preview (A12)** — default `/imagegen`; anonymous may preview product shell; need-login via LoginGate (dismissible); Admin hard-auth; UI visible ≠ authz
11. **Live deploy stamps** — sync `mainland` / `/opt/vertexidea` (`ddideo.com`) only via `deploy/push-shoes.ps1` or `deploy/remote-publish.sh` (same stamp in `release.json` + `VITE_APP_RELEASE`). Bare host `vite build` without the stamp is FAIL (「有新版本」loop) — `.cursor/rules/16-deploy.mdc`, `deploy/README.md`
12. **No native chrome + cross-platform UI** — no OS/browser default control skins; DS-only visible chrome; design for macOS/Windows/Linux (scoped web paste/drop, not Windows-only or `window` global listeners) — `.cursor/rules/30-ui.mdc`, `.agents/standards/UI_QUALITY.md`

<!-- gitnexus:start -->
# GitNexus — Code Intelligence

This project is indexed by GitNexus as **vertexidea** (1404 symbols, 2948 relationships, 95 execution flows).

> Index stale? Run `node .gitnexus/run.cjs analyze --index-only` from the project root — it auto-selects an available runner. No `.gitnexus/run.cjs` yet? Bootstrap with `npx`, `bunx`, or `pnpm dlx` — e.g. `bunx gitnexus@latest analyze` (npm 11 npx crash; #1939).

## Always Do

- **MUST run impact before editing.** Use `impact({target: "symbolName", direction: "upstream"})` or `node .gitnexus/run.cjs impact "symbolName" --direction upstream --repo .`; report callers, processes, and risk. Never substitute grep for graph analysis.
- **MUST analyze graph changes before committing.** Use `detect_changes({scope: "all"})` (MCP) or `node .gitnexus/run.cjs detect-changes --scope all --repo .` (CLI fallback). `partial: true` or `truncated: true` is not a clean check — a zero means unseen, not unaffected; re-run it. For regression review: `detect_changes({scope: "compare", base_ref: "main"})` or `node .gitnexus/run.cjs detect-changes --scope compare --base-ref "main" --repo .`.
- MUST warn on HIGH/CRITICAL `risk` pre-edit; never use `riskSharedAxes` to waive a HIGH/CRITICAL `risk` warning. Compare File/symbol: MCP File omits axes; Graph-RAG expands File.
- **MUST treat `risk: UNKNOWN` as unresolved, not as low.** An empty caller set is not evidence the symbol is unused — it can also mean the callers are not resolvable by the index (plain-object property access, dynamic dispatch, cross-language calls). `impact` pairs `UNKNOWN` with a `riskNote` saying so. Confirm with a text search before treating the symbol as safe to change or delete; do not proceed on the strength of a zero.
- **MUST use `query({search_query: "concept"})` for concepts/flows, `context({name: "symbolName"})` for a named symbol, or `impact` for blast radius, on read-only callers, dependencies, imports, or execution flow.** Graph first; text search only for empty/`UNKNOWN`/literals.
- For security review, `explain({target: "fileOrSymbol"})` lists taint findings (source→sink flows; needs `analyze --pdg`).

## Never Do

- NEVER edit a function, class, or method before MCP/CLI impact analysis.
- NEVER ignore HIGH or CRITICAL risk warnings from impact analysis, and never read `UNKNOWN` as an all-clear — it means the walk could not answer, which is the one verdict that requires confirming by other means.
- NEVER rename symbols with find-and-replace — use `rename` which understands the call graph.
- NEVER commit before MCP/CLI graph change analysis.

## Resources

| Resource | Use for |
| --- | --- |
| `gitnexus://repo/vertexidea/context` | Codebase overview, check index freshness |
| `gitnexus://repo/vertexidea/clusters` | All functional areas |
| `gitnexus://repo/vertexidea/processes` | All execution flows |
| `gitnexus://repo/vertexidea/process/{name}` | Step-by-step execution trace |

## CLI

| Task | Read this skill file |
| --- | --- |
| Understand architecture / "How does X work?" | `.claude/skills/gitnexus-exploring/SKILL.md` |
| Blast radius / "What breaks if I change X?" | `.claude/skills/gitnexus-impact-analysis/SKILL.md` |
| Trace bugs / "Why is X failing?" | `.claude/skills/gitnexus-debugging/SKILL.md` |
| Rename / extract / split / refactor | `.claude/skills/gitnexus-refactoring/SKILL.md` |
| Tools, resources, schema reference | `.claude/skills/gitnexus-guide/SKILL.md` |
| Index, status, clean, wiki CLI commands | `.claude/skills/gitnexus-cli/SKILL.md` |

<!-- gitnexus:end -->
