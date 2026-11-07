import {
  useCallback,
  useEffect,
  useState,
  type CSSProperties,
  type FormEvent,
  type MouseEvent,
} from 'react'
import type { Template, TemplateKind } from '@vertexidea/shared'
import {
  Badge,
  Button,
  Chip,
  Drawer,
  Eye,
  Field,
  IconButton,
  Input,
  Page,
  Plus,
  Refresh,
  SearchField,
  Select,
  Sparkles,
} from '@vertexidea/ui'
import { createTemplate, fetchTemplates } from '../../api/resources'
import { useApiGuard } from '../../hooks/useApiGuard'
import type { ModulePageProps } from '../../registry'
import styles from './models.module.css'

const CATEGORIES = [
  { id: '', label: '全部' },
  { id: '产品展示', label: '产品展示' },
  { id: '剧情演绎', label: '剧情演绎' },
  { id: '口播', label: '口播' },
  { id: '穿搭', label: '穿搭' },
  { id: '场景', label: '场景' },
] as const

const KIND_FILTERS: { id: '' | TemplateKind; label: string }[] = [
  { id: '', label: '全部' },
  { id: 'image', label: '图片' },
  { id: 'video', label: '视频' },
  { id: 'replicate', label: '复刻' },
]

const KIND_LABEL: Record<TemplateKind, string> = {
  image: '图片',
  video: '视频',
  replicate: '复刻',
  other: '其他',
}

function categoryOf(t: Template): string {
  return (
    CATEGORIES.find((c) => c.id && t.tags.includes(c.id))?.label ??
    KIND_LABEL[t.kind]
  )
}

function cardTone(kind: TemplateKind): string {
  return kind === 'video' ? styles.cardVideo! : styles.cardImage!
}

