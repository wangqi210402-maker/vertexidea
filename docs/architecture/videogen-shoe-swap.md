# Videogen shoe-swap pipeline (换鞋 / 换装 / 换脸)

**Phase:** reverse (Gemini multimodal) → Wan/Seedance multimodal render. System prompts live in code — **no skill / multi-turn agent**.

Related: [image-video-upstream.md](./image-video-upstream.md) · [effectgen-pipeline.md](./effectgen-pipeline.md)

## Authority

| Stage | Who | What |
|---|---|---|
| Create | `JobService.create` | `parseVideogenJobInput` — mode-aware required slots; `userPrompt` optional. Debit + enqueue. **No Gemini.** |
| Worker | `job.processor` → `getPipeline('generate', 'videogen')` | Bind refs → Gemini reverse → apimart `videoGenerations` with same ordered media |

Do **not** fold this into the generic ProviderPort T2V path — orchestration is multi-stage.

## Modes

| mode | Required (≥1 each) |
|---|---|
| `shoe` | shoes + reference video |
| `shoe_face` | shoes + face + video |
| `shoe_apparel` | shoes + apparel + video |
| `shoe_apparel_face` | shoes + apparel + face + video |

UI prompt box = **optional user needs** (fed into the Gemini **user** message). Empty prompt is allowed.

## Dynamic slots (vs Shore fixed 图1/图2)

Upload order is role groups, then continuous `@图片N`; videos are `@视频N`:

```
鞋图 × Ns  → @图片1 … @图片Ns
衣服 × Na  → continue numbering
人脸 × Nf  → continue
视频 × Nv  → @视频1 …
```

Example (`shoe_apparel_face`, 3 shoe / 2 apparel / 1 face / 1 video):

- `@图片1–3` 鞋子 · `@图片4–5` 衣服 · `@图片6` 人脸 · `@视频1` 参考视频

Runtime: `buildVideogenRefBinding({ mode, shoeUrls, apparelUrls, faceUrls, videoUrls })` →

1. **ordered** `images[]` / `videos[]` (same order for reverse + render)
2. **slotLegend** Chinese table injected into reverse system prompt

Multiple images in one role = multi-angle / detail of **one** target — not multiple shoes/outfits/people.

Expert system prompts (`buildVideogenReverseSystemPrompt`) describe inherit rules per mode; **never hardcode** `@图片1` in the template — numbers come only from `slotLegend`.

## Reverse turn

```
[system] 专家骨架 + 继承规则 +【本次槽位】{slotLegend}
[user]   标注后的全部参考图 + 参考视频 + 时长说明 + 可选【用户需求】
[model]  JSON { name, prompt, needsDialogue, generateAudio }
```

- Gemini-4 (`gemini-4-argon`, same id as Shore `DEFAULT_VIDEO_CLONE_MODEL`): APIMart chat × retries → Qixing `generateContent` once.
- System prompt is Shore `VIDEO_CLONE_REVERSE_SYSTEM_PROMPT` + measured-duration lock, with Shore's fixed `@图片1/@图片2` sentence replaced by this job's `slotLegend` and mode inherit rules (shoe-only does not change clothes or face).
- Images **and** video are sent so the reverse prompt is grounded on real refs. Empty user text omits `【用户需求】`.
- Render uses the reversed prompt (durations normalized to the measured length) + the **same** ordered `reference_image` / `reference_video` lists (apimart body). Soft cap: 8 images / 2 videos with log on truncate.
- Output `duration` is the reference video's real length: nearest integer second, minimum 1. The worker probes the URL with ffprobe; `referenceDurationMs` (client `loadedmetadata`) is used only when that probe fails. It is not a duration picker and is not snapped to 5s or other presets. If the measured length exceeds the selected model's `maxDuration`, it clamps to that maximum only. The composer hides the duration control. Wall `dur:` badges stay display-only.

## Layout

```
packages/shared/src/domain/videogen.ts

apps/api/src/modules/generation/
  videogen-ref-binding.ts
  videogen-understand.ts
  videogen-reverse-parse.ts
  prompts/videogen-reverse.ts
  pipelines/videogen-shoe-swap.ts
  registry.ts                 # module=videogen → videogen_shoe_swap
```

## Channel / FAIL

- Create rejects missing required role groups; closed / non-routable video `modelId` ⇒ no enqueue.
- Worker re-checks reverse model routability; video render this phase is **apimart only** (clear error if selected model is another channel).
- No Stub fake-success for explicit providerKey.
- Public DTOs: no plaintext secrets.

## Template waterfall hover preview

- Contract: `Template.previewVideoUrl` (stable public/CDN path).
- Client: `MediaWall` hover → `PreviewGate` (1 active) + `PreviewMediaCache` LRU (warm pause; idle unload).
- Source pack: `assets/aicgy-templates/video/**/V*.mp4` (+ `V*.thumb.webp`). Upload with `pnpm upload:video-templates-tos` → logical keys `templates/video/V00x.mp4|.webp` (+ `templates/video/manifest.json`) under `S3_OBJECT_PREFIX`.
- Seed: set `TEMPLATE_MEDIA_PUBLIC_BASE` (see `deploy/.env.example`) so `SEED_ON_BOOT` writes absolute URLs `{base}/templates/video/V00x.*`. Without the base, seed falls back to Vite `/mock/templates/video/vid-XX.*` for local/CI only.
- Transport: progressive MP4 + HTTP Range; upload sets `Cache-Control: public, max-age=31536000, immutable`, `Content-Disposition: inline`, and `ACL: public-read` (default `*.tos-s3-*.volces.com` otherwise forces attachment and breaks `<video>`). Prefer a custom CDN domain on `TEMPLATE_MEDIA_PUBLIC_BASE` when available. CORS must allow the web Origin GET/HEAD (+ Range).
- Do **not** put short-TTL signed URLs in the list DTO — they break HTTP cache keys.

## Out of scope

- Long video >30s chunk batching
- Multi-turn / skill / agent orchestration
- Separate “preview reverse then confirm” UI
- Qixing video execute (see image-video-upstream Phase C)
- HLS/DASH for template hover preview
