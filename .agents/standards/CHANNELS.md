# Channels — availability & routing

Authority for upstream **channels** (`apimart` | `qixing` | `deepseek`) and their models. Complements `docs/architecture/provider-port.md`.

## Definitions

| Term | Meaning |
|---|---|
| **Channel** | Upstream adapter + config row (`provider_channels`) |
| **Model** | Catalog row under a channel (`provider_models`) + price card (`model_prices`). Image resolutions bill per image. Video resolutions bill per second. Text, audio, and models with no `resolutions` stay per call. |
| **Capability** | Flag / table on a model (`capabilities_json`, e.g. `generateAudio`, image `aspectRatios`) — **not** a separate catalog row |
| **Routable** | Allowed in user job UX **and** allowed to execute / charge |

Do **not** invent extra model rows for toggles like “开声音” or quality tiers (e.g. Wan Prime).  
Same product model → **one** catalog row; options live in `capabilities` (e.g. `generateAudio`, `qualityTiers[].upstreamModel`).  
Job execute maps the chosen option to the upstream `model` string — catalog count ≠ upstream ID count.

### Image geometry capabilities

Each **image** model row should declare a capability table (typed as `ImageModelCapabilities` in `@vertexidea/shared`):

| Field | Meaning |
|---|---|
| `aspectRatios[]` / `defaultAspectRatio` | UI aspect enums (e.g. `1:1`, `16:9`) |
| `resolutions[]` / `defaultResolution` | Resolution tiers (e.g. `1K`, `2K`, `4K`) |
| `sizes[]` / `defaultSize` | Exact pixel enums when wire mode is `pixels` |
| `pixelSizes` | Optional `resolution → aspect → WxH` map (Ark Seedream) |
| `sizeWire` | `aspect_and_resolution` (APIMart: size=aspect) · `resolution_as_size` (Ark) · `pixels` |
| `seed` | Whether numeric seed is supported |

Admin `/admin/debug` image tab and product imagegen **must** drive size/aspect/resolution UI from these fields. Empty capabilities → honest empty/disabled controls — never invent `512x512` / `1024x1024` lists.

### Video geometry capabilities

Each **video** model row should declare a capability table (typed as `VideoModelCapabilities` in `@vertexidea/shared`):

| Field | Meaning |
|---|---|
| `aspectRatios[]` / `defaultAspectRatio` | UI aspect enums (e.g. `16:9`, `adaptive`) |
| `resolutions[]` / `defaultResolution` | Resolution tiers (e.g. `480p`, `720p`, `1080p`) — **no invented 4k** |
| `durations[]` / `defaultDuration` | Discrete second presets within the model’s range |
| `minDuration` / `maxDuration` | Documented bounds (e.g. Seedance 2.5: 4–30) |
| `durationAuto` | When true, UI may send `duration: -1` (model-chosen) |
| `generateAudio` / `defaultGenerateAudio` | Same-row audio toggle — never a second catalog model |
| `sizeWire` | `size_as_aspect` (APIMart: `size`=aspect + `resolution`) · `ratio` (Qixing Seedance) |

Admin `/admin/debug` video tab **must** drive duration / aspect / resolution / generateAudio from these fields. Empty capabilities → honest empty/disabled controls — never hardcode `4/6/8/12` or invent pixel sizes.

APIMart family notes (docs.apimart.ai):

- `seedance-2.5` — `POST /v1/videos/generations`; size aspects include `adaptive` + `21:9`; resolution **only** `480p`/`720p`/`1080p` (2.0’s `4k` is **not** on 2.5); duration 4–30 or `-1`; refs ≤30 images / ≤10 videos (ref video 2–30s). **Videogen shoe-swap = 多参（参考生视频）**: `omni_reference_task_type: "reference"`, `image_urls` / `video_urls`, chosen `size` + measured `duration` (not `edit` / `duration=-1`). Prompt keeps `@图片N`/`@视频N` and must not use edit-intent wording（编辑 / 替换 / 删除 / 修改 / 增加）. **人像库** (`POST /v1/seedance2/private-avatar` → `asset://`) is **only** for 模特库 (+ videogen face slot = model); shoe / apparel / scene / video stay public HTTPS.
- `wan3.0-video` (+ prime) — same endpoint; resolution enums uppercase (`480P`…); duration 2–30 or `-1`. **参考生视频** wire: `generation_type: "reference"`, `image_urls` (≤10), `video_urls` (≤5, each 1–15s, total ≤15s); prompt labels `图N` / `视频N`; with video input, input+output duration ≤30s. Do **not** send Seedance-style `images`/`videos` role arrays for Wan.

A model is **routable** iff **all** hold:

1. Parent channel `enabled === true`
2. Parent channel has a configured API secret (`secret_ciphertext` present)
3. Model `enabled === true`

Admin surfaces may list non-routable rows for configuration. Product / job surfaces must not.

## Network prerequisites

| Channel | Origin egress | Note |
|---|---|---|
| `apimart` | **Overseas / 出境** required for `api.apimart.ai` | Host is often unreachable on mainland-only networks. Seed sets `settings.requiresOverseasNetwork` + `networkHint`; bind `proxy_id` when the API host cannot reach the channel origin directly. Result-file hosts are separate (`inbound_proxy_id`, default direct). |
| `qixing` | Depends on configured base URL | Optional `proxy_id` |
| `deepseek` | Typically needs international reach | Optional `proxy_id` |

