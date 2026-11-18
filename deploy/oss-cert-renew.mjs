/**
 * Renew the Let's Encrypt certificate on the OSS custom domain.
 *
 * Runs on the long-lived host only. No-ops while the live certificate has
 * more than OSS_CERT_RENEW_WITHIN_DAYS left. State and the Aliyun key live
 * in /var/lib/vertexidea/oss-cert, not in deploy/.env.
 *
 *   node oss-cert-renew.mjs
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import https from 'node:https'
import tls from 'node:tls'
import { Resolver } from 'node:dns/promises'
import * as acme from 'acme-client'

const domain = process.env.OSS_CERT_DOMAIN?.trim() || 'dd.sghl.top'
const dnsZone = process.env.OSS_CERT_DNS_ZONE?.trim() || 'sghl.top'
const bucket = process.env.OSS_CERT_BUCKET?.trim() || 'dddidea'
const ossHost =
  process.env.OSS_CERT_OSS_HOST?.trim() ||
  `${bucket}.oss-cn-chengdu.aliyuncs.com`
const renewWithinDays = Number(process.env.OSS_CERT_RENEW_WITHIN_DAYS || '30')
const stateDir = process.env.OSS_CERT_STATE_DIR?.trim() || process.cwd()
const accessKeyId = process.env.OSS_CERT_ACCESS_KEY_ID?.trim() ?? ''
const accessKeySecret = process.env.OSS_CERT_ACCESS_KEY_SECRET?.trim() ?? ''

if (!accessKeyId || !accessKeySecret) {
  throw new Error('OSS_CERT_ACCESS_KEY_ID and OSS_CERT_ACCESS_KEY_SECRET are required')
}

function percentEncode(value) {
  return encodeURIComponent(value)
    .replace(/!/g, '%21')
    .replace(/'/g, '%27')
    .replace(/\(/g, '%28')
    .replace(/\)/g, '%29')
    .replace(/\*/g, '%2A')
}

function aliyunRpc(host, version, params) {
  const all = {
    Format: 'JSON',
    AccessKeyId: accessKeyId,
    SignatureMethod: 'HMAC-SHA1',
    SignatureVersion: '1.0',
    SignatureNonce: crypto.randomUUID(),
    Timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    Version: version,
    ...params,
  }
  const canonical = Object.keys(all)
    .sort()
    .map((key) => `${percentEncode(key)}=${percentEncode(all[key])}`)
    .join('&')
  const stringToSign = `GET&${percentEncode('/')}&${percentEncode(canonical)}`
  const signature = crypto
    .createHmac('sha1', `${accessKeySecret}&`)
    .update(stringToSign)
    .digest('base64')
  const query = `${canonical}&Signature=${percentEncode(signature)}`
  return new Promise((resolve, reject) => {
    https
      .get(`https://${host}/?${query}`, (res) => {
        const chunks = []
        res.on('data', (c) => chunks.push(c))
        res.on('end', () => {
          const body = Buffer.concat(chunks).toString('utf8')
          let json
          try {
            json = JSON.parse(body)
          } catch {
            reject(new Error(`${params.Action} HTTP ${res.statusCode}`))
            return
          }
          if (json.Code) {
            reject(new Error(`${params.Action} ${json.Code}`))
            return
          }
          resolve(json)
        })
      })
      .on('error', reject)
  })
}

function ossSign(method, resource, date, contentType, md5) {
  const stringToSign = `${method}\n${md5}\n${contentType}\n${date}\n${resource}`
  return crypto.createHmac('sha1', accessKeySecret).update(stringToSign).digest('base64')
}

function ossRequest(method, path, resource, body) {
  const date = new Date().toUTCString()
  const contentType = body ? 'application/xml' : ''
  const payload = body ? Buffer.from(body) : null
  const md5 = payload ? crypto.createHash('md5').update(payload).digest('base64') : ''
  const headers = {
    Date: date,
    Authorization: `OSS ${accessKeyId}:${ossSign(method, resource, date, contentType, md5)}`,
  }
  if (payload) {
    headers['Content-Type'] = contentType
    headers['Content-MD5'] = md5
    headers['Content-Length'] = payload.length
  }
  return new Promise((resolve, reject) => {
    const req = https.request(
      { host: ossHost, path, method, headers },
      (res) => {
        const chunks = []
        res.on('data', (c) => chunks.push(c))
        res.on('end', () =>
          resolve({
            status: res.statusCode ?? 0,
            body: Buffer.concat(chunks)
              .toString('utf8')
              .replace(/<PrivateKey>[\s\S]*?<\/PrivateKey>/g, '<PrivateKey/>'),
          }),
        )
      },
    )
    req.on('error', reject)
    if (payload) req.write(payload)
    req.end()
  })
}

function readLiveCert() {
  return new Promise((resolve, reject) => {
    const socket = tls.connect(
      { host: domain, port: 443, servername: domain, timeout: 15000 },
      () => {
        const cert = socket.getPeerCertificate()
        const authorized = socket.authorized
        socket.end()
        if (!cert?.valid_to) {
          reject(new Error('live certificate has no expiry'))
          return
        }
        const expiresAt = new Date(cert.valid_to)
        resolve({
          authorized,
          cn: cert.subject?.CN ?? '',
          expiresAt,
          daysLeft: (expiresAt.getTime() - Date.now()) / 86_400_000,
        })
      },
    )
    socket.on('error', reject)
    socket.on('timeout', () => {
      socket.destroy()
      reject(new Error('TLS timeout'))
    })
  })
}

