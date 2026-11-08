#!/usr/bin/env node
/**
 * Download aicgy.com image/video waterfall scenes, organized by template.
 * Uses local network only (no proxy). Cookie file: scripts/.aicgy-cookie.txt
 *
 * Layout:
 *   assets/aicgy-templates/
 *     image/<group>/<templateId>/...
 *     video/<group>/<templateId>/...
 *     manifest.json
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const OUT = path.join(ROOT, 'assets', 'aicgy-templates')
const COOKIE_FILE = path.join(__dirname, '.aicgy-cookie.txt')
const BASE = 'https://www.aicgy.com'

// Hard-disable proxies for undici/fetch and child tooling.
for (const k of [
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'http_proxy',
  'https_proxy',
  'ALL_PROXY',
  'all_proxy',
  'NO_PROXY',
  'no_proxy',
]) {
  delete process.env[k]
}
process.env.NO_PROXY = '*'
process.env.no_proxy = '*'

const CONCURRENCY = Number(process.env.AICGY_CONCURRENCY || 8)
const ONLY = process.env.AICGY_ONLY || 'all' // all | image | video

function sanitize(name) {
  return String(name || 'unknown')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || 'unknown'
}

function loadCookie() {
  if (!fs.existsSync(COOKIE_FILE)) {
    throw new Error(`Missing cookie file: ${COOKIE_FILE}`)
  }
  return fs.readFileSync(COOKIE_FILE, 'utf8').trim()
}

async function api(cookie, apiPath) {
  const url = apiPath.startsWith('http') ? apiPath : `${BASE}${apiPath}`
  const res = await fetch(url, {
    headers: {
      accept: 'application/json',
      cookie,
      referer: `${BASE}/workspace`,
      'user-agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36',
    },
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`API ${res.status} ${url}: ${text.slice(0, 200)}`)
  }
  return res.json()
}

async function downloadFile(cookie, urlPath, dest, { retries = 3 } = {}) {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0) {
    return { skipped: true, bytes: fs.statSync(dest).size }
  }
  const url = urlPath.startsWith('http') ? urlPath : `${BASE}${urlPath}`
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  const tmp = `${dest}.part`
  let lastErr
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          accept: '*/*',
          cookie,
          referer: `${BASE}/workspace`,
          'user-agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36',
        },
      })
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} for ${url}`)
      }
      const buf = Buffer.from(await res.arrayBuffer())
      fs.writeFileSync(tmp, buf)
      fs.renameSync(tmp, dest)
      return { skipped: false, bytes: buf.length }
    } catch (err) {
      lastErr = err
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp)
      await sleep(400 * attempt)
    }
  }
  throw lastErr
}

async function mapPool(items, limit, worker) {
  let i = 0
  let active = 0
  let done = 0
  const errors = []
  return new Promise((resolve) => {
    const kick = () => {
      while (active < limit && i < items.length) {
        const item = items[i++]
        active++
        Promise.resolve()
          .then(() => worker(item, done))
          .catch((err) => errors.push({ item, err: String(err) }))
          .finally(() => {
            active--
            done++
            if (done % 25 === 0 || done === items.length) {
              process.stdout.write(
                `\r  progress ${done}/${items.length}  errors=${errors.length}   `,
              )
            }
            if (done === items.length) {
              process.stdout.write('\n')
              resolve(errors)
            } else {
              kick()
            }
          })
      }
    }
    if (items.length === 0) resolve(errors)
    else kick()
  })
}

async function downloadImagePack(cookie) {
  console.log('Fetching image scene categories…')
  const { categories } = await api(cookie, '/api/scenes/categories')
  const catalogPath = path.join(OUT, 'image', '_categories.json')
  fs.mkdirSync(path.dirname(catalogPath), { recursive: true })
  fs.writeFileSync(catalogPath, JSON.stringify(categories, null, 2))
  console.log(`  templates: ${categories.length}`)

  const jobs = []
  let sceneMetaTotal = 0

  for (const cat of categories) {
    const group = sanitize(cat.groupName || cat.groupId || '未分组')
    const tpl = sanitize(cat.name || cat.id)
    const dir = path.join(OUT, 'image', group, tpl)
    fs.mkdirSync(dir, { recursive: true })

    const detail = await api(
      cookie,
      `/api/scenes/categories/${encodeURIComponent(cat.id)}`,
    )
    const scenes = detail.scenes || []
    sceneMetaTotal += scenes.length
    fs.writeFileSync(
      path.join(dir, 'meta.json'),
      JSON.stringify(
        {
          id: cat.id,
          name: cat.name,
          groupId: cat.groupId,
          groupName: cat.groupName,
          count: cat.count,
          coverSceneId: cat.coverSceneId,
          scenes: scenes.map((s) => ({
            id: s.id,
            name: s.name,
            size: s.size,
            thumbnailUrl: s.thumbnailUrl,
            previewUrl: s.previewUrl,
          })),
        },
        null,
        2,
      ),
    )

    for (const scene of scenes) {
      const baseName = sanitize(scene.name || `${scene.id}.jpg`)
      const previewName = baseName.match(/\.(jpe?g|png|webp|gif)$/i)
        ? baseName
        : `${baseName}.jpg`
      const thumbName = previewName.replace(/\.[^.]+$/, '') + '.thumb.webp'
      jobs.push({
        kind: 'image-preview',
        url: scene.previewUrl,
        dest: path.join(dir, previewName),
      })
      jobs.push({
        kind: 'image-thumb',
        url: scene.thumbnailUrl,
        dest: path.join(dir, thumbName),
      })
    }
  }

  console.log(
    `  scene files queued: ${jobs.length} (scenes=${sceneMetaTotal}, preview+thumb)`,
  )
  const errors = await mapPool(jobs, CONCURRENCY, async (job) => {
    await downloadFile(cookie, job.url, job.dest)
  })
  return { templates: categories.length, scenes: sceneMetaTotal, jobs: jobs.length, errors }
}

async function downloadVideoPack(cookie) {
  console.log('Fetching video scene categories…')
  const { categories } = await api(cookie, '/api/video-scenes/categories')
  const catalogPath = path.join(OUT, 'video', '_categories.json')
  fs.mkdirSync(path.dirname(catalogPath), { recursive: true })
  fs.writeFileSync(catalogPath, JSON.stringify(categories, null, 2))
  console.log(`  templates: ${categories.length}`)

  const jobs = []
  let sceneMetaTotal = 0

  for (const cat of categories) {
    const group = sanitize(cat.groupName || cat.groupId || '视频')
    const tpl = sanitize(cat.name || cat.id)
    const dir = path.join(OUT, 'video', group, tpl)
    fs.mkdirSync(dir, { recursive: true })

    const detail = await api(
      cookie,
      `/api/video-scenes/categories/${encodeURIComponent(cat.id)}`,
    )
    const scenes = detail.scenes || []
    sceneMetaTotal += scenes.length
    fs.writeFileSync(
      path.join(dir, 'meta.json'),
      JSON.stringify(
        {
          id: cat.id,
          name: cat.name,
          groupId: cat.groupId,
          groupName: cat.groupName,
          count: cat.count,
          kind: cat.kind,
          scenes: scenes.map((s) => ({
            id: s.id,
            name: s.name,
            fileName: s.fileName,
            size: s.size,
            thumbnailUrl: s.thumbnailUrl,
            mediaUrl: s.mediaUrl || s.previewUrl,
            downloadUrl: s.downloadUrl,
          })),
        },
        null,
        2,
      ),
    )

    for (const scene of scenes) {
      const fileName = sanitize(scene.fileName || scene.name || `${scene.id}.mp4`)
      const mediaName = fileName.match(/\.(mp4|webm|mov)$/i)
        ? fileName
        : `${fileName}.mp4`
      const thumbName = mediaName.replace(/\.[^.]+$/, '') + '.thumb.webp'
      jobs.push({
        kind: 'video-media',
        url: scene.downloadUrl || scene.mediaUrl || scene.previewUrl,
        dest: path.join(dir, mediaName),
      })
      if (scene.thumbnailUrl) {
        jobs.push({
          kind: 'video-thumb',
          url: scene.thumbnailUrl,
          dest: path.join(dir, thumbName),
        })
      }
    }
  }

  console.log(
    `  scene files queued: ${jobs.length} (scenes=${sceneMetaTotal}, media+thumb)`,
  )
  const errors = await mapPool(jobs, CONCURRENCY, async (job) => {
    await downloadFile(cookie, job.url, job.dest)
  })
  return { templates: categories.length, scenes: sceneMetaTotal, jobs: jobs.length, errors }
}

async function main() {
  const cookie = loadCookie()
  fs.mkdirSync(OUT, { recursive: true })
  const started = new Date().toISOString()
  console.log(`Output: ${OUT}`)
  console.log(`Concurrency: ${CONCURRENCY}  only=${ONLY}  proxy=disabled`)

  const summary = { started, only: ONLY, image: null, video: null }

  if (ONLY === 'all' || ONLY === 'image') {
    summary.image = await downloadImagePack(cookie)
    console.log(
      `Image done: templates=${summary.image.templates} scenes=${summary.image.scenes} errors=${summary.image.errors.length}`,
    )
  }
  if (ONLY === 'all' || ONLY === 'video') {
    summary.video = await downloadVideoPack(cookie)
    console.log(
      `Video done: templates=${summary.video.templates} scenes=${summary.video.scenes} errors=${summary.video.errors.length}`,
    )
  }

  summary.finished = new Date().toISOString()
  fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(summary, null, 2))
  console.log('Wrote manifest.json')

  const errCount =
    (summary.image?.errors.length || 0) + (summary.video?.errors.length || 0)
  if (errCount) {
    fs.writeFileSync(
      path.join(OUT, 'errors.json'),
      JSON.stringify(
        {
          image: summary.image?.errors || [],
          video: summary.video?.errors || [],
        },
        null,
        2,
      ),
    )
    console.error(`Completed with ${errCount} download errors — see errors.json`)
    process.exitCode = 2
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
