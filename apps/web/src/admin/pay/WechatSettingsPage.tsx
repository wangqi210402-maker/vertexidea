import { useNavigate } from 'react-router-dom'
import { Button, Field, Input } from '@vertexidea/ui'
import { RECOVERING_MESSAGE } from '../../lib/auto-recover-load'
import shell from '../admin.module.css'
import styles from './pay.module.css'
import { SecretBox } from './SecretBox'
import { usePaySettings } from './usePaySettings'

export function WechatSettingsPage() {
  const navigate = useNavigate()
  const pay = usePaySettings()
  const { settings, secrets } = pay

  return (
    <section className={shell.panel}>
      <header className={shell.panelHead}>
        <h2 className={shell.panelTitle}>微信支付</h2>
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
              {settings.wechatReady ? '已开通，可以生成收款码。' : '未开通。'}
              回调地址在充值首页填写。密钥只在保存时提交，页面不回显，留空表示不修改。
            </p>
            <Field label="AppId" htmlFor="pay-wechat-app">
              <Input
                id="pay-wechat-app"
                value={settings.wechatAppId}
                onChange={(ev) => pay.edit({ wechatAppId: ev.target.value })}
                autoComplete="off"
                spellCheck={false}
              />
            </Field>
            <Field label="商户号" htmlFor="pay-wechat-mch">
              <Input
                id="pay-wechat-mch"
                value={settings.wechatMchId}
                onChange={(ev) => pay.edit({ wechatMchId: ev.target.value })}
                autoComplete="off"
                spellCheck={false}
              />
            </Field>
            <Field label="商户证书序列号" htmlFor="pay-wechat-serial">
              <Input
                id="pay-wechat-serial"
                value={settings.wechatMchSerial}
                onChange={(ev) => pay.edit({ wechatMchSerial: ev.target.value })}
                autoComplete="off"
                spellCheck={false}
              />
            </Field>
            <Field label="平台证书序列号或公钥 ID" htmlFor="pay-wechat-platform-serial">
              <Input
                id="pay-wechat-platform-serial"
                value={settings.wechatPlatformSerial}
                onChange={(ev) => pay.edit({ wechatPlatformSerial: ev.target.value })}
                autoComplete="off"
                spellCheck={false}
              />
            </Field>
            <Field label="接口地址" htmlFor="pay-wechat-api">
              <Input
                id="pay-wechat-api"
                value={settings.wechatApiBase}
                onChange={(ev) => pay.edit({ wechatApiBase: ev.target.value })}
                autoComplete="off"
                placeholder="留空使用微信支付官方接口"
                spellCheck={false}
              />
            </Field>
            <SecretBox
              id="pay-wechat-private"
              label="商户私钥"
              configured={settings.wechatPrivateKeyConfigured}
              value={secrets.wechatPrivateKey}
              onChange={(value) => pay.editSecret({ wechatPrivateKey: value })}
            />
            <SecretBox
              id="pay-wechat-cert"
              label="平台证书或公钥"
              configured={settings.wechatPlatformCertConfigured}
              value={secrets.wechatPlatformCert}
              onChange={(value) => pay.editSecret({ wechatPlatformCert: value })}
            />
            <Field label="APIv3 密钥" htmlFor="pay-wechat-v3">
              <Input
                id="pay-wechat-v3"
                type="password"
                value={secrets.wechatApiV3Key}
                onChange={(ev) => pay.editSecret({ wechatApiV3Key: ev.target.value })}
                autoComplete="new-password"
                spellCheck={false}
                placeholder={
                  settings.wechatApiV3KeyConfigured ? '已保存，留空则不修改' : '32 位密钥'
                }
              />
            </Field>
            <p className={styles.secretMeta}>
              {settings.wechatApiV3KeyConfigured ? 'APIv3 密钥：已保存' : 'APIv3 密钥：尚未填写'}
            </p>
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
                {pay.saving ? '保存中…' : '保存微信支付'}
              </Button>
            </div>
          </>
        ) : null}
      </div>
    </section>
  )
}
