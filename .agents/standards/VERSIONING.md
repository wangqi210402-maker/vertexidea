# VERSIONING

## Product phase tags

| Version | Meaning |
|---|---|
| `v0.0.0` | UI-mock foundation — MSW authority, API stub; **no backward-compat promise** |
| `v0.x` | Contract-stable mock + SPA features |
| `v1.0.0` | Real `apps/api` behind the same `/api/v0` (or bumped path if breaking) |

Root `package.json` version tracks the monorepo phase.

## API

- URL path version (`/api/v0`) is the compatibility promise.
- Additive JSON fields: minor / patch within phase.
- Removing/renaming fields or auth scheme: bump path or major phase; update `.agents/standards` + acceptance.

## Packages

Workspace packages stay `0.0.0` private until publish policy exists. Prefer workspace protocol `workspace:*`.

## Docs

Acceptance files are named `vX.Y.Z-<slug>.md` under `docs/acceptance/`. Do not mark PASS until gates pass.
