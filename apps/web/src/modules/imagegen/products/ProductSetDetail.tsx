import { useEffect, useState } from 'react'
import type { ProductSetDetail as ProductSetDetailDto } from '@vertexidea/shared'
import { Button, cx } from '@vertexidea/ui'
import { fetchProductSet } from '../../../api/resources'
import { useApiGuard } from '../../../hooks/useApiGuard'
import styles from '../imagegen.module.css'

type Props = {
  group: string
  setId: string
  onBack: () => void
}

export function ProductSetDetail({ group, setId, onBack }: Props) {
  const { requireToken, onError } = useApiGuard()
  const [detail, setDetail] = useState<ProductSetDetailDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    void (async () => {
      try {
        const token = requireToken()
        const data = await fetchProductSet(token, group, setId)
        if (!cancelled) setDetail(data)
      } catch (err) {
        if (!cancelled) setError(onError(err))
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [group, setId, requireToken, onError])

  return (
    <div className={styles.setDetail}>
      <div className={styles.setDetailHead}>
        <Button variant="ghost" onClick={onBack}>
          返回套图墙
        </Button>
        <div className={styles.setDetailTitleBlock}>
          <h2 className={styles.setDetailTitle}>
            {detail?.name ?? setId}
          </h2>
          <p className={styles.setDetailMeta}>
            {group}
            {detail ? ` · ${detail.count} 张` : ''}
          </p>
        </div>
      </div>

      {loading ? (
        <p className={styles.loading}>正在载入套图…</p>
      ) : error ? (
        <p className={styles.empty} role="alert">
          {error}
        </p>
      ) : !detail || detail.scenes.length === 0 ? (
        <p className={styles.empty}>该套暂无场景</p>
      ) : (
        <div className={styles.masonry}>
          {detail.scenes.map((sc, i) => (
            <article
              key={`${sc.name}-${i}`}
              className={cx(styles.card, styles.hSquare)}
              style={{ animationDelay: `${Math.min(i, 14) * 28}ms` }}
              onClick={() => setPreviewUrl(sc.imageUrl ?? sc.thumbUrl)}
            >
              <img
                className={styles.cardMediaImg}
                src={sc.thumbUrl}
                alt=""
                loading="lazy"
              />
              <div className={styles.cardMeta}>
                <span className={styles.cardTitle}>{sc.name}</span>
              </div>
            </article>
          ))}
        </div>
      )}

      {previewUrl ? (
        <div
          className={styles.previewScrim}
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewUrl(null)}
        >
          <img className={styles.previewImg} src={previewUrl} alt="" />
        </div>
      ) : null}
    </div>
  )
}
