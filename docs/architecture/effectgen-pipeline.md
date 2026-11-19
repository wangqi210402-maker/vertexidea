# Effectgen pipeline (backend)

**Phase:** backend-only module for shoe effect-swap. **Web UI deferred** — no EffectgenPage, workbench card, or Shore UI copy.

## Authority

| Stage | Who | What |
|---|---|---|
| Create | `JobService.create` via `POST /api/v0/jobs` | Validate `EffectgenJobInput`, debit, enqueue. **No recognition.** |
| Worker | `job.processor` → `getPipeline(feature).execute` | DeepSeek joint recognition → prompt inject → APIMart image |

Do **not** fold effectgen into the generic `imagegen` ProviderPort path — orchestration is multi-stage.

## Shore-aligned flow (code truth)

```
Create (debit + enqueue)
  → Worker
    → DeepSeek joint recognition (VIEW=rear|other|uncertain + EDIT_PROMPT)
    → EFFECT_REPLACEMENT_PROMPT / EFFECT_REAR_REPLACEMENT_PROMPT ({{EDIT_PROMPT}} only)
    → if VIEW=rear: GPT 1K (gpt-image-2.5-sunburst) → optional Banana 2K/4K upscale
      else: Banana 2.1 (gemini-nano-banana-2.1) @ target resolution (1K/2K/4K)
    → ObjectStore JobOutput
```

`docs/generation.md` (Shore) sections on **hasHuman** and **qixing argon** are **stale** — not implemented here.

## Layout

```
packages/shared/src/domain/effectgen.ts
packages/shared/src/domain/generation-pipeline.ts

apps/api/src/modules/generation/
  registry.ts
  types.ts
  pipelines/effect.ts
  pipelines/boots.ts          # stub — not enabled
  recognition/joint-effect.ts
  prompts/joint-effect.ts
  prompts/effect-replacement.ts
  ref-order.ts
```

## Features

| feature | Status |
|---|---|
| `effect` | Live pipeline (requires apimart + deepseek channel secrets) |
| `boots` | Stub — create and worker return clear not-enabled error |

## Defaults

- Still / non-rear modelKey: `gemini-nano-banana-2.1` at job resolution (`1K` / `2K` / `4K`)
- Rear modelKey: `gpt-image-2.5-sunburst` (always 1K), then Banana 2.1 upscale when target is `2K` or `4K`
- Channel: `apimart` for images; `deepseek` for recognition only
- Recognition request uses `deepseek-flash` at its maximum output (384K tokens), `reasoning_effort=max`, thinking enabled, and image `detail=original`. The app does not send a lower `max_tokens` or `temperature`.
- Input flag `skipRecognition: true` skips DeepSeek (dev/smoke; fixed EDIT_PROMPT)
- Input flag `forceView: "rear" | "other"` switches rear vs Banana branch for tests
- Optional `userPrompt` (alias `prompt`) is injected into DeepSeek joint recognition as 【用户补充需求】; omit / blank keeps the default replace flow

## Channel / security

- Secrets only via channel runtime (`resolveRuntime`). Origin calls use `outbound`; result-file URLs use `inbound`.
- Create and worker re-check routability (`assertRoutable` / `assertChannelLive`)
- Public DTOs: no plaintext secrets

## Smoke

```bash
# Contract / unit-level (no live upstream)
pnpm exec tsx apps/api/scripts/smoke-effectgen.ts

# Optional live create (requires API + auth + channels); does not claim acceptance PASS
SMOKE_EFFECTGEN_LIVE=1 BASE_URL=http://127.0.0.1:3001 TOKEN=... pnpm exec tsx apps/api/scripts/smoke-effectgen.ts
```

## Out of scope (this phase)

- Web module / EffectgenPage / workbench registry
- Full boots shaft-height pipeline
- Acceptance record PASS (do not write false PASS)
