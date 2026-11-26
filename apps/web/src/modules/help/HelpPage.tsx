import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  Badge,
  Button,
  ChevronDown,
  Chip,
  HelpCircle,
  Home,
  Image,
  Package,
  Page,
  SearchField,
  Toolbar,
  ToolbarRule,
  User,
  Zap,
  type ShoreIcon,
} from '@vertexidea/ui'
import { useAuth } from '../../auth/AuthContext'
import type { ModulePageProps } from '../../registry'
import { openReplicaApp } from '../../replica-app'
import styles from './help.module.css'

type CategoryId = 'workbench' | 'generate' | 'replicate' | 'account' | 'admin'

type Jump = {
  id: CategoryId
  label: string
  hint: string
  href: string
  icon: ShoreIcon
}

type Faq = {
  id: string
  category: CategoryId
  question: string
  answer: string
  href: string
  cta: string
}

const CATEGORIES: ReadonlyArray<{ id: 'all' | CategoryId; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'workbench', label: '工作台' },
  { id: 'generate', label: '生成' },
  { id: 'replicate', label: '复刻' },
  { id: 'account', label: '账号' },
  { id: 'admin', label: '管理' },
]

const JUMPS: ReadonlyArray<Jump> = [
  {
    id: 'workbench',
    label: '工作台',
    hint: '摘要、通知与进行中任务',
    href: '/workbench',
    icon: Home,
  },
  {
    id: 'generate',
    label: '生图',
    hint: '创建 Job 并扣减积分',
    href: '/imagegen/creative',
    icon: Image,
  },
  {
    id: 'replicate',
    label: '详情页复刻',
    hint: '五步向导到导出',
    href: '/replicate/pack',
    icon: Package,
  },
  {
    id: 'account',
    label: '个人中心',
    hint: '账号、绑定与安全',
    href: '/profile',
    icon: User,
  },
  {
    id: 'admin',
    label: '管理后台',
    hint: '用户、任务与流水',
    href: '/admin',
    icon: Zap,
  },
]

const FAQS: ReadonlyArray<Faq> = [
  {
    id: 'wb-summary',
    category: 'workbench',
    question: '工作台数据从哪里来？',
    answer:
      '摘要、通知、进行中任务均来自 /api/v0/workbench/summary。客户端只渲染结果，不本地伪造成功态或配额。',
    href: '/workbench',
    cta: '打开工作台',
  },
  {
    id: 'gen-idempotency',
    category: 'generate',
    question: '生图 / 视频如何避免重复扣费？',
    answer:
      '提交表单会创建 Job 并扣减积分。请携带 Idempotency-Key；同一逻辑操作重试时复用同一键，服务端会回放结果。',
    href: '/imagegen/creative',
    cta: '去生图',
  },
  {
    id: 'rep-steps',
    category: 'replicate',
    question: '详情页复刻包含哪些步骤？',
    answer:
      '五步向导：数据包 → 新产品 → 模板 → 复刻生成 → 打包导出。仅生成步骤产生扣费任务。',
    href: '/replicate/pack',
    cta: '开始复刻',
  },
  {
    id: 'acc-auth',
    category: 'account',
    question: '未登录或 401 会怎样？',
    answer:
      '未登录或收到 401 / VERTEX_UNAUTHORIZED 会清除会话并进入登录页。密码与手机绑定经权威接口处理。',
    href: '/profile',
    cta: '个人中心',
  },
  {
    id: 'acc-demo',
    category: 'account',
    question: '演示账号与验证码是什么？',
    answer:
      '超级管理员有且仅有一位：123@123.com / 123456（可进 /admin）。登录可填手机号或已绑定邮箱。注册默认用手机号，也可以改用邮箱。找回密码时可选短信或邮箱收验证码。',
    href: '/login',
    cta: '登录页',
  },
  {
    id: 'adm-scope',
    category: 'admin',
    question: '谁可以进入管理后台？',
    answer:
      '管理员账号可从侧栏「系统 → 管理后台」进入 /admin，查看用户、配额、任务、积分流水、模板审核与设置。普通用户无权限。',
    href: '/admin',
    cta: '打开后台',
  },
]

const CATEGORY_LABEL: Record<CategoryId, string> = {
  workbench: '工作台',
  generate: '生成',
  replicate: '复刻',
  account: '账号',
  admin: '管理',
}

