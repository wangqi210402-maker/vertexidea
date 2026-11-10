# Object storage

Status: **required** for FE–BE cutover. Image/video bytes live in **S3-compatible object storage** (Volcengine TOS in shared-bucket mode, or MinIO locally). Postgres holds metadata + logical `object_key`.

## Role

| Concern | Owner |
|---|---|
| Bytes (PNG/JPEG/MP4/…) | TOS / MinIO (private bucket) |
| Metadata | `assets`, `job_outputs` rows |
| Display URL | Short-lived **signed GET** issued by `apps/api` — **browser loads TOS/CDN directly** |
| Upload | Browser **presigned PUT** to TOS (API only mints URL); optional same-origin PUT proxy on CORS failure |
| Credentials | API/worker env only — never web / `VITE_*` |

### Hard rule (display)

```
API signs GET → browser GETs TOS/CDN
```

Image bytes must **not** transit `apps/api` for display. No “TOS → server → webpage” proxy for `<img>`.

## Keys

Logical (DB):

- Assets: `{orgId}/{projectId}/assets/{id}.ext`
- Job outputs: `{orgId}/{projectId}/jobs/{jobId}/{outputId}.png`

Physical (bucket): `{S3_OBJECT_PREFIX}/{logicalKey}` when prefix is set (shared shore bucket).

Buckets are private. DTO `url` is a signed GET (TTL via `SIGNED_URL_TTL_SEC`, default 900s). A hot-read hit returns that same signed DTO, so the browser keeps using the URL it already has. The hot entry expires before the signature (`docs/architecture/read-cache.md`). A cold load is what mints a new signature.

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