export default function ModelsPage(_props: ModulePageProps) {
  const { requireToken, onError } = useApiGuard()
  const [items, setItems] = useState<Template[]>([])
  const [q, setQ] = useState('')
  const [tag, setTag] = useState('')
  const [kindFilter, setKindFilter] = useState<'' | TemplateKind>('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<'image' | 'video' | 'replicate'>('image')
  const [pending, setPending] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [selected, setSelected] = useState<Template | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const token = requireToken()
      const page = await fetchTemplates(token, {
        q,
        tag: tag || undefined,
        kind: kindFilter || undefined,
        pageSize: 80,
      })
      setItems(page.items)
      setError(null)
    } catch (err) {
      setError(onError(err))
    } finally {
      setLoading(false)
    }
  }, [requireToken, onError, q, tag, kindFilter])

  useEffect(() => {
    void load()
  }, [load])

  const onCreate = async (e: FormEvent) => {
    e.preventDefault()
    setPending(true)
    try {
      const token = requireToken()
      const tpl = await createTemplate(
        token,
        {
          title: title.trim(),
          kind,
          moduleId:
            kind === 'video'
              ? 'videogen'
              : kind === 'replicate'
                ? 'replicate'
                : 'imagegen',
          tags: ['user', tag || '产品展示'].filter(Boolean),
        },
        crypto.randomUUID(),
      )
      setTitle('')
      setCreateOpen(false)
      setSelected(tpl)
      await load()
    } catch (err) {
      setError(onError(err))
    } finally {
      setPending(false)
    }
  }

  const openDetail = (t: Template) => setSelected(t)

  const stop = (e: MouseEvent) => {
    e.stopPropagation()
  }

  return (
    <Page
      title="模板中心"
      description="规整卡牌选模板 · 悬停操作 · 点击查看"
      data-nav-enter="fade-up"
      data-nav-exit="fade"
      actions={
        <div className={styles.actions}>
          <IconButton icon={Refresh} aria-label="刷新" onClick={() => void load()} />
          <Button
            variant="primary"
            leadingIcon={<Plus size={14} />}
            onClick={() => setCreateOpen(true)}
          >
            新建模板
          </Button>
        </div>
      }
    >
      <div className={styles.toolbar}>
        <div className={styles.search}>
          <SearchField
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搜索模板…"
            aria-label="搜索模板"
            onClear={() => setQ('')}
          />
        </div>
        <div className={styles.filters} role="group" aria-label="分类">
          {CATEGORIES.map((c) => (
            <Chip key={c.label} active={tag === c.id} onClick={() => setTag(c.id)}>
              {c.label}
            </Chip>
          ))}
        </div>
        <div className={styles.filters} role="group" aria-label="类型">
          {KIND_FILTERS.map((k) => (
            <Chip
              key={k.label}
              active={kindFilter === k.id}
              onClick={() => setKindFilter(k.id)}
            >
              {k.label}
            </Chip>
          ))}
        </div>
        <div className={styles.toolbarEnd}>
          <span className={styles.count}>{items.length}</span>
        </div>
      </div>

      {error ? <p className={styles.errorText}>{error}</p> : null}

      {loading ? (
        <p className={styles.stateBlock}>加载模板墙…</p>
      ) : items.length === 0 ? (
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>暂无模板</p>
          <p>换个筛选，或新建一张</p>
          <div className={styles.emptyActions}>
            <Button variant="primary" onClick={() => setCreateOpen(true)}>
              新建模板
            </Button>
          </div>
        </div>
      ) : (
        <div className={styles.wall}>
          {items.map((t, i) => {
            const on = selected?.id === t.id
            return (
              <article
                key={t.id}
                className={`${styles.card} ${cardTone(t.kind)}${on ? ` ${styles.cardOn}` : ''}`}
                style={
                  {
                    animationDelay: `${Math.min(i, 14) * 24}ms`,
                  } as CSSProperties
                }
              >
                <button
                  type="button"
                  className={styles.hit}
                  onClick={() => openDetail(t)}
                  aria-pressed={on}
                  aria-label={t.title}
                >
                  {t.thumbUrl ? (
                    <img className={styles.media} src={t.thumbUrl} alt="" loading="lazy" />
                  ) : (
                    <span className={styles.mediaFallback}>{KIND_LABEL[t.kind]}</span>
                  )}
                  <span className={styles.scrim}>
                    <span className={styles.title}>{t.title}</span>
                    <span className={styles.meta}>
                      {categoryOf(t)} · {KIND_LABEL[t.kind]}
                    </span>
                  </span>
                </button>
                <div className={styles.hoverBar}>
                  <button
                    type="button"
                    className={styles.hoverBtn}
                    onClick={(e) => {
                      stop(e)
                      openDetail(t)
                    }}
                  >
                    <Sparkles size={13} />
                    使用
                  </button>
                  <button
                    type="button"
                    className={`${styles.hoverBtn} ${styles.hoverIcon}`}
                    aria-label="查看详情"
                    onClick={(e) => {
                      stop(e)
                      openDetail(t)
                    }}
                  >
                    <Eye size={14} />
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}

      <Drawer
        open={createOpen}
        title="新建模板"
        onClose={() => setCreateOpen(false)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              取消
            </Button>
            <Button
              variant="primary"
              disabled={pending || !title.trim()}
              onClick={() => {
                const form = document.getElementById('tpl-create-form') as HTMLFormElement | null
                form?.requestSubmit()
              }}
            >
              {pending ? '创建中…' : '创建'}
            </Button>
          </>
        }
      >
        <form
          id="tpl-create-form"
          className={styles.formGrid}
          onSubmit={(e) => void onCreate(e)}
        >
          <Field label="标题" htmlFor="tpl-title">
            <Input
              id="tpl-title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
            />
          </Field>
          <Field label="类型" htmlFor="tpl-kind">
            <Select
              id="tpl-kind"
              value={kind}
              onChange={(e) =>
                setKind(e.target.value as 'image' | 'video' | 'replicate')
              }
            >
              <option value="image">图片</option>
              <option value="video">视频</option>
              <option value="replicate">复刻</option>
            </Select>
          </Field>
        </form>
      </Drawer>

      <Drawer
        open={selected != null}
        title={selected?.title ?? '模板详情'}
        description={selected ? KIND_LABEL[selected.kind] : undefined}
        onClose={() => setSelected(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setSelected(null)}>
              关闭
            </Button>
            <Button variant="primary" leadingIcon={<Sparkles size={14} />}>
              使用模板
            </Button>
          </>
        }
      >
        {selected ? (
          <div className={styles.detail}>
            <div
              className={`${styles.detailHero}${selected.kind === 'video' ? ` ${styles.detailHeroVideo}` : ''}`}
            >
              {selected.thumbUrl ? (
                <img src={selected.thumbUrl} alt="" />
              ) : (
                <div className={styles.detailHeroFallback}>{KIND_LABEL[selected.kind]}</div>
              )}
              <div className={styles.detailScrim}>
                <p className={styles.detailScrimTitle}>{selected.title}</p>
              </div>
            </div>
            <div className={styles.detailMeta}>
              <div className={styles.detailRow}>
                <span className={styles.detailLabel}>类型</span>
                <span className={styles.detailValue}>{KIND_LABEL[selected.kind]}</span>
              </div>
              <div className={styles.detailRow}>
                <span className={styles.detailLabel}>分类</span>
                <span className={styles.detailValue}>{categoryOf(selected)}</span>
              </div>
              <div className={styles.detailRow}>
                <span className={styles.detailLabel}>绑定能力</span>
                <span className={styles.detailValue}>
                  {selected.moduleId}
                  {selected.featureId ? ` / ${selected.featureId}` : ''}
                </span>
              </div>
              <div className={styles.detailRow}>
                <span className={styles.detailLabel}>标签</span>
                <span className={styles.detailValue}>
                  {selected.tags.length ? (
                    <span className={styles.tagRow}>
                      {selected.tags.map((tg) => (
                        <Badge key={tg} tone="neutral">
                          {tg}
                        </Badge>
                      ))}
                    </span>
                  ) : (
                    '—'
                  )}
                </span>
              </div>
            </div>
          </div>
        ) : null}
      </Drawer>
    </Page>
  )
}
