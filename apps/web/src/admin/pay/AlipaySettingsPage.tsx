import { useNavigate } from 'react-router-dom'
import { Button, Field, Input } from '@vertexidea/ui'
import { RECOVERING_MESSAGE } from '../../lib/auto-recover-load'
import shell from '../admin.module.css'
import styles from './pay.module.css'
import { SecretBox } from './SecretBox'
import { usePaySettings } from './usePaySettings'

export function AlipaySettingsPage() {
  const navigate = useNavigate()
  const pay = usePaySettings()
  const { settings, secrets } = pay

  return (
    <section className={shell.panel}>
      <header className={shell.panelHead}>
        <h2 className={shell.panelTitle}>支付宝</h2>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => {
            void navigate('/admin/recharge')
          }}
        >
          返回充值
        </Button>
      </header>
      <div className={styles.form}>
        {pay.loading && !settings ? <p className={styles.note}>正在读取配置…</p> : null}
        {pay.recovering ? <p className={styles.note}>{RECOVERING_MESSAGE}</p> : null}
        {pay.loadError && !pay.recovering && !settings ? (
          <p className={styles.err} role="alert">
            {pay.loadError}
          </p>
        ) : null}
        {settings ? (
          <>
            <p className={styles.note}>
              {settings.alipayReady ? '已开通，可以跳转收银台。' : '未开通。'}
              密钥只在保存时提交，页面不回显，留空表示不修改。
            </p>
            <Field label="AppId" htmlFor="pay-alipay-app">
              <Input
                id="pay-alipay-app"
                value={settings.alipayAppId}
                onChange={(ev) => pay.edit({ alipayAppId: ev.target.value })}
                autoComplete="off"
                spellCheck={false}
              />
            </Field>
            <Field label="网关" htmlFor="pay-alipay-gateway">
              <Input
                id="pay-alipay-gateway"
                value={settings.alipayGateway}
                onChange={(ev) => pay.edit({ alipayGateway: ev.target.value })}
                autoComplete="off"
                placeholder="留空使用支付宝开放平台"
                spellCheck={false}
              />
            </Field>
            <SecretBox
              id="pay-alipay-private"
              label="应用私钥"
              configured={settings.alipayPrivateKeyConfigured}
              value={secrets.alipayPrivateKey}
              onChange={(value) => pay.editSecret({ alipayPrivateKey: value })}
            />
            <SecretBox
              id="pay-alipay-public"
              label="支付宝公钥"
              configured={settings.alipayPublicKeyConfigured}
              value={secrets.alipayPublicKey}
              onChange={(value) => pay.editSecret({ alipayPublicKey: value })}
            />
            {pay.message ? <p className={styles.ok}>{pay.message}</p> : null}
            {pay.error ? (
              <p className={styles.err} role="alert">
                {pay.error}
              </p>
            ) : null}
            <div className={styles.actions}>
              <Button
                type="button"
                variant="primary"
                disabled={pay.saving}
                onClick={() => pay.save()}
              >
                {pay.saving ? '保存中…' : '保存支付宝'}
              </Button>
            </div>
          </>
        ) : null}
      </div>
    </section>
  )
}
