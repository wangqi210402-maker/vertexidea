# Media thumbs (still images + video posters)

## Rule (product)

User-uploaded **still images** and ingested **video outputs** always get a sibling WebP preview (`.thumb.webp`) when the API can generate one.

| Surface | URL field | Helper |
|---|---|---|
| Grid / chip / wall / ordinary preview / hover preview | `thumbUrl` / `coverUrl` / `MediaRef.thumbUrl` | **`displayCompactThumbUrl`** or `mediaThumbUrl` (stills); **video compact UI must use poster `thumbUrl` only** |
| Lightbox enlarge / download / zip / video play | `imageUrl` / `url` / `coverFullUrl` | `displayFullUrl` |
| Job create / upstream full-res inputs | `MediaRef.url` / `imageUrl` / `mediaUrls()` | `displayFullUrl` or raw `url` |

**FAIL:** inventing object paths in the SPA; painting original jpeg/png in compact UI (`displayThumbUrl({ url })` / `thumbUrl \|\| url` / `displayThumbUrl({ imageUrl })` as tile src); using thumb for lightbox/download/job full-res; using original **mp4** as `<img>` src; inventing a second helper family with different names.

**FAIL (compact still):** any still tile / chip / wall / hover strip that falls back to `url` / `imageUrl` when `thumbUrl`/`coverUrl` is missing — show placeholder; API async-ensures `.thumb.webp` via `ThumbEnsureQueue` on `sign-gets` (not sync bulk sharp).

**FAIL (signed pair authority):** opening `ImageLightbox` / `VideoLightbox` with a cold signed URL from `job.input` (or any durable snapshot) without going through `ensureMediaSignPairs` (objectKey → atomic `{ url, thumbUrl }` pair). Compact tile and enlarge for the same objectKey must not use different sign generations.

**FAIL:** treating `job.input` URL strings as UI display authority. Those are create-time / upstream snapshots. UI authority for store-backed media is `objectKey` + `POST /api/v0/media/sign-gets` via `ensureMediaSignPairs` / `useMediaLightbox.openStillByKey` / `openVideoByKey`.

Local `blob:` URLs are upload-dialog drafts only — never result lists or catalog walls.

## Dual-key storage

| Kind | `objectKey` | `thumbObjectKey` |
|---|---|---|
| Still image | Original (png/jpg/…) | Sibling `….thumb.webp` |
| Video (assets / job outputs) | Original `.mp4` / `.webm` / `.mov` (play / download) | Sibling `….thumb.webp` (first-frame poster) |
| Template pack video | `templates/video/{stem}.mp4` | Pack cover `templates/video/{stem}.webp` (**not** `.thumb.webp`) |

- Original → signed as `url` / `imageUrl` / `coverFullUrl`
- Preview → signed as `thumbUrl` / `coverUrl`
- Compact UI **must not** fall back thumb → original for stills — use placeholder; background queue + client re-sign (A11) heal the WebP. **Video compact slots must not** fall back to the mp4 URL inside `<img>`.
- Ingest / worker register paths still sync-ensure the sibling (write authority).
- `POST /api/v0/media/sign-gets` resolves poster via `posterObjectKeyCandidates`: dual-key `.thumb.webp` first, then template pack `{stem}.webp` for `templates/video/*.(mp4|webm|mov)`. For stills with no sibling thumb, it **enqueues** `ThumbEnsureQueue` (bounded async; optional ≤1 sync ensure per request) — never bulk-awaits sharp, never returns the original as `thumbUrl`. SPA must not invent `.webp` paths.

Constants / key helper: `MEDIA_THUMB_MAX_EDGE`, `MEDIA_THUMB_QUALITY`, `thumbObjectKeyFor`, `posterObjectKeyCandidates` in `packages/shared/src/domain/media-thumb.ts`.

## Canonical helpers (do not fork)

| Helper | Package path | Use |
|---|---|---|
| `displayCompactThumbUrl` | `@vertexidea/shared` (`domain/media-thumb`) | **Compact stills only** — `thumbUrl` / `coverUrl`; no original fallback |
| `displayThumbUrl` | same | Legacy / non-compact; may fall back to `url`/`imageUrl` — **not** for tiles |
| `displayFullUrl` | same | Lightbox / download / job input / video play (`imageUrl` / `url` / `coverFullUrl` first) |
| `posterObjectKeyCandidates` | same | API `sign-gets` poster key order (dual-key then template pack cover) |
| `mediaThumbUrl` | `apps/web/.../media-attach/media-ref.ts` | Composer `MediaRef` chip / hover — compact only |
| `mediaUrls` | same | Job payloads — **originals only** |
| `ThumbEnsureQueue` | `apps/api/src/infra/thumb-ensure-queue.ts` | Hot-path async `.thumb.webp` ensure (sign-gets) |
| `ensureMediaSignPairsUntilThumb` | `apps/web/.../media-sign-pair.ts` | A11 bounded re-sign until `thumbUrl` appears |
| `SetMediaChip` | `apps/web/.../media-attach/SetMediaChip.tsx` | 商品替换效果图**套图芯片**：角标张数；悬停 strip **只用**各 member `thumbUrl`；提交 / lightbox 用 member `url` |
| `EffectAttachSelection` | `apps/web/.../composer/effect-attach.ts` | `single` \| `set` — 不往 `MediaRef` 加 set 字段 |