Two egress choices per channel, not two switches on one URL:

- **Outbound** (`proxy_id` → `OutboundClient`): channel Base URL. Submit, poll, chat, health, private-avatar.
- **Inbound** (`inbound_proxy_id` → `InboundClient`): result-file URLs returned by the task. Null means direct. Data URIs are decoded in process.

## Egress subsystem (`channels/egress`)

HTTP proxies are **admin-managed profiles** (`egress_proxies`), not env hardcodes. The proxy URL string stays inside egress.

| Piece | Role |
|---|---|
| `proxy-service` | CRUD + `resolveProxyUrl(proxyId)` (disabled/missing → `null` = direct). Probe stays here. |
| `proxy-url` | Validate / mask URL (no undici) |
| `outbound` | `OutboundClient.fetch` — channel-origin HTTP |
| `inbound` | `InboundClient.download` — result bytes `{ body, mimeType }` |
| `proxy-fetch` | Unexported transport used by the two clients and the proxy probe. Not a generation API. |
| Seed | Empty DB only: example `proxy_local_http` → `http://127.0.0.1:7897` (illustrative). **Never re-insert** after admin delete; APIMart auto-bind only on that first bootstrap. Channel/model rows are **insert-only** — existing Admin settings / caps / labels are never overwritten on boot. Live hosts: `SEED_ON_BOOT=false`. |

**Import rules**

1. `apimart` / `qixing` / `deepseek` **must not** import each other; only `channels/egress`, `channels/types`, and own files.
2. `resolveRuntime` returns `outbound` and `inbound` clients. Channel `http.ts` calls `cfg.outbound.fetch`. It never reads `egress_proxies` or a proxy URL.
3. Generation pipelines and the APIMart adapter download result URLs with `inbound.download`. They must not import the proxy transport or receive a proxy URL. User uploads and thumbnails do not use `InboundClient`. Video faststart runs after the bytes are in memory.
4. Jobs / web / routes **must not** `fetch` upstream or leak plaintext `proxy_url` (with credentials) into product DTOs — admin proxy DTO uses `proxyUrlMasked`; channel admin exposes proxy id and title only.
5. Empty `proxy_id` / `inbound_proxy_id`, or a disabled profile → that client connects directly.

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
- Includes public fields: `id`, `channelId`, `modality`, `modelKey`, `label`, `capabilities`, `pricePoints`, `billUnit`, `priceTiers`.
- `pricePoints` is the per-call amount, or the default resolution's unit price. `priceTiers` lists priced resolutions. Web estimates call `quoteChannelModel`; `createJob` reserves the authoritative total.
- Web modules (imagegen / videogen / …) **must** load pickers from this API (or a module-scoped wrapper that calls it). Do not seed pickers from admin channel pages or static Shore lists.

## Job create

On `POST /api/v0/jobs`, when `input` names a route (`modelId` and/or `channelId`|`providerKey` + `modelKey`):

1. Resolve model + channel.
2. If not **routable** → `VERTEX_VALIDATION` (or `VERTEX_FORBIDDEN`), **no** quota reserve, **no** enqueue.
3. Persist `provider_key = channelId` for the worker.
4. Price via `PricingService.quoteChannel` (`quoteChannelModel`). A named model with a missing price row or an unpriced resolution is `VERTEX_VALIDATION` — no reserve, no enqueue. Flat `estimateCostFallback` applies only when the input names no model.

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
| `/admin/debug` | Only **routable** models (same as catalog) | No config edit; real minimal upstream call |
| Workbench / module pickers | No | No |
| Health probe | Admin only; disabled → `ok: false` | — |

Admin model debug (`POST /admin/models/:id/debug`) may hit upstream through channel `debug.ts`. It does **not** enqueue jobs or debit org points; responses are truncated and never include secrets.

Closing a channel is **immediate** for new catalog reads and new creates; in-flight jobs fail at worker re-check.

## Layering (code)

```
apps/web  →  GET /catalog/models , POST /jobs , /admin/proxies  (no upstream)
apps/api/http/routes  →  ChannelService / ProxyService / JobService
channels/catalog      →  routability + admin CRUD; resolveRuntime → outbound + inbound
channels/egress       →  proxy profiles; OutboundClient + InboundClient
channels/pricing      →  per-call points
providers/registry    →  adapter | fail | stub(null key)
channels/{apimart,qixing,deepseek}  →  channel origin via OutboundClient only
```

Channel packages **must not** import each other. Jobs / web **must not** call upstream HTTP. Admin debug is server-side only via channel `debug.ts` and `OutboundClient`. Result files go through `InboundClient`.

## Checklist for agents

```
Channel change:
- [ ] Routability = channel.enabled ∧ secretConfigured ∧ model.enabled
- [ ] Catalog / pickers use API authority — not local lists
- [ ] createJob asserts before reserve
- [ ] Worker re-asserts; disabled ⇒ fail, not Stub success
- [ ] Public DTO has no secret fields
- [ ] Admin can still see/edit disabled rows
- [ ] Channel origin only via OutboundClient; result files only via InboundClient; proxy URL never leaves egress or product DTOs
```