function pemExpiry(pem) {
  const info = new crypto.X509Certificate(pem)
  const expiresAt = new Date(info.validTo)
  return {
    cn: info.subject.match(/CN=([^/\n]+)/)?.[1]?.trim() ?? '',
    expiresAt,
    daysLeft: (expiresAt.getTime() - Date.now()) / 86_400_000,
  }
}

async function bindCertificate(certificate, privateKey) {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<BucketCnameConfiguration>
  <Cname>
    <Domain>${domain}</Domain>
    <CertificateConfiguration>
      <Certificate>${certificate}</Certificate>
      <PrivateKey>${privateKey}</PrivateKey>
      <Force>true</Force>
    </CertificateConfiguration>
  </Cname>
</BucketCnameConfiguration>`
  const put = await ossRequest(
    'POST',
    '/?cname&comp=add',
    `/${bucket}/?cname&comp=add`,
    xml,
  )
  if (put.status !== 200) {
    throw new Error(`PutCname HTTP ${put.status} ${put.body.slice(0, 300)}`)
  }
}

async function issueCertificate() {
  const accountPath = `${stateDir}/account.pem`
  const accountKey = fs.existsSync(accountPath)
    ? fs.readFileSync(accountPath)
    : await acme.crypto.createPrivateKey()
  if (!fs.existsSync(accountPath)) {
    fs.writeFileSync(accountPath, accountKey, { mode: 0o600 })
  }
  const client = new acme.Client({
    directoryUrl: acme.directory.letsencrypt.production,
    accountKey,
  })
  const [key, csr] = await acme.crypto.createCsr({ commonName: domain })
  let recordId = ''
  const certificate = await client.auto({
    csr,
    termsOfServiceAgreed: true,
    challengePriority: ['dns-01'],
    challengeCreateFn: async (authz, challenge, keyAuthorization) => {
      if (challenge.type !== 'dns-01') {
        throw new Error(`unexpected challenge ${challenge.type}`)
      }
      const host = authz.identifier.value.slice(0, -`.${dnsZone}`.length)
      const rr = `_acme-challenge.${host}`
      const added = await aliyunRpc('alidns.aliyuncs.com', '2015-01-09', {
        Action: 'AddDomainRecord',
        DomainName: dnsZone,
        RR: rr,
        Type: 'TXT',
        Value: keyAuthorization,
        TTL: '600',
      })
      recordId = String(added.RecordId)
      console.log(`TXT_ADDED ${rr}`)
      const resolver = new Resolver()
      const ns = await resolver.resolve4('dns11.hichina.com')
      resolver.setServers(ns)
      const fqdn = `${rr}.${dnsZone}`
      for (let i = 0; i < 20; i += 1) {
        try {
          const rows = await resolver.resolveTxt(fqdn)
          if (rows.some((parts) => parts.join('') === keyAuthorization)) {
            console.log(`TXT_VISIBLE ${i}`)
            return
          }
        } catch {
          // authoritative DNS has not caught up
        }
        await new Promise((r) => setTimeout(r, 3000))
      }
      throw new Error('TXT record did not become visible')
    },
    challengeRemoveFn: async () => {
      if (!recordId) return
      await aliyunRpc('alidns.aliyuncs.com', '2015-01-09', {
        Action: 'DeleteDomainRecord',
        RecordId: recordId,
      })
      console.log('TXT_REMOVED')
      recordId = ''
    },
  })
  const privateKey = key.toString('utf8').trim()
  const fullchain = certificate.trim()
  fs.writeFileSync(`${stateDir}/privkey.pem`, `${privateKey}\n`, { mode: 0o600 })
  fs.writeFileSync(`${stateDir}/fullchain.pem`, `${fullchain}\n`, { mode: 0o600 })
  return { certificate: fullchain, privateKey }
}

function freshEnough(cert) {
  return cert.daysLeft > renewWithinDays
}

let live = null
let liveError = null
for (let attempt = 0; attempt < 3; attempt += 1) {
  try {
    live = await readLiveCert()
    liveError = null
    break
  } catch (err) {
    liveError = err instanceof Error ? err.message : String(err)
    await new Promise((r) => setTimeout(r, 2000))
  }
}
if (!live) {
  throw new Error(`LIVE_CERT_UNREADABLE ${liveError}`)
}
if (live.authorized && live.cn === domain && freshEnough(live)) {
  console.log(
    `CERT_CURRENT cn=${live.cn} days=${live.daysLeft.toFixed(1)} expires=${live.expiresAt.toISOString()}`,
  )
  process.exit(0)
}

const fullchainPath = `${stateDir}/fullchain.pem`
const keyPath = `${stateDir}/privkey.pem`
let material = null
if (fs.existsSync(fullchainPath) && fs.existsSync(keyPath)) {
  const saved = pemExpiry(fs.readFileSync(fullchainPath, 'utf8'))
  if (saved.cn === domain && saved.daysLeft > renewWithinDays) {
    material = {
      certificate: fs.readFileSync(fullchainPath, 'utf8').trim(),
      privateKey: fs.readFileSync(keyPath, 'utf8').trim(),
    }
    console.log(`BIND_SAVED days=${saved.daysLeft.toFixed(1)}`)
  }
}
if (!material) {
  console.log('CERT_ISSUE')
  material = await issueCertificate()
}
await bindCertificate(material.certificate, material.privateKey)
const bound = await readLiveCert()
console.log(
  `CERT_BOUND cn=${bound.cn} authorized=${bound.authorized} days=${bound.daysLeft.toFixed(1)} expires=${bound.expiresAt.toISOString()}`,
)
if (!bound.authorized || bound.cn !== domain) {
  throw new Error('bound certificate was not presented for the custom domain')
}
