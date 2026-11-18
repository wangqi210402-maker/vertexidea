# Object storage

Status: **required** for FE–BE cutover. Image/video bytes live in **S3-compatible object storage** (Aliyun OSS, or MinIO locally). Postgres holds metadata + logical `object_key`.

## Role

| Concern | Owner |
|---|---|
| Bytes (PNG/JPEG/MP4/…) | OSS / MinIO (private bucket) |
| Metadata | `assets`, `job_outputs` rows |
| Display URL | Browser loads OSS directly. Tenant objects use a short-lived **signed GET**. Catalog images under `aicgy/image/` use a stable URL (below) |
| Upload | Browser **presigned PUT** to OSS (API only mints URL); optional same-origin PUT proxy on CORS failure |
| Credentials | API/worker env only — never web / `VITE_*` |

### Hard rule (display)

```
tenant:  API signs GET → browser GETs OSS
catalog: API returns a stable URL → browser GETs OSS
```

Image bytes must **not** transit `apps/api` for display. No “OSS → server → webpage” proxy for `<img>`.

### Product preview contract

Product UX (jobs, assets, task-center batch cards, workbench results) must preview **only** from stored object keys that `apps/api` has signed. Upstream temp URLs and local draft blobs are not product result previews.

| Path | Behavior |
|---|---|
| **Write — user upload** | Browser presign PUT → object lands in store → API persists `objectKey` (assets / attachments). |
| **Write — upstream result** | Worker downloads media **by API** (channel HTTP), `put`s bytes to object store, writes `job_outputs` (`objectKey` / optional `thumbObjectKey`). |
| **Read — list/detail** | API signs `objectKey` / `thumbObjectKey` on the DTO; browser renders those signed URLs only (`<img>` / `<video>` → OSS). |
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
| URL | 7-day window-aligned signature (`ResponseCacheControl: private, max-age=604800`). Unsigned `{TEMPLATE_MEDIA_PUBLIC_BASE}/{objectKey}` only when `CATALOG_MEDIA_PUBLIC=true` | Signed GET. TTL is `SIGNED_URL_TTL_SEC` (default 900s) |
| Object headers | Private. Do not require `public-read`. The windowed GET sets `Cache-Control: private, max-age=604800` | Private. No public ACL |
| Stored template media | Rows may still hold the unsigned base URL. The read path signs `templates/video/…` with the same 7-day window. It does not rewrite the row | Unchanged |
| Browser | Pin the signed URL by object key until 60s before it expires. The browser HTTP cache holds the bytes for that URL. A list refetch checks catalog state and must not change `<img src>` while the pin is fresh. A failed load drops the pin | Same pin. A failed load drops the pin |

The 45s Redis hot-read keeps a list DTO fresh. It is not the image-byte cache. See `docs/architecture/read-cache.md`.

Tenant buckets stay private. A cold load mints a new tenant signature. The browser pin, not the hot entry, is what keeps that image URL stable until the signature is about to expire.

## Aliyun OSS

Current bucket is `dddidea` in `oss-cn-chengdu`. Credentials live only in `deploy/.env` (`S3_ACCESS_KEY` / `S3_SECRET_KEY`).

| | App `S3_*` |
|---|---|
| API endpoint | `S3_ENDPOINT` = `https://oss-cn-chengdu.aliyuncs.com` |
| Browser signed URLs | `S3_PUBLIC_ENDPOINT` = `https://dd.sghl.top`. Do not put the bucket name in the endpoint |
| Bucket | `S3_BUCKET=dddidea` |
| Region | `S3_REGION=oss-cn-chengdu` |
| Prefix | `S3_OBJECT_PREFIX` empty (dedicated bucket) |
| virtual-hosted | `S3_FORCE_PATH_STYLE=false` |

`S3_REQUIRED=true`. An `aliyuncs.com` endpoint also refuses `CreateBucket` and refuses the in-memory fallback.

Custom domain `dd.sghl.top` is bound and serves a Let's Encrypt certificate (expires 2027-02-16). Signed browser URLs use that host. Server reads and writes stay on `oss-cn-chengdu.aliyuncs.com`.

### Bucket CORS

Browser display (`<img>`) and **catalog zip download** both hit signed OSS URLs directly — bytes must **not** transit `apps/api`. The SPA CSP must allow `connect-src` to HTTPS object storage (not only `'self'`), and the bucket needs CORS for Vertexidea web Origins (`GET` / `HEAD` / `PUT`).

Apply / merge with the ops script (idempotent; merges into existing rules):

```bash
# optional: S3_CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,https://app.example.com
pnpm --filter @vertexidea/api ensure:tos-cors
```

Default Origins when `S3_CORS_ORIGINS` is unset:

- `http://localhost:5173`
- `http://127.0.0.1:5173`

### Video playback note

Signed GET uses `https://dd.sghl.top`. The certificate is Let's Encrypt. The host timer `vertexidea-oss-cert.timer` runs `deploy/oss-cert-renew.mjs` and rebinds the domain when fewer than 30 days remain. State and the Aliyun key stay in `/var/lib/vertexidea/oss-cert`, outside `deploy/.env`.

## Local MinIO (optional)

```bash
docker compose -f deploy/docker-compose.yml up -d postgres redis
docker compose -f deploy/docker-compose.yml --profile object up -d minio
```

If MinIO is unreachable and the endpoint is **not** OSS / `S3_REQUIRED`, API/worker may fall back to `MemoryObjectStore` (dev only).

`S3_MEMORY=true` forces the in-memory store (unit tests).

## Smoke

```bash
# with deploy/.env loaded:
pnpm --filter @vertexidea/api smoke:tos
```

## Upload API

- `POST /api/v0/uploads/presign` → `{ key, putUrl, headers }` (auth)
- `PUT /api/v0/uploads/put?key=` → proxy body to store (auth + tenant key ACL; **upload fallback only**)
- `POST /api/v0/assets` with `objectKey` after direct PUT (no data-URL required)
