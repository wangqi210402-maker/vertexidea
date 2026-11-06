#!/usr/bin/env node
/**
 * Load-test placeholder — documents one-liners only (no heavy deps required).
 *
 * Does not hit real providers. Point BASE_URL at a local API health/jobs route
 * you own. Install autocannon or k6 yourself when you want to run them.
 */

const BASE_URL = (process.env.BASE_URL ?? 'http://127.0.0.1:3000').replace(/\/$/, '')
const HEALTH = process.env.HEALTH_PATH ?? '/health'
const CONNECTIONS = process.env.CONNECTIONS ?? '20'
const DURATION = process.env.DURATION ?? '10s'

const healthUrl = `${BASE_URL}${HEALTH}`

console.log(`# Vertexidea load placeholders (BASE_URL=${BASE_URL})
# No packages are installed by this script — copy/paste when ready.

## autocannon (npm i -g autocannon)
autocannon -c ${CONNECTIONS} -d ${DURATION} ${healthUrl}

## k6 (https://k6.io/docs/get-started/installation/)
cat > /tmp/vx-smoke-health.js <<'EOF'
import http from 'k6/http'
import { check, sleep } from 'k6'
export const options = { vus: ${CONNECTIONS}, duration: '${DURATION}' }
export default function () {
  const res = http.get('${healthUrl}')
  check(res, { 'status is 2xx': (r) => r.status >= 200 && r.status < 300 })
  sleep(0.1)
}
EOF
k6 run /tmp/vx-smoke-health.js

## curl soak (no extra tools)
# for i in $(seq 1 50); do curl -sf ${healthUrl} || echo fail; done
`)

console.log('load-placeholder: printed one-liners (nothing executed)')
