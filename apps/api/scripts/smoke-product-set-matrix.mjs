/**
 * Smoke: product-set matrix (products × effects) → effectgen jobs + vertex.replace billing.
 *
 * Usage (from apps/api):
 *   node --env-file=../../deploy/.env ./scripts/smoke-product-set-matrix.mjs
 *
 * Does NOT claim docs/acceptance PASS.
 */
import { randomUUID } from 'node:crypto'

const API = process.env.SMOKE_API_BASE || 'http://127.0.0.1:3001'
const PHONE = process.env.SMOKE_PHONE || '123@123.com'
const PASSWORD = process.env.SMOKE_PASSWORD || '123456'
const VERTEX_REPLACE_CODE = 'vertex.replace'
/** When 1, also poll job until terminal (needs worker). */
const WAIT_TERMINAL = process.env.SMOKE_WAIT_TERMINAL === '1'

function countProductSetMatrixJobs(input) {
  if (Array.isArray(input.groups) && input.groups.length > 0) {
    let jobs = 0
    for (const g of input.groups) {
      const pc = Math.max(0, g.productCount)
      const ec = Math.max(0, g.effectCount)
      if (pc >= 1 && ec >= 1) jobs += pc * ec
    }
    return jobs
  }
  return 0
}

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

function assert(cond, msg) {
  if (!cond) throw new Error(msg)
}

async function api(path, { method = 'GET', token, body, idem, raw } = {}) {
  const headers = {}
  if (token) headers.Authorization = `Bearer ${token}`
  if (idem) headers['Idempotency-Key'] = idem
  let payload = body
  if (body && !(body instanceof Buffer) && !raw) {
    headers['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }
  if (raw?.contentType) headers['Content-Type'] = raw.contentType
  const res = await fetch(`${API}${path}`, { method, headers, body: payload })
  const text = await res.text()
  let json = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    /* ignore */
  }
  return { res, text, json }
}

async function uploadPng(token, label) {
  const presign = await api('/api/v0/uploads/presign', {
    method: 'POST',
    token,
    idem: randomUUID(),
    body: {
      kind: 'image',
      contentType: 'image/png',
      contentLength: TINY_PNG.byteLength,
      filename: `${label}.png`,
    },
  })
  assert(presign.res.ok && presign.json?.ok, `presign failed: ${presign.text}`)
  const { key, putUrl, headers: putHeaders } = presign.json.data

  let putOk = false
  try {
    const put = await fetch(putUrl, {
      method: 'PUT',
      headers: { ...putHeaders, 'Content-Type': 'image/png' },
      body: TINY_PNG,
    })
    putOk = put.ok
  } catch {
    putOk = false
  }
  if (!putOk) {
    const proxy = await api(
      `/api/v0/uploads/put?key=${encodeURIComponent(key)}`,
      {
        method: 'PUT',
        token,
        raw: { contentType: 'image/png' },
        body: TINY_PNG,
      },
    )
    assert(proxy.res.ok, `proxy put failed: ${proxy.text}`)
  }
  return key
}

async function waitJob(token, id, timeoutMs = 120_000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const r = await api(`/api/v0/jobs/${id}`, { token })
    assert(r.res.ok && r.json?.ok, `get job failed: ${r.text}`)
    const job = r.json.data
    if (job.status === 'succeeded' || job.status === 'failed' || job.status === 'cancelled') {
      return job
    }
    await new Promise((r) => setTimeout(r, 1500))
  }
  throw new Error(`job ${id} timeout`)
}