export default function HelpPage(_props: ModulePageProps) {
  const navigate = useNavigate()
  function openHref(href: string) {
    if (href.startsWith('/replicate')) {
      openReplicaApp()
      return
    }
    void navigate(href)
  }
  const { user } = useAuth()
  const canAdmin = user?.role === 'admin'
  const [category, setCategory] = useState<'all' | CategoryId>('all')
  const [query, setQuery] = useState('')
  const [openId, setOpenId] = useState<string | null>(FAQS[0]?.id ?? null)

  const categories = useMemo(
    () => CATEGORIES.filter((c) => canAdmin || c.id !== 'admin'),
    [canAdmin],
  )
  const jumps = useMemo(
    () => JUMPS.filter((j) => canAdmin || j.id !== 'admin'),
    [canAdmin],
  )

  const activeCategory =
    !canAdmin && category === 'admin' ? 'all' : category

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return FAQS.filter((item) => {
      if (!canAdmin && item.category === 'admin') return false
      if (activeCategory !== 'all' && item.category !== activeCategory) {
        return false
      }
      if (!q) return true
      return (
        item.question.toLowerCase().includes(q) ||
        item.answer.toLowerCase().includes(q) ||
        CATEGORY_LABEL[item.category].toLowerCase().includes(q)
      )
    })
  }, [activeCategory, canAdmin, query])

  return (
    <Page
      title="帮助"
      description="分类 FAQ、快捷跳转与 mock 约定说明"
      data-nav-enter="fade"
      data-nav-exit="fade"
      actions={
        <Badge tone="ok" dot>
          live
        </Badge>
      }
    >
      <div className={styles.layout}>
        <section className={styles.section} aria-labelledby="help-jumps-title">
          <div className={styles.sectionHead}>
            <div>
              <h2 id="help-jumps-title" className={styles.sectionTitle}>
                快捷入口
              </h2>
              <p className={styles.sectionMeta}>跳转到常用能力与系统页面</p>
            </div>
          </div>
          <div className={styles.jumps}>
            {jumps.map((jump, i) => {
              const Icon = jump.icon
              return (
                <button
                  key={jump.id}
                  type="button"
                  className={styles.jump}
                  style={{ animationDelay: `${i * 40}ms` }}
                  onClick={() => openHref(jump.href)}
                >
                  <span className={styles.jumpIcon} aria-hidden>
                    <Icon size={16} />
                  </span>
                  <p className={styles.jumpLabel}>{jump.label}</p>
                  <p className={styles.jumpHint}>{jump.hint}</p>
                </button>
              )
            })}
          </div>
        </section>

        <section className={styles.section} aria-labelledby="help-faq-title">
          <div className={styles.sectionHead}>
            <div>
              <h2 id="help-faq-title" className={styles.sectionTitle}>
                常见问题
              </h2>
              <p className={styles.sectionMeta}>
                {filtered.length} 条 · 按分类筛选或搜索
              </p>
            </div>
          </div>

          <Toolbar
            variant="rail"
            start={
              <>
                <SearchField
                  className={styles.search}
                  value={query}
                  placeholder="搜索问题…"
                  aria-label="搜索帮助"
                  onChange={(e) => {
                    setQuery(e.target.value)
                    setOpenId(null)
                  }}
                  onClear={() => {
                    setQuery('')
                    setOpenId(null)
                  }}
                />
                <ToolbarRule />
                <div className={styles.chips} role="toolbar" aria-label="帮助分类">
                  {categories.map((c) => (
                    <Chip
                      key={c.id}
                      active={activeCategory === c.id}
                      onClick={() => {
                        setCategory(c.id)
                        setOpenId(null)
                      }}
                    >
                      {c.label}
                    </Chip>
                  ))}
                </div>
              </>
            }
          />

          {filtered.length === 0 ? (
            <div className={styles.empty} role="status">
              <HelpCircle size={20} aria-hidden />
              <p className={styles.emptyTitle}>没有匹配的问题</p>
              <p className={styles.emptyHint}>换个关键词，或切换到「全部」分类</p>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setCategory('all')
                  setQuery('')
                }}
              >
                重置筛选
              </Button>
            </div>
          ) : (
            <div className={styles.accordion}>
              {filtered.map((item) => {
                const open = openId === item.id
                const panelId = `help-panel-${item.id}`
                const triggerId = `help-trigger-${item.id}`
                return (
                  <div key={item.id} className={styles.item}>
                    <button
                      id={triggerId}
                      type="button"
                      className={`${styles.trigger}${open ? ` ${styles.triggerOpen}` : ''}`}
                      aria-expanded={open}
                      aria-controls={panelId}
                      onClick={() => setOpenId(open ? null : item.id)}
                    >
                      <span className={styles.question}>
                        <Badge className={styles.tag} tone="neutral">
                          {CATEGORY_LABEL[item.category]}
                        </Badge>
                        <span className={styles.questionText}>{item.question}</span>
                      </span>
                      <ChevronDown
                        size={16}
                        className={`${styles.chevron}${open ? ` ${styles.chevronOpen}` : ''}`}
                        aria-hidden
                      />
                    </button>
                    {open ? (
                      <div
                        id={panelId}
                        role="region"
                        aria-labelledby={triggerId}
                        className={styles.panel}
                      >
                        <p className={styles.answer}>{item.answer}</p>
                        <div className={styles.panelActions}>
                          <Button
                            size="sm"
                            variant="primary"
                            trailingIcon={<ArrowRight size={14} aria-hidden />}
                            onClick={() => openHref(item.href)}
                          >
                            {item.cta}
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </div>
    </Page>
  )
}
