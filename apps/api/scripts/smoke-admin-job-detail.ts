/**
 * Smoke: login as seed admin → list jobs → GET admin job detail (+ timeline).
 * Usage: pnpm --filter @vertexidea/api exec tsx scripts/smoke-admin-job-detail.ts
 */
const API = process.env.API_BASE ?? 'http://127.0.0.1:3002'

async function main() {
  const loginRes = await fetch(`${API}/api/v0/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    // LoginRequest.phone is the account field (phone or email).
    body: JSON.stringify({ phone: '123@123.com', password: '123456' }),
  })
  const loginJson = (await loginRes.json()) as {
    ok?: boolean
    data?: { token?: string }
    error?: { message?: string }
  }
  if (!loginRes.ok || !loginJson.data?.token) {
    throw new Error(
      `login failed: ${loginRes.status} ${loginJson.error?.message ?? JSON.stringify(loginJson)}`,
    )
  }
  const token = loginJson.data.token
  const listRes = await fetch(`${API}/api/v0/admin/jobs?page=1&pageSize=5`, {
    headers: { authorization: `Bearer ${token}` },
  })
  const listJson = (await listRes.json()) as {
    ok?: boolean
    data?: { items?: Array<{ id: string; status: string }> }
  }
  if (!listRes.ok || !listJson.data?.items?.length) {
    console.log('no jobs to detail; list status', listRes.status, listJson)
    return
  }
  const jobId = listJson.data.items[0]!.id
  const detailRes = await fetch(
    `${API}/api/v0/admin/jobs/${encodeURIComponent(jobId)}`,
    { headers: { authorization: `Bearer ${token}` } },
  )
  const detailJson = (await detailRes.json()) as {
    ok?: boolean
    data?: {
      id: string
      timeline?: Array<{ step: string; phase: string; synthetic?: boolean }>
      orgId?: string
      input?: unknown
    }
    error?: { message?: string }
  }
  if (!detailRes.ok || !detailJson.data) {
    throw new Error(
      `detail failed: ${detailRes.status} ${detailJson.error?.message ?? JSON.stringify(detailJson)}`,
    )
  }
  const tl = detailJson.data.timeline ?? []
  console.log(
    JSON.stringify(
      {
        jobId: detailJson.data.id,
        orgId: detailJson.data.orgId,
        timelineCount: tl.length,
        steps: tl.map((e) => `${e.step}:${e.phase}${e.synthetic ? ':syn' : ''}`),
        hasInput: detailJson.data.input != null,
      },
      null,
      2,
    ),
  )
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
