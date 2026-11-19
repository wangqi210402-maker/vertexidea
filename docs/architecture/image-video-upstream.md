# Image / Video 上游接入（产品路径）

Status: **Phase A + B implemented**（apimart live execute + product catalog UI）；**Phase C（qixing）未做**  
Related: [provider-port.md](./provider-port.md) · [videogen-shoe-swap.md](./videogen-shoe-swap.md) · [CHANNELS.md](../../.agents/standards/CHANNELS.md) · [object-storage.md](./object-storage.md) · Cursor `25-channels`

目标：产品 **imagegen / videogen**（非仅 admin debug）经可路由目录模型走到上游通道（`apimart` → `qixing` 等），权威仍在 `apps/api`（createJob + worker + channel http）。

---

## 1. 现状（Current state）

### 1.1 产品 UI

| 模块 | 已做 | 缺口 |
|---|---|---|
| `ImagegenPage` | `GET /catalog/models?modality=image`；`parseImageCapabilities` 驱动画幅/分辨率与创意参考图上限（`maxInputImages`，未知 → 1）；`createJob` 带 `modelId` + `aspect` / `resolution` / `count` + `refImageUrls[]`；apimart adapter 写入上游 `image_urls`；`Job.expectedOutputCount` 由 `normalizeJobCreateInput` 权威钳制（Phase A = 1）；结果 Tab 拉 `fetchJobs`；积分展示 `pricePoints` | 多图 `count>1` 待后续；SSE 订阅仍可加强 |
| `VideogenPage` | catalog `modality=video`；caps；四种 mode + 多槽参考；瀑布 **悬停渐进预览**（`previewVideoUrl` + LRU 温缓存 + PreviewGate）；鞋换装换脸 pipeline | 产品页 SSE 仍可选加强；预览 URL 须可缓存且支持 Range（勿用短 TTL 签名当列表字段） |
| Jobs / SSE | 通用排队、进度、成功/失败事件已存在 | 产品页对 SSE 订阅不完整（imagegen 靠切 Tab 轮询 jobs） |

### 1.2 Admin debug（已真实上游）

路径：`POST /admin/models/:id/debug` → `channels/{id}/debug.ts` → `http.ts`（`imageGenerations` / `videoGenerations`）→ 轮询 task（APIMart：`pollApimartTask` / `classifyApimartTask` / 共享 `awaitApimartTaskResult`）。

- 不入队、不扣平台积分；响应截断；密钥不外泄。
- Image：`size`/`resolution`/`seed` 按模型能力构造，**禁止**发明 OpenAI `512x512` 列表。
- Video：`size`=aspect、`resolution`、`duration`、`generate_audio`/`audio`；Seedance 2.5 / Wan 能力表已在 shared presets。

### 1.3 Adapter / Registry / Stub

```
createJob → assertJobRoute → reserve → enqueue(providerKey=channelId|null)
worker processJob → providers.get(providerKey)
  · null key     → StubProvider（占位图，CI / 无模型遗留路径）
  · explicit key → assertRoutable / assertChannelLive → adapter.execute
```

| Channel | `adapter.execute` |
|---|---|
| `apimart` | **Phase A 已开** image + video（text 仍 throw） |
| `qixing` / `deepseek` | 仍 throw（Phase C） |

因此：

- **Imagegen / Videogen + 可路由 `modelId`（apimart）**：worker 真调上游 → ObjectStore → job outputs。
- **无 modelId**：仍可能 Stub（产品 UI 已禁止无模型提交）。
- **显式 providerKey 不可路由**：失败，禁止 Stub 假成功。

### 1.4 GitNexus 备注

实现前已 `analyze --index-only`。`createApimartAdapter` impact = **HIGH**（`buildChannelAdapters` → app/worker）；`processJob` / `pollApimartTask` LOW；页面组件经 registry 动态 import → UNKNOWN（已用文本确认 `registry/index.ts`）。

---

## 2. 目标架构（Target）

