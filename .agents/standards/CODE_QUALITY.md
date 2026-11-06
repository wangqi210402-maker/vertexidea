# CODE_QUALITY

Coding style that was previously split across CODING_STANDARDS lives here plus `.cursor/rules/40-typescript.mdc`.

## Language & tooling

- TypeScript strict across apps/packages.
- Package manager: **pnpm** workspaces + **turbo** tasks.
- Shared lint/format/tsconfig from `@vertexidea/config`.
- ESM preferred (`"type": "module"` where package uses it).

## Style

- Prefer explicit types at API and module boundaries; infer locally.
- No `any` without a one-line justification comment.
- Named exports preferred for shared libraries.
- Files: co-locate tests next to units or under `__tests__` consistently per package.
- Do not commit secrets, `.env` with values, or large binaries.

## Imports

| From | May import |
|---|---|
| `apps/web` | `@vertexidea/shared` (client paths), `@vertexidea/ui`, `@vertexidea/mock` (dev only) |
| `packages/mock` / `apps/api` | `@vertexidea/shared` including `algo/server` |
| `packages/ui` | No API secrets; no server algo |

Forbidden: circular packages; web → api source; ui → apps.

## React (web)

- Function components; hooks at top level.
- Prefer controlled forms for auth and money-adjacent flows.
- Keep side effects in effects/handlers, not in render.
- Follow existing repo patterns once web is scaffolded; do not invent a second state library without VERSIONING discussion.

## Comments

- Comment **why**, not what.
- UI/style files: **no redundant narrative comments** (see UI rule).
- Public shared APIs get brief JSDoc when behavior is non-obvious (idempotency, error mapping).

## Required gates (local / CI)

| Gate | Command | Bar |
|---|---|---|
| Lint | `pnpm lint` | Clean for touched packages |
| Types | `pnpm typecheck` | No errors |
| Tests | `pnpm test` | Pass; shared contracts must stay covered as tests appear |
| Build | `pnpm build` | Pass for packages that define real builds |

Stubs may no-op scripts early in scaffolding; once a package has real source, gates become real.

## Quality expectations

- Complexity: prefer small functions at API boundaries; extract when a handler exceeds readable length.
- Duplication: share DTOs and error codes via `@vertexidea/shared` — do not copy-paste envelopes.
- Dead code: remove unused exports in the same change when practical.
- Diagnostics: prefer typed errors over stringly throws at boundaries.

## Diff hygiene

- No drive-by refactors unrelated to the task.
- No generated OpenAPI churn without updating consumers.
- Match neighboring file style.

## Reviews

Agents self-review against `ACCEPTANCE.md` before claiming completion. Security-sensitive diffs also re-read `SECURITY.md`.
