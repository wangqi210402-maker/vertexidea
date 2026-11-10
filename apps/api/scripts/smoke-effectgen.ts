/**
 * Effectgen backend smoke — contract + pipeline stubs.
 *
 * Default: no HTTP, no upstream (safe offline).
 * Optional: SMOKE_EFFECTGEN_LIVE=1 + TOKEN → POST /api/v0/jobs (skipRecognition).
 *
 * Does NOT write docs/acceptance PASS.
 */
import {
  EFFECT_REAR_SWAP_MODEL_KEY,
  EFFECT_STILL_SWAP_MODEL_KEY,
  parseEffectgenJobInput,
} from '@vertexidea/shared'
import { getPipeline } from '../src/modules/generation/index.js'
import { buildSkipRecognitionPrompt } from '../src/modules/generation/recognition/joint-effect.js'
import {
  EFFECT_REPLACEMENT_PROMPT,
  EFFECT_REAR_REPLACEMENT_PROMPT,
} from '../src/modules/generation/prompts/effect-replacement.js'
import { orderReferenceImageUrls } from '../src/modules/generation/ref-order.js'

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg)
}

async function smokeContract(): Promise<void> {
  console.log('→ parseEffectgenJobInput')
  const parsed = parseEffectgenJobInput({
    feature: 'effect',
    effectImageUrls: ['https://example.com/effect.jpg'],
    productImageUrls: ['https://example.com/product.jpg'],
    resolution: '2K',
  })
  assert(parsed.effectImageUrls.length === 1, 'effect urls')
  assert(parsed.productImageUrls.length === 1, 'product urls')
  assert(parsed.resolution === '2K', 'resolution 2K')

  const parsed4k = parseEffectgenJobInput({
    feature: 'effect',
    effectImageUrls: ['https://example.com/effect.jpg'],
    productImageUrls: ['https://example.com/product.jpg'],
    resolution: '4K',
  })
  assert(parsed4k.resolution === '4K', 'resolution 4K')

  let bootsRejected = false
  try {
    parseEffectgenJobInput({
      feature: 'boots',
      effectImageUrls: [],
      productImageUrls: [],
    })
  } catch {
    // boots may parse shape-light; create rejects enabled path
  }
  try {
    await getPipeline('boots').execute({
      jobId: 'job_smoke',
      orgId: 'org_smoke',
      projectId: 'prj_smoke',
      userId: 'usr_smoke',
      module: 'effectgen',
      feature: 'boots',
      input: {
        feature: 'boots',
        effectImageUrls: ['https://example.com/e.jpg'],
        productImageUrls: ['https://example.com/p.jpg'],
      },
      costPoints: 1,
      onEvent: async () => {},
      objects: {
        probe: async () => {},
        ensureBucket: async () => {},
        put: async () => ({ bucket: 'b', key: 'k' }),
        getObject: async () => ({ body: Buffer.from('{}'), contentType: 'application/json' }),
        getSignedUrl: async () => 'https://example.com/signed',
        presignPut: async ({ key, contentType }) => ({
          key,
          putUrl: 'https://example.com/put',
          headers: { 'Content-Type': contentType },
        }),
      },
      channels: {} as never,
    })
  } catch (err) {
    bootsRejected = err instanceof Error && /尚未启用/.test(err.message)
  }
  assert(bootsRejected, 'boots pipeline must throw not-enabled')

  console.log('→ getPipeline(effect)')
  const effect = getPipeline('effect')
  assert(effect.id === 'reference_swap', 'effect pipeline id')

  console.log('→ skipRecognition prompt inject')
  const skipped = buildSkipRecognitionPrompt(1)
  assert(skipped.prompt.includes('#808080'), 'hex in edit')
  assert(
    skipped.prompt.startsWith(EFFECT_REPLACEMENT_PROMPT.slice(0, 20)),
    'uses EFFECT_REPLACEMENT_PROMPT',
  )
  assert(
    EFFECT_REAR_REPLACEMENT_PROMPT.includes('不提供旧鞋的体积'),
    'rear prompt distinct',
  )

  console.log('→ ref-order')
  const ordered = orderReferenceImageUrls('effect', {
    effectImageUrls: ['e'],
    productImageUrls: ['p1', 'p2'],
    logoImageUrls: ['logo'],
  })
  assert(
    ordered.join(',') === 'e,p1,p2,logo',
    `ref order got ${ordered.join(',')}`,
  )

  assert(
    EFFECT_STILL_SWAP_MODEL_KEY === 'gemini-nano-banana-2.1',
    'still model key',
  )
  assert(
    EFFECT_REAR_SWAP_MODEL_KEY === 'gpt-image-2.5-sunburst',
    'rear model key',
  )

  console.log('✓ contract smoke ok')
}

async function smokeLiveCreate(): Promise<void> {
  if (process.env.SMOKE_EFFECTGEN_LIVE !== '1') {
    console.log('→ live create skipped (set SMOKE_EFFECTGEN_LIVE=1)')
    return
  }
  const base = (process.env.BASE_URL ?? 'http://127.0.0.1:3001').replace(
    /\/$/,
    '',
  )
  const token = process.env.TOKEN
  if (!token) throw new Error('SMOKE_EFFECTGEN_LIVE=1 requires TOKEN')

  const effectUrl =
    process.env.EFFECT_URL ?? 'https://example.com/effect-placeholder.jpg'
  const productUrl =
    process.env.PRODUCT_URL ?? 'https://example.com/product-placeholder.jpg'

  const body = {
    module: 'effectgen',
    feature: 'effect',
    input: {
      effectImageUrls: [effectUrl],
      productImageUrls: [productUrl],
      resolution: '1K',
      skipRecognition: true,
      channelId: 'apimart',
      modelKey: EFFECT_STILL_SWAP_MODEL_KEY,
    },
  }

  console.log(`→ live create POST ${base}/api/v0/jobs`)
  const res = await fetch(`${base}/api/v0/jobs`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'Idempotency-Key': `smoke-effectgen-${Date.now()}`,
    },
    body: JSON.stringify(body),
  })
  const text = await res.text()
  let json: unknown = text
  try {
    json = JSON.parse(text)
  } catch {
    /* keep text */
  }
  if (!res.ok) {
    throw new Error(`live create HTTP ${res.status}: ${text.slice(0, 400)}`)
  }
  const data = (json as { data?: { id?: string; status?: string } })?.data ?? json
  const job = data as { id?: string; status?: string }
  console.log(
    `✓ live create id=${job?.id ?? '?'} status=${job?.status ?? '?'} (worker may still fail without real image URLs / channels)`,
  )
  console.log(
    '  note: create path must not log DeepSeek recognition; check API logs',
  )
}

async function main(): Promise<void> {
  console.log('smoke-effectgen: start (no acceptance PASS claim)')
  await smokeContract()
  await smokeLiveCreate()
  console.log('smoke-effectgen: DONE')
}

main().catch((err) => {
  console.error('smoke-effectgen FAILED', err)
  process.exit(1)
})