端到端（薄客户端，零信任）：

```
[Product UI]
  GET  /api/v0/catalog/models?modality=image|video   ← 仅 routable
  选模型 → 读 capabilities → UI 控件（aspect/resolution/duration/audio）
  POST /api/v0/jobs  + Idempotency-Key
       input: { modelId, prompt, …wire 友好字段 }
        │
        ▼
[JobService.create]
  assertJobRoute(modelId) → providerKey = channelId
  quoteChannel → reserveQuota → insert jobs → BullMQ enqueue
        │
        ▼
[Worker processJob]
  Redis live status/progress + SSE
  providers.get(providerKey).execute
    → ChannelService 再 assertRoutable
    → channels/{channel}/adapter.execute
         resolveRuntime (baseUrl, apiKey, proxyUrl)
         resolveExecuteModel → modelKey + capabilities
         resolveImageWireParams / resolveVideoWireParams
         http.imageGenerations | videoGenerations
         awaitApimartTaskResult（与 debug 共用）
         解析结果 URL → ObjectStore.put → JobOutput{objectKey,url,kind}
  wallet.commit | rollback
  SSE JobSucceeded | JobFailed
        │
        ▼
[UI] 结果 Tab / Jobs 页 / SSE：展示 signed URL（过期后重拉 list/detail）
```

硬边界（FAIL）：

1. Web **永不**直接打上游；无密钥、无代理传输。
2. 渠道源站只经 `OutboundClient`（`channels/*/http.ts`、人像入库、调试、连通性）。结果文件 URL 只经 `InboundClient`。生成代码不得接收代理 URL。
3. 显式 `providerKey` + 不可路由 → **失败**，禁止 Stub 假成功。
4. Catalog / 选择器只吃 API；禁止 Shore 静态列表或 admin 本地缓存当真源。

---

## 3. Capability-driven 参数

权威类型：`ImageModelCapabilities` / `VideoModelCapabilities`（`@vertexidea/shared`）。  
映射函数（UI 与 adapter **共用**，禁止各写一套）：

| Helper | 用途 |
|---|---|
| `parseImageCapabilities` / `parseVideoCapabilities` | catalog `capabilities` → 类型表 |
| `resolveImageWireParams` | UI aspect/resolution/size → upstream `size` / `resolution`（`sizeWire`） |
| `resolveVideoWireParams` | aspect/resolution/duration/generateAudio → wire |
| `defaultImage*` / `defaultVideo*` / `videoDurationOptions` | 默认值与控件选项 |

### Job input 约定（产品）

```ts
// imagegen / creative — 权威形状见 shared parseCreativeImagegenJobInput
{
  modelId: string
  prompt: string
  aspect?: string
  resolution?: string
  size?: string
  seed?: number
  count?: number           // 创意生图 1–4；adapter 传 n 并持久化多张
  refImageUrls?: string[]  // 参考图；create + adapter 按模型 maxInputImages 封顶（未知 → 1）
}

// videogen（鞋换装换脸 pipeline — 权威形状见 shared parseVideogenJobInput）
{
  mode: 'shoe' | 'shoe_face' | 'shoe_apparel' | 'shoe_apparel_face'
  modelId: string
  shoeImageUrls: string[]      // ≥1
  apparelImageUrls?: string[]  // mode 含服装时 ≥1
  faceImageUrls?: string[]     // mode 含人脸时 ≥1
  videoUrl: string
  userPrompt?: string          // 可选；进 Gemini user「用户需求」
  aspect?: string
  resolution?: string
  duration?: number            // 秒；-1 仅当 caps.durationAuto
  generateAudio?: boolean
}
```

动态 `@图片N` / `@视频N` 与 i2v 绑定细节：[videogen-shoe-swap.md](./videogen-shoe-swap.md)。

去掉产品侧的 `model: 'economy'|'standard'|'premium'` 伪档位；成本以 catalog `pricePoints` + `PricingService` 为准。

