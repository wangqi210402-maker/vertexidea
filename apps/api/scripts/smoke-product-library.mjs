/**
 * Smoke: product library main path against running API (no acceptance PASS claim).
 * Usage: node --env-file=../../deploy/.env ./scripts/smoke-product-library.mjs
 */
import { randomUUID } from 'node:crypto'

const API = process.env.SMOKE_API_BASE || 'http://127.0.0.1:3001'
const PHONE = process.env.SMOKE_PHONE || '123@123.com'
const PASSWORD = process.env.SMOKE_PASSWORD || '123456'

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
    /* binary / plain */
  }
  return { res, text, json }
}

async function main() {
  console.log('smoke-product-library: start', { API })

  const login = await api('/api/v0/auth/login', {
    method: 'POST',
    body: { phone: PHONE, password: PASSWORD },
  })
  assert(login.res.ok && login.json?.ok, `login failed: ${login.text}`)
  const token = login.json.data.token
  console.log('✓ login')

  const brandName = `E2E品牌-${Date.now().toString(36)}`
  const cat = await api('/api/v0/product-categories', {
    method: 'POST',
    token,
    idem: randomUUID(),
    body: { name: brandName },
  })
  assert(cat.res.ok && cat.json?.ok, `create category failed: ${cat.text}`)
  const categoryId = cat.json.data.id
  console.log('✓ create category', brandName)

  const cats = await api('/api/v0/product-categories', { token })
  assert(
    cats.res.ok &&
      cats.json?.data?.items?.some((c) => c.id === categoryId),
    'category not listed',
  )
  console.log('✓ list categories')

  async function uploadPng(label) {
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
    const { key, putUrl, headers } = presign.json.data
    const putHeaders = { ...(headers || {}), 'Content-Type': 'image/png' }
    let putRes = await fetch(putUrl, {
      method: 'PUT',
      headers: putHeaders,
      body: TINY_PNG,
    })
    if (!putRes.ok) {
      // Same-origin proxy fallback (CORS / memory store)
      const proxy = await api(
        `/api/v0/uploads/put?key=${encodeURIComponent(key)}`,
        {
          method: 'PUT',
          token,
          body: TINY_PNG,
          raw: { contentType: 'image/png' },
        },
      )
      assert(proxy.res.ok, `upload put failed: ${putRes.status} / ${proxy.text}`)
    }
    return key
  }

  const key1 = await uploadPng('hero')
  const key2 = await uploadPng('side')
  console.log('✓ presign + put ×2')

  const sku = `E2E-${Date.now().toString(36).toUpperCase()}`
  const created = await api('/api/v0/products', {
    method: 'POST',
    token,
    idem: randomUUID(),
    body: {
      name: sku,
      sku,
      category: brandName,
      tags: ['e2e'],
      assets: [
        {
          objectKey: key1,
          label: '主图',
          angle: 'hero',
          isPrimary: true,
          sortOrder: 0,
        },
        {
          objectKey: key2,
          label: '侧面',
          angle: 'side',
          isPrimary: false,
          sortOrder: 1,
        },
      ],
    },
  })
  assert(created.res.ok && created.json?.ok, `create product failed: ${created.text}`)
  const product = created.json.data
  assert(product.assets?.length === 2, 'expected 2 assets')
  assert(product.assetCount === 2, 'assetCount mismatch')
  console.log('✓ create product with assets', product.id)

  const listed = await api(
    `/api/v0/products?category=${encodeURIComponent(brandName)}&pageSize=50`,
    { token },
  )
  assert(
    listed.res.ok &&
      listed.json?.data?.items?.some((p) => p.id === product.id),
    'product not in filtered list',
  )
  console.log('✓ list products filtered by brand')

  const key3 = await uploadPng('detail')
  const added = await api(`/api/v0/products/${product.id}/assets`, {
    method: 'POST',
    token,
    idem: randomUUID(),
    body: {
      assets: [
        {
          objectKey: key3,
          label: '细节',
          angle: 'detail',
          isPrimary: false,
          sortOrder: 2,
        },
      ],
    },
  })
  assert(added.res.ok && added.json?.data?.assets?.length === 3, `add asset: ${added.text}`)
  console.log('✓ append asset')

  const side = added.json.data.assets.find((a) => a.label === '侧面')
  assert(side, 'side asset missing')
  const renamed = await api(
    `/api/v0/products/${product.id}/assets/${side.id}`,
    {
      method: 'PATCH',
      token,
      body: { label: '侧面-改名' },
    },
  )
  assert(
    renamed.res.ok &&
      renamed.json?.data?.assets?.some((a) => a.label === '侧面-改名'),
    `rename: ${renamed.text}`,
  )
  console.log('✓ rename asset')

  const detail = renamed.json.data.assets.find((a) => a.label === '细节')
  const primary = await api(
    `/api/v0/products/${product.id}/assets/${detail.id}`,
    {
      method: 'PATCH',
      token,
      body: { isPrimary: true },
    },
  )
  assert(
    primary.res.ok &&
      primary.json?.data?.assets?.find((a) => a.id === detail.id)?.isPrimary ===
        true,
    `set primary: ${primary.text}`,
  )
  console.log('✓ set primary')

  const hero = primary.json.data.assets.find((a) => a.label === '主图')
  const deletedAsset = await api(
    `/api/v0/products/${product.id}/assets/${hero.id}`,
    {
      method: 'DELETE',
      token,
      idem: randomUUID(),
    },
  )
  assert(
    deletedAsset.res.ok && deletedAsset.json?.data?.assets?.length === 2,
    `delete asset: ${deletedAsset.text}`,
  )
  console.log('✓ delete asset')

  const exportKey = deletedAsset.json.data.assets[0].objectKey
  const dl = await api('/api/v0/exports/download', {
    method: 'POST',
    token,
    body: { objectKey: exportKey, filename: 'e2e.png' },
  })
  assert(dl.res.ok && dl.res.headers.get('content-type')?.includes('image'), `export: ${dl.text.slice(0, 200)}`)
  assert(Number(dl.res.headers.get('content-length') || dl.text.length) > 0, 'export empty')
  console.log('✓ export download bytes')

  const wiped = await api('/api/v0/products', {
    method: 'DELETE',
    token,
    idem: randomUUID(),
    body: { ids: [product.id] },
  })
  assert(
    wiped.res.ok && wiped.json?.data?.deleted?.includes(product.id),
    `delete product: ${wiped.text}`,
  )
  console.log('✓ delete product')

  const delCat = await api(`/api/v0/product-categories/${categoryId}`, {
    method: 'DELETE',
    token,
    idem: randomUUID(),
  })
  assert(delCat.res.ok, `delete category: ${delCat.text}`)
  console.log('✓ delete category')

  console.log('smoke-product-library: DONE')
}

main().catch((err) => {
  console.error('smoke-product-library FAILED', err)
  process.exit(1)
})
