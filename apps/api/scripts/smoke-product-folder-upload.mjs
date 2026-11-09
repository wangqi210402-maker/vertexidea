/**
 * Semi-automated folder-batch upload evidence (no browser File picker).
 * Simulates shore/vertexidea folder layout:
 *   BrandRoot / SKU-A / a.png
 *   BrandRoot / SKU-A / b.png
 *   BrandRoot / SKU-B / c.png
 * then creates products via the same API path the SPA queue uses after grouping.
 *
 * Usage (from apps/api):
 *   node --env-file=../../deploy/.env ./scripts/smoke-product-folder-upload.mjs
 */
import { randomUUID } from 'node:crypto'

const API = process.env.SMOKE_API_BASE || 'http://127.0.0.1:3001'
const EMAIL = process.env.SMOKE_EMAIL || '123@123.com'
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
    /* ignore */
  }
  return { res, text, json }
}

/** Mirror web `groupByProductFolder` / `productFolderSku` for evidence without DOM. */
function productFolderSku(relativePath) {
  const parts = relativePath.split(/[/\\]/).filter(Boolean)
  if (parts.length < 3) return null
  return parts[1]?.trim() || null
}

function groupByProductFolder(paths) {
  const map = new Map()
  for (const relativePath of paths) {
    const sku = productFolderSku(relativePath)
    if (!sku) continue
    if (!map.has(sku)) map.set(sku, [])
    map.get(sku).push(relativePath)
  }
  return [...map.entries()].map(([sku, files]) => ({ sku, files }))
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
  assert(presign.res.ok && presign.json?.ok, `presign: ${presign.text}`)
  const { key, putUrl, headers } = presign.json.data
  let put = await fetch(putUrl, {
    method: 'PUT',
    headers: { ...(headers || {}), 'Content-Type': 'image/png' },
    body: TINY_PNG,
  })
  if (!put.ok) {
    const proxy = await api(
      `/api/v0/uploads/put?key=${encodeURIComponent(key)}`,
      {
        method: 'PUT',
        token,
        body: TINY_PNG,
        raw: { contentType: 'image/png' },
      },
    )
    assert(proxy.res.ok, `put failed ${put.status} / ${proxy.text}`)
  }
  return key
}

async function main() {
  console.log('smoke-product-folder-upload: start', { API })

  const fakeTree = [
    'E2E品牌根/FOLDER-SKU-A/front.png',
    'E2E品牌根/FOLDER-SKU-A/side.png',
    'E2E品牌根/FOLDER-SKU-B/hero.png',
    'E2E品牌根/loose.png', // root file — ignored by folder grouping
  ]
  const groups = groupByProductFolder(fakeTree)
  assert(groups.length === 2, `expected 2 SKU folders, got ${groups.length}`)
  assert(groups[0].sku === 'FOLDER-SKU-A' && groups[0].files.length === 2)
  assert(groups[1].sku === 'FOLDER-SKU-B' && groups[1].files.length === 1)
  console.log('✓ folder grouping (Brand/SKU/file)', groups.map((g) => ({
    sku: g.sku,
    n: g.files.length,
  })))

  const login = await api('/api/v0/auth/login', {
    method: 'POST',
    body: { email: EMAIL, password: PASSWORD },
  })
  assert(login.res.ok && login.json?.ok, `login: ${login.text}`)
  const token = login.json.data.token

  const brand = `文件夹上传-${Date.now().toString(36)}`
  const cat = await api('/api/v0/product-categories', {
    method: 'POST',
    token,
    idem: randomUUID(),
    body: { name: brand },
  })
  assert(cat.res.ok, `category: ${cat.text}`)
  console.log('✓ brand', brand)

  const createdIds = []
  for (const group of groups) {
    const keys = []
    for (let i = 0; i < group.files.length; i++) {
      keys.push(await uploadPng(token, `${group.sku}-${i}`))
    }
    const body = {
      name: group.sku,
      sku: group.sku,
      category: brand,
      tags: ['folder-e2e'],
      assets: keys.map((objectKey, i) => ({
        objectKey,
        label: i === 0 ? '主图' : `素材 ${i + 1}`,
        angle: i === 0 ? 'hero' : 'side',
        isPrimary: i === 0,
        sortOrder: i,
      })),
    }
    const created = await api('/api/v0/products', {
      method: 'POST',
      token,
      idem: randomUUID(),
      body,
    })
    assert(created.res.ok && created.json?.ok, `create ${group.sku}: ${created.text}`)
    assert(
      created.json.data.assetCount === keys.length,
      `assetCount for ${group.sku}`,
    )
    createdIds.push(created.json.data.id)
    console.log(`✓ product ${group.sku}`, {
      id: created.json.data.id,
      assets: created.json.data.assetCount,
    })
  }

  const listed = await api(
    `/api/v0/products?category=${encodeURIComponent(brand)}&pageSize=50`,
    { token },
  )
  assert(listed.res.ok, `list: ${listed.text}`)
  const found = listed.json.data.items.filter((p) => createdIds.includes(p.id))
  assert(found.length === 2, `list filter expected 2, got ${found.length}`)
  console.log('✓ list by brand after folder batch', found.map((p) => p.sku))

  await api('/api/v0/products', {
    method: 'DELETE',
    token,
    idem: randomUUID(),
    body: { ids: createdIds },
  })
  await api(`/api/v0/product-categories/${cat.json.data.id}`, {
    method: 'DELETE',
    token,
    idem: randomUUID(),
  })
  console.log('✓ cleanup')
  console.log('smoke-product-folder-upload: DONE')
  console.log(
    'Manual UI: 商品库 → 上传商品 → 选择文件夹 → 选 Brand/SKU/*.jpg 树；观察浮动上传条与列表入库。',
  )
}

main().catch((err) => {
  console.error('smoke-product-folder-upload FAILED', err)
  process.exit(1)
})
