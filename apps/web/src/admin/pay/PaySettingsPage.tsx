import { useNavigate } from 'react-router-dom'
import { Button, Field, Input } from '@vertexidea/ui'
import type { AdminPaySettings } from '@vertexidea/shared'
import { RECOVERING_MESSAGE } from '../../lib/auto-recover-load'
import shell from '../admin.module.css'
import styles from './pay.module.css'
import { usePaySettings } from './usePaySettings'

export function PaySettingsPage() {
  const navigate = useNavigate()
  const pay = usePaySettings()
  const { settings } = pay

  return (
    <section className={shell.panel}>
      <header className={shell.panelHead}>
        <h2 className={shell.panelTitle}>收款渠道</h2>
      </header>
      <div className={styles.form}>
        <PayStatus pay={pay} />
        {settings ? (
          <>
            <p className={styles.note}>1 元 = {settings.pointsPerYuan} 积分。渠道资料分开填写。</p>
            <Field label="回调地址" htmlFor="pay-notify">
              <Input
                id="pay-notify"
                value={settings.notifyBase}
                onChange={(ev) => pay.edit({ notifyBase: ev.target.value })}
                autoComplete="off"
                placeholder="https://你的域名"
                spellCheck={false}
              />
            </Field>
            <p className={styles.note}>
              只填站点根。支付宝可以先不填，支付结果由服务端查询。微信收款码需要这个 https 地址。
            </p>
            <div className={styles.actions}>
              <Button
                type="button"
                variant="primary"
                disabled={pay.saving}
                onClick={() => pay.save()}
              >
                {pay.saving ? '保存中…' : '保存回调地址'}
              </Button>
            </div>
            {pay.message ? <p className={styles.ok}>{pay.message}</p> : null}
            {pay.error ? (
              <p className={styles.err} role="alert">
                {pay.error}
              </p>
            ) : null}
            <div className={styles.channels}>
              <button
                type="button"
                className={styles.channel}
                onClick={() => {
                  void navigate('/admin/recharge/alipay')
                }}
              >
                <span>
                  <span className={styles.channelName}>支付宝</span>
                  <span className={styles.channelMeta}>{alipaySummary(settings)}</span>
                </span>
                <span className={settings.alipayReady ? styles.ready : styles.channelState}>
                  {settings.alipayReady ? '已开通' : '未开通'}
                </span>
              </button>
              <button
                type="button"
                className={styles.channel}
                onClick={() => {
                  void navigate('/admin/recharge/wechat')
                }}
              >
                <span>
                  <span className={styles.channelName}>微信支付</span>
                  <span className={styles.channelMeta}>{wechatSummary(settings)}</span>
                </span>
                <span className={settings.wechatReady ? styles.ready : styles.channelState}>
                  {settings.wechatReady ? '已开通' : '未开通'}
                </span>
              </button>
            </div>
          </>
        ) : null}
      </div>
    </section>
  )
}

function PayStatus({
  pay,
}: {
  pay: ReturnType<typeof usePaySettings>
}) {
  if (pay.loading && !pay.settings) return <p className={styles.note}>正在读取配置…</p>
  if (pay.recovering) return <p className={styles.note}>{RECOVERING_MESSAGE}</p>
  if (pay.loadError && !pay.recovering && !pay.settings) {
    return (
      <p className={styles.err} role="alert">
        {pay.loadError}
      </p>
    )
  }
  return null
}

function alipaySummary(settings: AdminPaySettings): string {
  const gaps = [
    !settings.alipayAppId ? 'AppId' : '',
    !settings.alipayPrivateKeyConfigured ? '应用私钥' : '',
    !settings.alipayPublicKeyConfigured ? '支付宝公钥' : '',
  ].filter(Boolean)
  return gapLine(gaps, settings.alipayReady)
}

function wechatSummary(settings: AdminPaySettings): string {
  const gaps = [
    !settings.notifyBase.startsWith('https://') ? 'https 回调地址' : '',
    !settings.wechatAppId ? 'AppId' : '',
    !settings.wechatMchId ? '商户号' : '',
    !settings.wechatMchSerial ? '商户证书序列号' : '',
    !settings.wechatPrivateKeyConfigured ? '商户私钥' : '',
    !settings.wechatPlatformSerial ? '平台证书序列号' : '',
    !settings.wechatPlatformCertConfigured ? '平台证书或公钥' : '',
  ].filter(Boolean)
  return gapLine(gaps, settings.wechatReady)
}

function gapLine(gaps: string[], ready: boolean): string {
  if (ready) return '可以生成收款码'
  if (gaps.length === 0) return '资料已保存，仍未开通'
  const shown = gaps.slice(0, 3)
  const rest = gaps.length - shown.length
  return rest > 0 ? `还缺 ${shown.join('、')} 等 ${gaps.length} 项` : `还缺 ${shown.join('、')}`
}
