/**
 * One-shot PNVS send probe. Prints vendor Code only — never secrets.
 * Usage: node --env-file=../../deploy/.env ./node_modules/tsx/dist/cli.mjs ./scripts/smoke-pnvs-sms.ts [phone]
 */
import { createPnvsRpc, createPnvsSmsGateway } from '../src/modules/sms/pnvs-sender.js'
import { PNVS_SMS_SIGN } from '../src/modules/sms/catalog.js'

async function main() {
  const phone = (process.argv[2] || '13800138000').replace(/\D/g, '').slice(-11)
  const accessKeyId = process.env.ALIBABA_CLOUD_ACCESS_KEY_ID?.trim() ?? ''
  const accessKeySecret = process.env.ALIBABA_CLOUD_ACCESS_KEY_SECRET?.trim() ?? ''
  const regionId = process.env.ALIBABA_CLOUD_REGION_ID || 'cn-hangzhou'

  if (!accessKeyId || !accessKeySecret) {
    console.log(JSON.stringify({ ok: false, reason: 'missing_keys' }))
    process.exit(2)
  }

  console.log(
    JSON.stringify({
      keys: true,
      idLen: accessKeyId.length,
      secretLen: accessKeySecret.length,
      phoneTail: phone.slice(-4),
    }),
  )

  const call = createPnvsRpc({ accessKeyId, accessKeySecret, regionId })
  try {
    const body = await call('SendSmsVerifyCode', {
      PhoneNumber: phone,
      SignName: PNVS_SMS_SIGN,
      TemplateCode: '100001',
      TemplateParam: JSON.stringify({ code: '##code##', min: '10' }),
      SchemeName: 'register',
      CountryCode: '86',
      CodeLength: 6,
      CodeType: 1,
      ValidTime: 600,
      ReturnVerifyCode: false,
      AutoRetry: 1,
      Interval: 60,
      DuplicatePolicy: 1,
    })
    console.log(
      JSON.stringify({
        ok: (body.Code ?? body.code) === 'OK',
        code: body.Code ?? body.code ?? null,
        message: body.Message ?? body.message ?? null,
      }),
    )
    if ((body.Code ?? body.code) !== 'OK') process.exit(1)
  } catch (err) {
    console.log(
      JSON.stringify({
        ok: false,
        message: err instanceof Error ? err.message : String(err),
        code:
          err && typeof err === 'object' && 'code' in err
            ? String((err as { code?: unknown }).code ?? '')
            : null,
      }),
    )
    process.exit(1)
  }
}

void main()
