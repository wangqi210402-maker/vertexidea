# Channels — availability & routing

Authority for upstream **channels** (`apimart` | `qixing` | `deepseek`) and their models. Complements `docs/architecture/provider-port.md`.

## Definitions

| Term | Meaning |
|---|---|
| **Channel** | Upstream adapter + config row (`provider_channels`) |
| **Model** | Catalog row under a channel (`provider_models`) + per-call price |
| **Capability** | Flag on a model (`capabilities_json`, e.g. `generateAudio`) — **not** a separate catalog row |
| **Routable** | Allowed in user job UX **and** allowed to execute / charge |

Do **not** invent extra model rows for toggles like “开声音” or quality tiers (e.g. Wan Prime).  
Same product model → **one** catalog row; options live in `capabilities` (e.g. `generateAudio`, `qualityTiers[].upstreamModel`).  
Job execute maps the chosen option to the upstream `model` string — catalog count ≠ upstream ID count.

A model is **routable** iff **all** hold:

1. Parent channel `enabled === true`
2. Parent channel has a configured API secret (`secret_ciphertext` present)
3. Model `enabled === true`

Admin surfaces may list non-routable rows for configuration. Product / job surfaces must not.

## Network prerequisites

| Channel | Egress | Note |
|---|---|---|
| `apimart` | **Overseas / 出境** required | Host `api.apimart.ai` is often unreachable on mainland-only networks. Seed sets `settings.requiresOverseasNetwork` + `networkHint`; bind an egress proxy profile when the API host cannot reach overseas directly. |
| `qixing` | Depends on configured base URL | Optional `proxy_id` |
| `deepseek` | Typically needs international reach | Optional `proxy_id` |

## Egress subsystem (`channels/egress`)

Outbound HTTP proxies are **admin-managed profiles** (`egress_proxies`), not env hardcodes.

| Piece | Role |
|---|---|
| `proxy-service` | CRUD + `resolveProxyUrl(proxyId)` (disabled/missing → `null` = direct) |
| `proxy-url` | Validate / mask URL (no undici) |
| `proxy-fetch` | `fetchViaProxy(url, init, proxyUrl \| null)` — pure transport, **no** DB/catalog |
| Seed | Example `proxy_local_http` → `http://127.0.0.1:7897` (illustrative port only) |

**Import rules**

1. `apimart` / `qixing` / `deepseek` **must not** import each other; only `channels/egress`, `channels/types`, and own files.
2. Channel `http.ts` receives `proxyUrl: string | null` from `resolveRuntime` — never reads `egress_proxies` itself.
3. Jobs / web / routes **must not** `fetch` upstream or leak plaintext `proxy_url` (with credentials) into product DTOs — admin DTO uses `proxyUrlMasked`.
4. Empty `proxy_id` or `enabled=false` → direct connect.

## Authority (thin client)

| Concern | Owner | FAIL if |
|---|---|---|
| Which models appear in workbench / job pickers | **API** `GET` catalog | Web hardcodes channel model lists or filters by local admin cache as truth |
| Whether `createJob` may enqueue a channel model | **API** `JobService` assert | Web invents success when channel/model closed |
| Whether worker calls upstream | **Registry + ChannelService** | Disabled channel still hits upstream HTTP, or silent Stub success for an explicit disabled `providerKey` |
| Secrets | `channels/secrets` only | Plaintext in DTO / web / `VITE_*` |

## User-facing catalog

- Endpoint: `GET /api/v0/catalog/models?modality=`
- Returns **only routable** models (channel on + secret set + model on).
- Includes public fields: `id`, `channelId`, `modality`, `modelKey`, `label`, `capabilities`, `pricePoints`, `billUnit`.
- Web modules (imagegen / videogen / …) **must** load pickers from this API (or a module-scoped wrapper that calls it). Do not seed pickers from admin channel pages or static Shore lists.

## Job create

On `POST /api/v0/jobs`, when `input` names a route (`modelId` and/or `channelId`|`providerKey` + `modelKey`):

1. Resolve model + channel.
2. If not **routable** → `VERTEX_VALIDATION` (or `VERTEX_FORBIDDEN`), **no** quota reserve, **no** enqueue.
3. Persist `provider_key = channelId` for the worker.
4. Price via `PricingService` for that model; missing price → flat fallback only after routability passes.

When `input` has **no** channel/model (legacy / stub path): job may run Stub. New product flows must send channel + model from catalog.

## Job execute (worker)

Re-check routability at execute time (channel may have been closed after enqueue):

- Not routable → **fail** the job (rollback reserve); **do not** call upstream; **do not** emit Stub fake success for an explicit `providerKey`.
- Routable → `ProviderRegistry` → channel adapter.
- `providerKey` null → Stub only (CI / unscoped jobs).

## Admin vs product

| Surface | Sees disabled channel / model? | Can edit secret / price? |
|---|---|---|
| `/admin/channels`, `/admin/pricing` | Yes | Yes (admin role) |
| Workbench / module pickers | No | No |
| Health probe | Admin only; disabled → `ok: false` | — |

Closing a channel is **immediate** for new catalog reads and new creates; in-flight jobs fail at worker re-check.

## Layering (code)

```
apps/web  →  GET /catalog/models , POST /jobs , /admin/proxies  (no upstream)
apps/api/http/routes  →  ChannelService / ProxyService / JobService
channels/catalog      →  routability + admin CRUD; resolveRuntime.proxyUrl
channels/egress       →  proxy profiles + fetchViaProxy
channels/pricing      →  per-call points
providers/registry    →  adapter | fail | stub(null key)
channels/{apimart,qixing,deepseek}  →  upstream via fetchViaProxy only
```

Channel packages **must not** import each other. Jobs / routes / web **must not** call upstream HTTP.

## Checklist for agents

```
Channel change:
- [ ] Routability = channel.enabled ∧ secretConfigured ∧ model.enabled
- [ ] Catalog / pickers use API authority — not local lists
- [ ] createJob asserts before reserve
- [ ] Worker re-asserts; disabled ⇒ fail, not Stub success
- [ ] Public DTO has no secret fields
- [ ] Admin can still see/edit disabled rows
- [ ] Upstream HTTP only via channels/*/http + fetchViaProxy; proxy URL never in product DTO
```
