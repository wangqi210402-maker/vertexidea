# Media thumbs (still images)

## Rule (product)

User-uploaded **still images** always get a sibling WebP preview (`.thumb.webp`).

| Surface | URL field | Helper |
|---|---|---|
| Grid / chip / wall / ordinary preview / hover preview | `thumbUrl` / `coverUrl` / `MediaRef.thumbUrl` | `displayThumbUrl` or `mediaThumbUrl` |
| Lightbox enlarge / download / zip | `imageUrl` / `url` / `coverFullUrl` | `displayFullUrl` |
| Job create / upstream full-res inputs | `MediaRef.url` / `imageUrl` / `mediaUrls()` | `displayFullUrl` or raw `url` |

**FAIL:** inventing object paths in the SPA; using original for compact UI when a thumb DTO exists; using thumb for lightbox/download/job full-res; inventing a second helper family with different names.

Local `blob:` URLs are upload-dialog drafts only — never result lists or catalog walls.

## Dual-key storage

- **Original:** `objectKey` → signed as `url` / `imageUrl` / `coverFullUrl`
- **Preview:** `thumbObjectKey` (…`id.thumb.webp`) → signed as `thumbUrl` / `coverUrl`
- Read DTOs may fall back thumb → original when the sibling is missing (legacy rows). Ingest must still try to create the sibling.

Constants / key helper: `MEDIA_THUMB_MAX_EDGE`, `MEDIA_THUMB_QUALITY`, `thumbObjectKeyFor` in `packages/shared/src/domain/media-thumb.ts`.

## Canonical helpers (do not fork)

| Helper | Package path | Use |
|---|---|---|
| `displayThumbUrl` | `@vertexidea/shared` (`domain/media-thumb`) | Any DTO with `thumbUrl` / `coverUrl` / `url` / `imageUrl` |
| `displayFullUrl` | same | Lightbox / download / job input (`imageUrl` / `url` / `coverFullUrl` first) |
| `mediaThumbUrl` | `apps/web/.../media-attach/media-ref.ts` | Composer `MediaRef` chip / hover |
| `mediaUrls` | same | Job payloads — **originals only** |
| `resolveStillImageThumb` / `ensureObjectThumb` | `apps/api/src/infra/image-thumb.ts` | Every still-image **register/ingest** |

Page agents must call these — do not write `imageUrl \|\| thumbUrl` for ordinary preview, or `thumbUrl \|\| imageUrl` for lightbox.

## API ingest (authority)

Upload bytes (`UploadService` presign/putProxy) do **not** write DB rows. Thumbs are ensured when the still is **registered**:

| Path | Must call `resolveStillImageThumb` |
|---|---|
| `AssetService.create` (`kind === 'image'`) | yes |
| `ProductService.create` / `addAssets` | yes |
| `ImageSetService.registerScenes` | yes |
| `LibraryService` put model slots / garment media / scene media | yes |
| Builtin library seed | yes |
| Job output persist (workers) | yes for still outputs |

Client best-effort: `apps/web/src/lib/upload-with-preview.ts` may upload a preview sibling; API still re-resolves so missing client thumbs are filled.

Backfill: `apps/api/scripts/backfill-media-thumbs.ts`.

## Shared UI

- `MediaWall` — tiles use `thumbUrl` / `thumbObjectKey` only
- `MediaAttachSlot` — chip + hover = `mediaThumbUrl`; jobs keep `MediaRef.url`
- `MediaPickerDrawer` — grid tiles = thumb; picked `MediaRef.url` = original
- `ImageLightbox` / `VideoLightbox` — enlarge = original / full media
- `SignedMediaImg` — pass the **already-chosen** URL (thumb for grids, original for lightbox)

## Templates note

Video templates store `thumbUrl` / `previewVideoUrl` as signed URL strings (not dual object keys). Cover stills should still come from an asset register that produced `thumbObjectKey`; prefer `asset.thumbUrl` when writing `CreateTemplateRequest.thumbUrl`.
