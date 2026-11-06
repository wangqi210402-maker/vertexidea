# Provider port (channel compatibility)

Status: **implemented boundary** — StubProvider only. Multi-upstream routing is a follow-on project.

## Boundary

```
HTTP / jobs domain  →  ProviderPort  →  StubProvider (now)
                                   ↛  Channel SDKs (never from Job/HTTP)
```

`ProviderPort` exposes `execute` / `cancel?` / `health` with product-facing progress events (`progress` / `chunk` / `done` / `error`). Jobs may store nullable `provider_key` / `provider_ref` — never secrets.

## Non-goals (this phase)

- Real LLM / image / video vendor SDKs or API keys
- Channel admin CRUD in OpenAPI / SPA
- Intelligent failover / cost-based routing

## Location

`apps/api/src/modules/providers/`
