# PERFORMANCE

## Budgets (v0.0.0 UI-mock)

| Area | Target |
|---|---|
| Initial JS (gzipped, route shell) | Keep lean; defer heavy editors/players |
| Route transition (client) | Feel instant; no full remount of app shell |
| Mock API p50 | < 50 ms artificial delay unless simulating work |
| List virtualization | Required for grids ≥ ~100 visible cells (素材库 / 模板 / 任务) |
| Images | Lazy-load offscreen; fixed aspect boxes to avoid CLS |

## Rules

1. Prefer pagination / cursor APIs over downloading entire catalogs.
2. Do not block the main thread with large JSON transforms in render — move to workers only if measured need; otherwise keep transforms in mock/server.
3. Avoid N+1 fetch waterfalls: batch or use list endpoints that return needed fields.
4. Animations: GPU-friendly (transform/opacity); respect `prefers-reduced-motion`.
5. Bundle: no accidental import of `algo/server` or Node-only modules into web.
6. Route `React.lazy`; first paint = shell + workbench. Client store caches **API responses** only — not an authoritative business DB.
7. Icons must tree-shake; prefer single summary requests over chatty waterfalls.

## Measurement

- Document regressions in PR notes when intentionally trading perf for clarity.
- FAIL if a change freezes UI > 200 ms on common list interactions on a mid laptop (manual check acceptable in mock phase).
