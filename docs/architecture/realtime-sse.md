# Realtime SSE

## Endpoints

- `GET /api/v0/jobs/:id/events` — job progress (Bearer required)
- `GET /api/v0/events` — user channel

Resume cursor: `Last-Event-ID` header **or** `lastEventId` query (header wins).

## Fanout

Worker/API publishes to Redis Pub/Sub; each API instance subscribed for open SSE connections writes `text/event-stream` locally.

Event shape: shared `RealtimeEventEnvelope` from `@vertexidea/shared`
(`type`, `jobId?`, `projectId?`, `seq`, `ts`, `payload`). Kinds: `job.progress`,
`job.succeeded`, `job.failed`, `job.chunk`, `heartbeat`.

Heartbeat keepalive: SSE comment every 15s. `X-Accel-Buffering: no`.

## Bounded reconnect catch-up

Per channel (`sse:job:{id}` / `sse:user:{id}`):

| Redis key | Role |
|---|---|
| `{channel}:seq` | Monotonic `INCR` for `seq` (shared across API/worker) |
| `{channel}:buf` | Redis Stream of recent envelopes (`MAXLEN ~ 256`) |
| `{channel}` | Pub/Sub live fanout |

On connect with `Last-Event-ID` / `lastEventId` = N:

1. `XRANGE` the stream; replay envelopes with `seq > N` in order as SSE `id`/`event`/`data` frames.
2. `ready` may include `catchup: "ok" | "partial"` (`partial` = buffer trimmed past N+1 — client treats as soft reset and uses what was replayed).
3. Then subscribe Pub/Sub for live events (skip `seq <= lastSeq`).

Without a resume cursor, no stream replay (live-only after `ready`).