---

## 4. 分阶段计划（Phased）

### Phase A — 解锁 apimart live execute（image + video） ✅

1. `channels/apimart/adapter.ts`：image/video `execute`（text 仍 throw）。
2. `awaitApimartTaskResult` + `extractMediaUrls` 供 debug 与 adapter 共用。
3. 结果 URL → ObjectStore.put → `ProviderOutput`；Memory 跨进程时 `url` 保留上游 http(s)。
4. `count>1`：Phase A 强制 `n=1`。
5. qixing/deepseek execute 仍 throw。

### Phase B — 产品 UI 绑 catalog + caps ✅

- Imagegen：catalog + caps；无模型禁用提交；`pricePoints` 展示。
- Videogen：`fetchCatalogModels(..., 'video')`；caps 驱动控件；强制 `modelId`；去掉伪档位。

### Phase C — qixing 对等 ❌ 未做

- `qixing/adapter.execute`：图 + 视频（Kling 等多路径按 modelKey/caps）。
- 复用 qixing `debug.ts` poll；`sizeWire: 'ratio'`。

### 明确 Out of scope

| 项 | 说明 |
|---|---|
| Draft / 草稿模式 | 本地未提交权威状态 |
| 按时长/分辨率矩阵计价 | 仍 `per_call` |
| deepseek 图/视频 | 模态不在该通道 |
| Web 直连上游 / 客户端密钥 | 永久禁止 |
| 复活 MSW 作产品 happy path | 禁止 |

---

## 5. Acceptance / FAIL 条件

对齐 `CHANNELS.md` + 薄客户端（同设计原文 §5）。

Phase 完成定义：

- **A** ✅：apimart + 可路由 image/video `modelId` → 真实 outputs；关闭通道 → job fail。
- **B** ✅：videogen 与 imagegen 均 catalog+caps；无模型不可提交；无「无 modelId Stub 假片」。
- **C** ❌：qixing 同等行为与验收。

---

## 6. 预期改动文件（落地）

### Phase A（已落）

| 路径 | 变更 |
|---|---|
| `apps/api/.../apimart/adapter.ts` | image/video execute + ObjectStore |
| `apps/api/.../apimart/http.ts` | `awaitApimartTaskResult`；poll `onPoll` |
| `apps/api/.../apimart/debug.ts` | 改用共享 await |
| `apps/api/.../debug-shared.ts` | `extractMediaUrls` |
| `apps/api/.../channel-service.ts` | `resolveExecuteModel` |
| `apps/api/.../providers/registry.ts` | `buildChannelAdapters` 注入 objects/model |
| `apps/api/src/app.ts` / `workers/entry.worker.ts` | 接线 |

### Phase B（已落）

| 路径 | 变更 |
|---|---|
| `apps/web/.../videogen/VideogenPage.tsx` | catalog + caps；去伪档位 |
| `apps/web/.../videogen/videogen.module.css` | chipOn |
| `apps/web/.../imagegen/ImagegenPage.tsx` | pricePoints；无模型禁用提交 |

### Phase C（剩余）

| 路径 | 变更 |
|---|---|
| `apps/api/.../qixing/adapter.ts` | live execute |
| `apps/api/.../qixing/http.ts` / `debug.ts` | 共享 poll / 视频路径 |

---

## 7. 冒烟建议

1. Admin：apimart 开通道 + 配密钥（需出境）；确认 catalog 出现 image/video 模型。
2. **Imagegen / creative**：选模型 → 按 `maxInputImages` 多选参考图 → 提交 → Jobs/结果 Tab 出现真实图（非 Stub PNG）；超上限 create 拒。
3. **Videogen / Seedance 2.5**：选 `Seedance 2.5` → 设 duration/aspect/resolution/开声音 → 提交 → 视频 output。
4. 关通道或关模型 → createJob 拒或 worker fail（不 Stub）。
5. 重启 **API + worker** 后测；Vite 可不动。
