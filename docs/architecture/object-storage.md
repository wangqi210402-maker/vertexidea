# Object storage

Status: **required** for FE–BE cutover. Image/video bytes live in object storage; Postgres holds metadata + `object_key`.

## Role

| Concern | Owner |
|---|---|
| Bytes (PNG/JPEG/MP4/…) | MinIO (dev) / S3-compatible (prod) |
| Metadata | `assets`, `job_outputs` rows |
| Display URL | Short-lived **signed GET** issued by `apps/api` |
| Credentials | API/worker env only — never web / VITE_* |

## Keys

- Assets: `{orgId}/{projectId}/assets/{assetId}`
- Job outputs: `{orgId}/{projectId}/jobs/{jobId}/{outputId}.png`

Buckets are private. DTO `url` is always a signed URL (TTL via `SIGNED_URL_TTL_SEC`, default 900s). Clients re-fetch list/detail when URLs expire.

## Local

```bash
docker compose -f deploy/docker-compose.yml up -d postgres redis
# when Docker can pull MinIO:
docker compose -f deploy/docker-compose.yml --profile object up -d minio
```

If MinIO is unreachable, API/worker fall back to `MemoryObjectStore` (dev only) and persist a `data:` display URL on `job_outputs.url` so the SPA can still render thumbs across processes.

StubProvider writes placeholder PNG so job results resolve without real model vendors.

`S3_MEMORY=true` forces the in-memory store.
