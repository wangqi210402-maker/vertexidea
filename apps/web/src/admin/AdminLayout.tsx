import {
  AppShell,
  ArrowLeft,
  cx,
  Bell,
  Clipboard,
  Clock,
  Home,
  IconButton,
  Layers,
  LogOut,
  ExternalLink,
  Filter,
  Mail,
  Coins,
  Package,
  Settings,
  Sidebar,
  User,
  Viewport,
  Wallet,
  Zap,
  type SidebarNavGroup,
} from '@vertexidea/ui'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { BrandLockup } from '../brand-lockup'
import { useSidebarFrame } from '../shell/use-sidebar-frame'
import styles from './admin.module.css'

const NAV: SidebarNavGroup[] = [
  {
    id: 'ops',
    label: '运营',
    items: [
      { id: 'overview', label: '总览', icon: Home },
      { id: 'users', label: '用户', icon: User },
      { id: 'ledger', label: '积分流水', icon: Clipboard },
      { id: 'jobs', label: '任务', icon: Clock },
    ],
  },
  {
    id: 'content',
    label: '内容',
    items: [{ id: 'templates', label: '模板审核', icon: Layers }],
  },
  {
    id: 'channels',
    label: '渠道',
    items: [
      { id: 'channels', label: '渠道管理', icon: Package },
      { id: 'costs', label: '成本', icon: Coins },
      { id: 'pricing', label: '定价', icon: Zap },
      { id: 'debug', label: '调试', icon: Filter },
    ],
  },
  {
    id: 'network',
    label: '网络',
    items: [{ id: 'proxies', label: '出站代理', icon: ExternalLink }],
  },
  {
    id: 'system',
    label: '系统',
    items: [
      { id: 'system', label: '系统管理', icon: Settings },
      { id: 'recharge', label: '充值', icon: Wallet },
      { id: 'mail', label: '邮件', icon: Mail },
      { id: 'sms', label: '短信', icon: Bell },
    ],
  },
]

const TITLES: Record<string, { title: string; description: string }> = {
  '': { title: '管理总览', description: '今天的账、正在跑的任务，以及需要处理的异常' },
  users: { title: '用户管理', description: '账号、角色与状态 oversight' },
  ledger: { title: '积分流水', description: '全站充值、扣费与运营调整' },
  jobs: { title: '任务监管', description: '全站任务队列' },
  templates: { title: '模板审核', description: '社区投稿 moderation' },
  channels: {
    title: '渠道管理',
    description: '上游渠道开关、Base URL、密钥与连通性',
  },
  costs: {
    title: '成本',
    description: '填写各渠道模型的上游成本，单位是元',
  },
  pricing: {
    title: '定价',
    description: '渠道图片按分辨率、视频按秒，文本按次；顶点创想仍按次',
  },
  debug: {
    title: '渠道调试',
    description: '按模态选择可路由模型，发起真实最小上游调用',
  },
  proxies: {
    title: '出站代理',
    description: '管理 HTTP 代理档案，检测后绑定到渠道',
  },
  system: {
    title: '系统管理',
    description: '一眼看清并发、连接和走势',
  },
  recharge: {
    title: '充值',
    description: '回调地址，以及支付宝、微信支付各自的商户资料',
  },
  'recharge/alipay': {
    title: '支付宝',
    description: '网站支付跳转所需的应用资料',
  },
  'recharge/wechat': {
    title: '微信支付',
    description: 'Native 收款码所需的商户资料',
  },
  mail: {
    title: '邮件',
    description: '注册与登录验证码的 SMTP',
  },
  sms: {
    title: '短信',
    description: '正式通道是重庆顶点创想科技，报备完成前可改用短信认证',
  },
}

function pathKey(pathname: string): string {
  const parts = pathname.split('/').filter(Boolean)
  // /admin → ''; /admin/users → users; /admin/channels/apimart → channels/apimart
  return parts.slice(1).join('/')
}

export function AdminLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const sidebar = useSidebarFrame()
  const key = pathKey(location.pathname)
  const meta = TITLES[key] ?? TITLES['']!

  const groups: SidebarNavGroup[] = NAV.map((group) => ({
    ...group,
    items: group.items.map((item) => {
      const to = item.id === 'overview' ? '/admin' : `/admin/${item.id}`
      const active =
        item.id === 'overview'
          ? key === ''
          : key === item.id || key.startsWith(`${item.id}/`)
      return {
        ...item,
        active,
        onSelect: () => {
          void navigate(to)
        },
      }
    }),
  }))

  return (
    <div className={styles.root}>
      <AppShell
        data-sidebar={sidebar.mode}
        onScrim={sidebar.mode === 'overlay' ? sidebar.closeOverlay : undefined}
        sidebar={
          <Sidebar
            brand={<BrandLockup tag="admin" compact={sidebar.collapsed} />}
            groups={groups}
            collapsed={sidebar.collapsed}
            onToggleCollapse={sidebar.toggle}
            className={styles.side}
            footer={
              <div className={styles.sideFoot}>
                <button
                  type="button"
                  className={cx(styles.backBtn, sidebar.collapsed && styles.backBtnRail)}
                  aria-label={sidebar.collapsed ? '返回工作台' : undefined}
                  onClick={() => {
                    void navigate('/imagegen')
                  }}
                >
                  <ArrowLeft size={14} aria-hidden />
                  {sidebar.collapsed ? null : <span>返回工作台</span>}
                </button>
                <div className={cx(styles.sideMeta, sidebar.collapsed && styles.sideMetaRail)}>
                  {sidebar.collapsed ? null : (
                    <>
                      <Package size={14} className={styles.sideMetaIcon} aria-hidden />
                      <span className={styles.sideMetaText}>
                        {user?.displayName ?? '管理员'}
                      </span>
                    </>
                  )}
                  <IconButton
                    icon={LogOut}
                    aria-label="退出登录"
                    iconSize={15}
                    onClick={() => {
                      void logout().then(() =>
                        navigate('/login', { replace: true }),
                      )
                    }}
                  />
                </div>
              </div>
            }
          />
        }
      >
        <Viewport
          header={
            <header className={styles.topbar}>
              <div className={styles.topbarStart}>
                <p className={styles.topbarTitle}>{meta.title}</p>
                <p className={styles.topbarDesc}>{meta.description}</p>
              </div>
              <span className={styles.topbarBadge}>ADMIN</span>
            </header>
          }
        >
          <div className={styles.main}>
            <Outlet />
          </div>
        </Viewport>
      </AppShell>
    </div>
  )
}
