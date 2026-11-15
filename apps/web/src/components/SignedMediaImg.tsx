import { useEffect, useState, type ImgHTMLAttributes, type ReactNode } from 'react'
import { resolveSignedMediaUrl } from '../lib/signed-url-cache'

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> & {
  /** Tenant object key — stabilizes browser cache across re-signs. */
  objectKey?: string | null
  src: string | null | undefined
  /** Shown when src missing or load fails. */
  fallback?: ReactNode
}

/**
 * `<img>` that reuses a signed URL per objectKey (TTL-aware) and shows
 * fallback on error instead of a silent blank tile.
 *
 * Callers choose the URL: pass thumb for grids/chips, original for lightbox
 * (`displayCompactThumbUrl` / `displayFullUrl` — see MEDIA_THUMBS.md).
 */
export function SignedMediaImg({
  objectKey,
  src,
  fallback = null,
  alt = '',
  onError,
  ...rest
}: Props) {
  const resolved = resolveSignedMediaUrl(objectKey, src)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [resolved])

  if (!resolved || failed) return <>{fallback}</>

  return (
    <img
      {...rest}
      alt={alt}
      src={resolved}
      onError={(e) => {
        setFailed(true)
        onError?.(e)
      }}
    />
  )
}
