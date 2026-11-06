# Vertexidea

Monorepo for **Vertexidea** — thin web client + **`apps/api`** (FE–BE cutover; MSW/`packages/mock` removed).

## Agent / contributor standards

Start at **[`AGENTS.md`](AGENTS.md)** (short router). Taxonomy:

| Kind | Location |
|---|---|
| **Rules** (always-on / glob) | [`.cursor/rules/`](.cursor/rules/) |
| **Skills** (task how-tos) | [`.agents/skills/`](.agents/skills/) |
| **Workflows** | [`.agents/workflows/`](.agents/workflows/) |
| **Standards** (deep reference) | [`.agents/standards/`](.agents/standards/) |
| **Acceptance records** | [`docs/acceptance/`](docs/acceptance/) |

Explainer: [`.agents/README.md`](.agents/README.md).

Architecture notes:

- [`docs/architecture/backend-target.md`](docs/architecture/backend-target.md)
- [`docs/architecture/security.md`](docs/architecture/security.md)

## Workspace layout

```
apps/
  web/          Vertexidea SPA (thin client → Vite /api proxy)
  api/          Trusted HTTP API + worker
packages/
  shared/       Contracts, domain DTOs, algo (client vs server split)
  db/           Drizzle schema + SQL migrations
  ui/           Design system
  config/       ESLint / TS / Prettier shared config
.cursor/rules/  Enforceable agent rules
.agents/        Skills, workflows, standards
```

## Scripts

```bash
pnpm install
pnpm dev
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Requires Node `>=20` and `pnpm@9`.

## Prototype reference

Static UI prototype (design reference only, not production code): `ShoesShore客户端UI原型-20261105/`.
