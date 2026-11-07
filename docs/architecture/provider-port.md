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

- Table `model_prices.bill_unit = per_call`.
- `JobService.resolveCostPoints` quotes by `input.modelId` or `channelId`+`modelKey` after routability assert; missing price → flat fallback.

## Admin surface

- `/admin/channels` — 渠道管理（开关 / Base URL / 密钥 / 出站代理选用 / health）；可看禁用行
- `/admin/pricing` — 定价（按渠道 + 模态 Tab 改按次积分）
- `/admin/debug` — 渠道调试（四模态 Tab · 可路由模型 · 真实最小上游调用；不入队、不扣平台积分）
- `/admin/proxies` — 出站代理档案（完整自定义 URL，主机/端口任意；禁用则引用渠道直连）
- Routes require `auth.role === 'admin'`.
- Runtime: `ChannelService.resolveRuntime` → `proxyUrl`; channel `http.ts` uses `fetchViaProxy` only.
- Admin debug may call upstream via channel `debug.ts`; responses are truncated and never include secrets.

## Product image / video upstream

Design for workbench **imagegen / videogen** → catalog → createJob → worker → channel adapter (vs admin debug only): [image-video-upstream.md](./image-video-upstream.md).

## Non-goals (this phase)

- Second-based / resolution auto pricing matrices
- Live **qixing** image/video execute *(Phase C — see image-video-upstream.md)*
- Putting channel config in user template center

**Done (Phase A/B):** APIMart image/video live `adapter.execute` + product imagegen/videogen catalog+caps — see [image-video-upstream.md](./image-video-upstream.md).