**FAIL (set chip):** 把套图摊成 N 个效果图芯片；strip 塞原图 / mp4；给 `MediaRef` / `MediaAttachSlot` 加 `isSet` / `members` 可选汤。
| `resolveStillImageThumb` / `ensureObjectThumb` | `apps/api/src/infra/image-thumb.ts` | Every still-image **register/ingest** |
| `resolveVideoPosterThumb` / `ensureVideoPosterThumb` | `apps/api/src/infra/video-thumb.ts` | Every video **register/ingest** (ffmpeg → sharp WebP) |

Page agents must call these — do not write `imageUrl \|\| thumbUrl` for ordinary preview, or `thumbUrl \|\| imageUrl` for lightbox. Jobs video thumbs are kind-aware: poster `thumbUrl` only (never mp4 as img).

## API ingest (authority)

Upload bytes (`UploadService` presign/putProxy) do **not** write DB rows. Thumbs / posters are ensured when media is **registered**:

| Path | Still | Video |
|---|---|---|
| `AssetService.create` | `resolveStillImageThumb` | `resolveVideoPosterThumb` |
| `ProductService.create` / `addAssets` | still only | — |
| `ImageSetService.registerScenes` | still only | — |
| `LibraryService` put model slots / garment / scene | still only | — |
| Builtin library seed | still only | — |
| Job output persist (workers) | still outputs | video outputs → poster |

Missing ffmpeg or extract failure → `thumbObjectKey` stays null (job/asset still succeeds; UI shows placeholder).

Client best-effort: `apps/web/src/lib/upload-with-preview.ts` may upload a preview sibling for stills; API still re-resolves so missing client thumbs are filled.

Backfill: `apps/api/scripts/backfill-media-thumbs.ts` (includes `job_outputs kind=video` and video `assets`).

## Signed pair + lightbox entry (web)

| Piece | Path | Role |
|---|---|---|
| `ensureMediaSignPairs` / `getMediaPair` | `apps/web/src/lib/media-sign-pair.ts` | Atomic cache: one `objectKey` → `{ url, thumbUrl, expiresAt }` from `sign-gets` |
| `useMediaLightbox` | `apps/web/src/components/media-lightbox/` | Sole open entry: `openStillByKey` / `openVideoByKey`; mounts `ImageLightbox` / `VideoLightbox` |
| `presentStill` / `presentVideo` | same hook | Only for **API-fresh DTO** URLs (e.g. job output after `fetchJob`) when objectKey is absent — never for `job.input` |

Do not add page-local `signMediaGets` + `setPreview({ url: job.input… })` or thumb-as-enlarge `onError` fallbacks.

## Shared UI

- `MediaWall` — tiles use `thumbUrl` / `thumbObjectKey` only
- `MediaAttachSlot` — chip + hover = `mediaThumbUrl`; jobs keep `MediaRef.url`
- `SetMediaChip` — 商品替换效果图套图芯片：封面 + 角标 N；悬停一行多列 strip **只用** member `thumbUrl`；job / lightbox 用 member `url`（禁止 strip 塞原图或 mp4）
- `MediaPickerDrawer` — grid tiles = thumb; picked `MediaRef.url` = original
- `ImageLightbox` — enlarge still = original (opened via `useMediaLightbox`, not raw input URLs)
- `VideoLightbox` — play = original mp4 (signed HTTPS `src`, `preload=auto`; never blob-fetch whole file); optional `poster` = thumb WebP
- Jobs grid (`JobThumb`) — video: poster img or empty placeholder; click opens via `useMediaLightbox` (objectKey preferred)
- Jobs detail compare (`JobDetailDialog` / `listEffectgenDetailSlots`) — refs ordered effect→product→…; compact tiles = thumb/poster **WebP only**; lightbox = original. Via `objectKey` + `ensureMediaSignPairsUntilThumb`. Catalog `aicgy/…` allowed on `sign-gets`. If `.thumb.webp` missing, API **queues** ensure; client re-signs — never downgrade tile to original jpeg. **FAIL:** omitting `effectImageUrls`; rejecting `aicgy/`; `thumb || full` / `displayThumbUrl({ url })` painting multi‑MB originals in compact UI.
- `SignedMediaImg` — pass the **already-chosen** URL (thumb for grids, original for lightbox)

**Playback (not HLS):** ingest remuxes MP4 with ffmpeg `+faststart` (`rewriteMp4Faststart` / `maybeRewriteMp4Faststart`) so `moov` precedes `mdat`; browser progressive Range play over TOS (CORS must expose `Accept-Ranges` / `Content-Range` — `ensure:tos-cors`). Backfill: `pnpm --filter @vertexidea/api backfill:video-faststart`.

## Deploy

Worker and API images install `ffmpeg` (`deploy/Dockerfile.worker`, `deploy/Dockerfile.api`) so poster generation and faststart remux work in Hong Kong / compose. Local Windows often already has ffmpeg (tests gate with `skipIf(!ffmpeg)`).

## Templates note

Video templates store `thumbUrl` / `previewVideoUrl` as signed URL strings (not dual object keys). Cover stills should still come from an asset register that produced `thumbObjectKey`; prefer `asset.thumbUrl` when writing `CreateTemplateRequest.thumbUrl`.