async function main() {
  console.log('smoke-product-set-matrix: start', { API })

  const login = await api('/api/v0/auth/login', {
    method: 'POST',
    body: { phone: PHONE, password: PASSWORD },
  })
  assert(login.res.ok && login.json?.ok, `login failed: ${login.text}`)
  const token = login.json.data.token
  const bal0 = login.json.data.user.pointsBalance
  console.log('✓ login', { pointsBalance: bal0 })

  const pricing = await api('/api/v0/catalog/products', { token })
  assert(pricing.res.ok && pricing.json?.ok, `catalog products: ${pricing.text}`)
  const replace = pricing.json.data.items.find((p) => p.code === VERTEX_REPLACE_CODE)
  assert(replace?.points > 0, 'vertex.replace not priced')
  const pointsPer = replace.points
  console.log('✓ vertex.replace points', pointsPer)

  const stamp = Date.now().toString(36)
  const productIds = []
  const productUrls = []
  for (let i = 0; i < 2; i++) {
    const key = await uploadPng(token, `ps-prod-${stamp}-${i}`)
    const created = await api('/api/v0/products', {
      method: 'POST',
      token,
      idem: randomUUID(),
      body: {
        name: `矩阵商品-${stamp}-${i}`,
        sku: `MX-${stamp}-${i}`,
        category: '矩阵验收',
        assets: [
          {
            objectKey: key,
            label: '主图',
            angle: 'other',
            isPrimary: true,
            sortOrder: 0,
          },
        ],
      },
    })
    assert(created.res.ok && created.json?.ok, `create product: ${created.text}`)
    productIds.push(created.json.data.id)
    const detail = await api(`/api/v0/products/${created.json.data.id}`, { token })
    assert(detail.res.ok && detail.json?.ok, `product detail: ${detail.text}`)
    const urls = (detail.json.data.assets ?? [])
      .map((a) => a.url)
      .filter(Boolean)
    assert(urls.length >= 1, 'product needs asset url')
    productUrls.push(urls)
    console.log('✓ product', created.json.data.id)
  }

  const effectUrls = []
  const effectAssetIds = []
  for (let i = 0; i < 2; i++) {
    const key = await uploadPng(token, `ps-fx-${stamp}-${i}`)
    const asset = await api('/api/v0/assets', {
      method: 'POST',
      token,
      idem: randomUUID(),
      body: {
        name: `矩阵效果-${stamp}-${i}`,
        kind: 'image',
        mimeType: 'image/png',
        sizeBytes: TINY_PNG.byteLength,
        objectKey: key,
        tags: ['素材库'],
      },
    })
    assert(asset.res.ok && asset.json?.ok, `create asset: ${asset.text}`)
    effectAssetIds.push(asset.json.data.id)
    assert(asset.json.data.url, 'asset url missing')
    effectUrls.push(asset.json.data.url)
    console.log('✓ effect asset', asset.json.data.id)
  }

  // download path (objectKey)
  const dl = await api('/api/v0/exports/download', {
    method: 'POST',
    token,
    body: {
      objectKey: (
        await api(`/api/v0/products/${productIds[0]}`, { token })
      ).json.data.assets[0].objectKey,
      filename: 'matrix-dl.png',
    },
  })
  assert(dl.res.ok && dl.res.headers.get('content-type')?.includes('image'), `download failed: ${dl.res.status}`)
  console.log('✓ export download (objectKey)')

  const expectedJobs = countProductSetMatrixJobs({
    groups: [{ productCount: 2, effectCount: 2 }],
  })
  assert(expectedJobs === 4, `expected 4 jobs, got ${expectedJobs}`)

  const meBefore = await api('/api/v0/me', { token })
  const beforeBal = meBefore.json.data.pointsBalance

  const items = []
  for (const urls of productUrls) {
    for (const effectUrl of effectUrls) {
      items.push({
        input: {
          feature: 'effect',
          effectImageUrls: [effectUrl],
          productImageUrls: urls,
          resolution: '2K',
          ratio: 'auto',
          skipRecognition: true,
        },
      })
    }
  }
  assert(items.length === 4, `expected 4 items, got ${items.length}`)

  const created = await api('/api/v0/jobs/batches', {
    method: 'POST',
    token,
    idem: randomUUID(),
    body: {
      module: 'effectgen',
      feature: 'effect',
      items,
    },
  })
  assert(
    created.res.ok && created.json?.ok,
    `create batch failed: ${created.text}`,
  )
  const job = created.json.data
  assert(job.role === 'batch', `role want batch got ${job.role}`)
  assert(job.module === 'effectgen', 'module')
  assert(job.feature === 'effect', 'feature')
  assert(
    job.expectedOutputCount === 4,
    `expectedOutputCount want 4 got ${job.expectedOutputCount}`,
  )
  assert(
    Array.isArray(job.units) && job.units.length === 4,
    `units want 4 got ${job.units?.length}`,
  )
  const charged = job.costPoints
  assert(charged === pointsPer * 4, `charged ${charged}`)
  const jobIds = [job.id]
  console.log('✓ matrix create batch', {
    jobId: job.id,
    unitCount: job.units.length,
    charged,
    pointsPer,
  })

  // delete one effect asset (library)
  const delAsset = await api(`/api/v0/assets/${effectAssetIds[1]}`, {
    method: 'DELETE',
    token,
    idem: randomUUID(),
  })
  assert(delAsset.res.ok && delAsset.json?.ok, `delete asset: ${delAsset.text}`)
  console.log('✓ delete effect asset')

  // delete one product
  const delProd = await api('/api/v0/products', {
    method: 'DELETE',
    token,
    idem: randomUUID(),
    body: { ids: [productIds[1]] },
  })
  assert(delProd.res.ok && delProd.json?.ok, `delete product: ${delProd.text}`)
  console.log('✓ delete product')

  if (WAIT_TERMINAL) {
    console.log('→ waiting job terminals (worker required)')
    for (const id of jobIds) {
      const terminal = await waitJob(token, id)
      console.log('  job', id, terminal.status, terminal.errorMessage ?? '')
      if (terminal.status === 'failed') {
        // reserve should roll back for that job
        console.log('  ✓ observed failure path for', id)
      }
    }
    const meAfter = await api('/api/v0/me', { token })
    console.log('✓ balance after terminals', {
      before: beforeBal,
      after: meAfter.json.data.pointsBalance,
    })
  } else {
    console.log('→ skip terminal wait (set SMOKE_WAIT_TERMINAL=1)')
  }

  console.log('smoke-product-set-matrix: DONE', {
    jobs: jobIds.length,
    chargedReserve: charged,
    expected: pointsPer * 4,
  })
}

main().catch((err) => {
  console.error('smoke-product-set-matrix FAILED', err)
  process.exit(1)
})
