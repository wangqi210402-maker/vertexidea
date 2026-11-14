# `.agents/` taxonomy

Vertexidea splits agent guidance so always-on context stays small and procedures stay progressive.

| Kind | Path | Role |
|---|---|---|
| **Rules** | [`.cursor/rules/*.mdc`](../.cursor/rules/) | Always-on or glob-scoped **enforceable** constraints. Short. Injected by Cursor. Keep in sync with runtime (`05-rule-sync`). |
| **Skills** | [`skills/*/SKILL.md`](./skills/) | Task how-tos with checklists (feature, acceptance, mock, workbench). Load when the task matches. |
| **Workflows** | [`workflows/`](./workflows/) | Multi-step session procedures (plan → implement → gate; indexing). Not always-on. |
| **Standards** | [`standards/`](./standards/) | Deep reference (security, API, UI, **channels routing**, **media thumbs**, acceptance). Linked from rules/skills; **not** duplicated into always-on rules. |
| **Acceptance records** | [`docs/acceptance/`](../docs/acceptance/) | Per-version PASS/FAIL evidence. Criteria live in `standards/ACCEPTANCE.md`. |

## How to use

1. **Every session**: Cursor applies matching `.cursor/rules`. Start at root [`AGENTS.md`](../AGENTS.md).
2. **Doing a named job** (add feature, extend mock, accept a version, QA workbench): open the matching **skill**.
3. **Planning a change loop**: follow **workflows** (`AGENT_WORKFLOW`, `INDEXING`).
4. **Need depth** (threat table, envelopes, channel gates, budgets): read **standards** — do not paste them into rules. Channel availability: [`standards/CHANNELS.md`](./standards/CHANNELS.md) + rule `25-channels`. Still-image thumbs: [`standards/MEDIA_THUMBS.md`](./standards/MEDIA_THUMBS.md).

## Skills

| Skill | Use when |
|---|---|
| `vertexidea-feature-extension` | New module/feature/route |
| `vertexidea-mock-contract` | **Deprecated** — points to `apps/api` |
| `vertexidea-acceptance` | Scoring / writing acceptance records |
| `vertexidea-workbench-ui` | Workbench / shell UI QA |

## Rules vs skills (one line)

**Rules** = “must never violate.” **Skills** = “here’s how to do this job.”
