# Object storage

Status: **required** for FE–BE cutover. Image/video bytes live in **S3-compatible object storage** (Volcengine TOS in shared-bucket mode, or MinIO locally). Postgres holds metadata + logical `object_key`.

## Role

| Concern | Owner |
|---|---|
| Bytes (PNG/JPEG/MP4/…) | TOS / MinIO (private bucket) |
| Metadata | `assets`, `job_outputs` rows |
| Display URL | Browser loads TOS/CDN directly. Tenant objects use a short-lived **signed GET**. Catalog images under `aicgy/image/` use a stable URL (below) |
| Upload | Browser **presigned PUT** to TOS (API only mints URL); optional same-origin PUT proxy on CORS failure |
| Credentials | API/worker env only — never web / `VITE_*` |

### Hard rule (display)

```
tenant:  API signs GET → browser GETs TOS/CDN
catalog: API returns a stable URL → browser GETs TOS/CDN
```

Image bytes must **not** transit `apps/api` for display. No “TOS → server → webpage” proxy for `<img>`.

### Product preview contract

Product UX (jobs, assets, task-center batch cards, workbench results) must preview **only** from stored object keys that `apps/api` has signed. Upstream temp URLs and local draft blobs are not product result previews.

| Path | Behavior |
|---|---|
| **Write — user upload** | Browser presign PUT → object lands in store → API persists `objectKey` (assets / attachments). |
| **Write — upstream result** | Worker downloads media **by API** (channel HTTP), `put`s bytes to object store, writes `job_outputs` (`objectKey` / optional `thumbObjectKey`). |
| **Read — list/detail** | API signs `objectKey` / `thumbObjectKey` on the DTO; browser renders those signed URLs only (`<img>` / `<video>` → TOS/CDN). |
| **Batch task-center** | One cell per **unit** (child job). Preview comes only from that unit’s `job_outputs`. Parent flattened `outputs` must **not** invent extra cells. |
| **Upload-dialog blob** | Local `blob:` / File drafts in upload dialogs are input UX only — not product result previews. |
| **Admin channel debug** | Debug panels may show raw upstream responses for diagnosis — **debug only**, not product preview. |

#### Batch card verification checklist

For a single batch card, verify end-to-end:

1. **DB:** count child jobs + `job_outputs` rows per child.
2. **`GET /api/v0/jobs`:** `units.length` equals children; preview fields come from `units[].outputs`; parent-level flattened `outputs` do not grow the cell count.
3. **UI:** thumb DOM node count equals `units`; `<img>` count equals units that have outputs; image URLs are object-store signed URLs, not upstream temps.
4. **Degraded:** signing failure or missing `objectKey` ⇒ no image; show queued / running / failed state instead.

## Keys

Logical (DB):

- Assets: `{orgId}/{projectId}/assets/{id}.ext`
- Job outputs: `{orgId}/{projectId}/jobs/{jobId}/{outputId}.png`

Physical (bucket): `{S3_OBJECT_PREFIX}/{logicalKey}` when prefix is set (shared shore bucket).

### Catalog images and tenant objects

| | Catalog `aicgy/image/…` | Tenant `{orgId}/{projectId}/…` |
|---|---|---|
| What | Product-set covers, scene thumbs, full scene images, and any system cover stored in that public pack | Job outputs, assets, user image sets, workbench thumbs |
| URL | `{TEMPLATE_MEDIA_PUBLIC_BASE}/{objectKey}` with no `X-Amz-*`, when that base is set and `CATALOG_MEDIA_PUBLIC` is not `false` | Signed GET. TTL is `SIGNED_URL_TTL_SEC` (default 900s) |
| Object headers | `Cache-Control: public, max-age=31536000, immutable`, `Content-Disposition: inline`, and `public-read` **only** on this prefix. `apps/api/scripts/upload-aicgy-templates-to-tos.mjs` writes them on upload and stamps objects already in the bucket | Private. No public ACL |
| If the bucket refuses public ACL | Do not fall back to a 15-minute signature. Set `CATALOG_MEDIA_PUBLIC=false`. The API signs one 7-day URL per object, with the signing time aligned to that window, and `ResponseCacheControl: private, max-age=604800` | Unchanged |
| Browser | Use the URL as returned. Do not pin it | Pin the signed URL in `localStorage` until 60s before it expires. A list refetch must not change `<img src>` while the pin is fresh. A failed load drops the pin |

The 45s Redis hot-read keeps a list DTO fresh. It is not the image-byte cache. See `docs/architecture/read-cache.md`.

Tenant buckets stay private. A cold load mints a new tenant signature. The browser pin, not the hot entry, is what keeps that image URL stable until the signature is about to expire.

## Shared TOS bucket (shore)

Vertexidea can share shore’s bucket (e.g. `shore-storage`) with an isolated prefix:

| TOS_* (ops) | App `S3_*` |
|---|---|
| `TOS_ENDPOINT` | `S3_ENDPOINT` = `https://tos-s3-cn-beijing.volces.com` |
| public / CDN | `S3_PUBLIC_ENDPOINT` (region endpoint or **custom domain/CDN**; do not put bucket name in endpoint) |
| `TOS_BUCKET` | `S3_BUCKET` (same as shore) |
| `TOS_ACCESS_KEY_ID` | `S3_ACCESS_KEY` |
| `TOS_SECRET_ACCESS_KEY` | `S3_SECRET_KEY` |
| `TOS_REGION` | `S3_REGION=cn-beijing` |
| `TOS_OBJECT_PREFIX` | `S3_OBJECT_PREFIX=vertexidea/dev` (shore uses e.g. `dev/local`) |
| virtual-hosted | `S3_FORCE_PATH_STYLE=false` |

Also set `S3_REQUIRED=true` (or use a `volces.com` endpoint) so the API **does not** fall back to `MemoryObjectStore`.

### Bucket CORS

Browser display (`<img>`) and **catalog zip download** both hit signed TOS URLs directly — bytes must **not** transit `apps/api`. The SPA CSP must allow `connect-src` to HTTPS object storage (not only `'self'`), and the bucket needs CORS for Vertexidea web Origins (`GET` / `HEAD` / `PUT`, plus shore’s existing Origins).

Apply / merge with the ops script (idempotent; merges into existing rules on shared shore buckets):

```bash
# optional: S3_CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,https://app.example.com
pnpm --filter @vertexidea/api ensure:tos-cors
```

Default Origins when `S3_CORS_ORIGINS` is unset:

- `http://localhost:5173`
- `http://127.0.0.1:5173`

### Video playback note

Default `*.tos-s3-*.volces.com` may force `Content-Disposition: attachment`, which breaks `<video>`. Prefer a **custom domain / CDN** on `S3_PUBLIC_ENDPOINT` for inline video. Images use signed GET either way.

## Local MinIO (optional)

```bash
docker compose -f deploy/docker-compose.yml up -d postgres redis
docker compose -f deploy/docker-compose.yml --profile object up -d minio
```

If MinIO is unreachable and endpoint is **not** TOS / `S3_REQUIRED`, API/worker may fall back to `MemoryObjectStore` (dev only).

`S3_MEMORY=true` forces the in-memory store (unit tests).

## Smoke

```bash
# with TOS env loaded:
pnpm --filter @vertexidea/api smoke:tos
```

## Upload API

- `POST /api/v0/uploads/presign` → `{ key, putUrl, headers }` (auth)
- `PUT /api/v0/uploads/put?key=` → proxy body to store (auth + tenant key ACL; **upload fallback only**)
- `POST /api/v0/assets` with `objectKey` after direct PUT (no data-URL required)
