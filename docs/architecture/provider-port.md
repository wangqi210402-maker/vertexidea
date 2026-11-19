# Provider port (channel compatibility)

Status: **implemented boundary** — three channel modules (APIMart / 奇星 / DeepSeek) + Stub fallback for unscoped jobs. Live `execute` requires a **routable** channel (enabled + secret + model enabled).

Business rules (authoritative): `.agents/standards/CHANNELS.md` · Cursor rule: `.cursor/rules/25-channels.mdc`.

## Boundary

```
Admin UI  →  /api/v0/admin/channels*     →  ChannelService (all rows)
Product   →  /api/v0/catalog/models      →  ChannelService.listAvailable (routable only)
Jobs      →  create assert + PricingService → costPoints
Worker    →  re-assert → ProviderRegistry → adapter | fail | Stub(null key)
```

`ProviderPort` exposes `execute` / `cancel?` / `health`. Jobs store nullable `provider_key` / `provider_ref` — never secrets.

## Routability

A model is **routable** only when:

1. `provider_channels.enabled`
2. Channel secret configured
3. `provider_models.enabled`

| Event | Behavior |
|---|---|
| Channel closed | Dropped from catalog; `createJob` rejected; in-flight fails at worker (no upstream, no Stub success) |
| Model disabled | Same for that model |
| No `providerKey` on job | Stub path (CI / legacy) |

## Channel modules

| Channel id | Package | Default base | Modalities |
|---|---|---|---|
| `apimart` | `modules/channels/apimart` | `https://api.apimart.ai` (**需海外网络**) | text / image / video / audio |
| `qixing` | `modules/channels/qixing` | configurable | text / image / video / audio |
| `deepseek` | `modules/channels/deepseek` | `https://api.deepseek.com` | text (+ vision capability) |

Video catalog rows (e.g. APIMart `wan3.0-video`, `seedance-2.5`) carry `VideoModelCapabilities` on `capabilities_json` — duration / aspect / resolution / `generateAudio`. Admin `/admin/debug` video tab and product videogen must read those tables; see `.agents/standards/CHANNELS.md`.

Hard rules:

1. Channel packages **must not** import each other.
2. Upstream HTTP lives only in each channel’s `http.ts` + `adapter.ts`.
3. Secrets encrypt via `channels/secrets`; public DTOs expose `secretConfigured: boolean` only.
4. Registry: explicit `providerKey` + not routable → **fail**; null key → Stub.

## Pricing

- `model_prices.points` is the per-call amount, or the default resolution's unit price.
- `model_prices.tiers_json` maps capability resolution tokens to points. Image tiers are points per image. Video tiers are points per second. Null tiers means per call.
- Bill unit is derived from the capability table (`resolutions` present → `per_image` / `per_second`). The stored `bill_unit` is rewritten on save.
- `JobService.resolveCostPoints` calls `PricingService.quoteChannel` after the vertex-product branch. A named model without a price fails validation. Flat fallback is only for jobs that name no model.
- Capability JSON is not a price list. `qualityTiers[].points` and `generateAudio` do not change the quote.

## Admin surface

- `/admin/channels` — 渠道管理（开关 / Base URL / 密钥 / 出站代理 / 入站代理 / health）；可看禁用行。连通性只测出站。
- `/admin/pricing` — 定价（图片按分辨率、视频按秒、文本按次；顶点创想产品仍按次）
- `/admin/debug` — 渠道调试（四模态 Tab · 可路由模型 · 真实最小上游调用；不入队、不扣平台积分）
- `/admin/proxies` — 代理档案（完整自定义 URL，主机/端口任意；禁用则引用该档案的渠道出口改为直连）
- Routes require `auth.role === 'admin'`.
- Runtime: `ChannelService.resolveRuntime` → `outbound` + `inbound`. Channel origin uses `OutboundClient`. Result-file URLs use `InboundClient`. The proxy URL stays inside egress.
- Admin debug may call upstream via channel `debug.ts`; responses are truncated and never include secrets.

## Product image / video upstream

Design for workbench **imagegen / videogen** → catalog → createJob → worker → channel adapter (vs admin debug only): [image-video-upstream.md](./image-video-upstream.md).

## Non-goals (this phase)

- Live **qixing** image/video execute *(Phase C — see image-video-upstream.md)*
- Putting channel config in user template center

**Done (Phase A/B):** APIMart image/video live `adapter.execute` + product imagegen/videogen catalog+caps — see [image-video-upstream.md](./image-video-upstream.md).
