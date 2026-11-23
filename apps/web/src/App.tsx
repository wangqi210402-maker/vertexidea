import { Navigate, Route, Routes } from 'react-router-dom'
import { OptionalSession, RequireAdmin } from './auth/RequireAuth'
import { LoginPage } from './routes/LoginPage'
import { RegisterPage } from './routes/RegisterPage'
import { ResetPasswordPage } from './routes/ResetPasswordPage'
import { AuthLayout } from './routes/AuthBackdrop'
import { ModuleRoute } from './routes/ModuleRoute'
import { AdminLayout } from './admin/AdminLayout'
import { AdminHomePage } from './admin/AdminHomePage'
import { AdminUsersPage } from './admin/AdminUsersPage'
import { AdminJobsPage } from './admin/AdminJobsPage'
import { AdminLedgerPage } from './admin/AdminLedgerPage'
import { AdminTemplatesPage } from './admin/AdminTemplatesPage'
import { ChannelsManagePage } from './admin/channels/ChannelsManagePage'
import { ChannelDebugPage } from './admin/channels/ChannelDebugPage'
import { PricingPage } from './admin/channels/PricingPage'
import { CostPage } from './admin/channels/CostPage'
import { ProxiesPage } from './admin/proxies/ProxiesPage'
import { SystemPage } from './admin/SystemPage'
import { MailSettingsPage } from './admin/mail/MailSettingsPage'
import { PaySettingsPage } from './admin/pay/PaySettingsPage'
import { AlipaySettingsPage } from './admin/pay/AlipaySettingsPage'
import { WechatSettingsPage } from './admin/pay/WechatSettingsPage'
import { SmsSettingsPage } from './admin/sms/SmsSettingsPage'
import { RootLayout } from './shell/RootLayout'
import { ReleaseProvider } from './shell/release/ReleaseProvider'

export function App() {
  return (
    <ReleaseProvider>
    <Routes>
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
      </Route>

      <Route path="/admin" element={<RequireAdmin />}>
        <Route element={<AdminLayout />}>
          <Route index element={<AdminHomePage />} />
          <Route path="users" element={<AdminUsersPage />} />
          <Route path="quota" element={<Navigate to="/admin/ledger" replace />} />
          <Route path="jobs" element={<AdminJobsPage />} />
          <Route path="ledger" element={<AdminLedgerPage />} />
          <Route path="templates" element={<AdminTemplatesPage />} />
          <Route path="channels" element={<ChannelsManagePage />} />
          <Route path="costs" element={<CostPage />} />
          <Route path="pricing" element={<PricingPage />} />
          <Route path="debug" element={<ChannelDebugPage />} />
          <Route path="proxies" element={<ProxiesPage />} />
          <Route path="system" element={<SystemPage />} />
          <Route path="recharge" element={<PaySettingsPage />} />
          <Route path="recharge/alipay" element={<AlipaySettingsPage />} />
          <Route path="recharge/wechat" element={<WechatSettingsPage />} />
          <Route path="mail" element={<MailSettingsPage />} />
          <Route path="sms" element={<SmsSettingsPage />} />
          <Route
            path="channels/:channelId"
            element={<Navigate to="/admin/channels" replace />}
          />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Route>
      </Route>

      <Route element={<OptionalSession />}>
        <Route element={<RootLayout />}>
          <Route index element={<Navigate to="/imagegen" replace />} />
          <Route
            path="workspace"
            element={<Navigate to="/imagegen" replace />}
          />
          <Route path=":moduleId" element={<ModuleRoute />} />
          <Route path=":moduleId/:featureId" element={<ModuleRoute />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/imagegen" replace />} />
    </Routes>
    </ReleaseProvider>
  )
}
