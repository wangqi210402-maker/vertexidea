import type { ModelModality } from '@vertexidea/shared'

/**
 * Heuristic: media modalities should not celebrate JSON-only payloads as a
 * green “media ready” success — ops facts stay visible either way.
 */
export function hasMediaEvidence(
  modality: ModelModality,
  responsePreview: string,
): boolean {
  if (modality === 'text') return true
  const raw = responsePreview.trim()
  if (!raw) return false

  if (modality === 'image') {
    if (/data:image\//i.test(raw)) return true
    if (/https?:\/\/[^\s"'\\<>)\]]+\.(png|jpe?g|webp|gif|bmp)(\?|#|$)/i.test(raw)) {
      return true
    }
    if (/"url"\s*:\s*"https?:\/\//i.test(raw) && /image/i.test(raw)) return true
    return false
  }

  if (modality === 'video') {
    if (/data:video\//i.test(raw)) return true
    if (
      /https?:\/\/[^\s"'\\<>)\]]+\.(mp4|webm|mov|m4v|mkv)(\?|#|$)/i.test(raw)
    ) {
      return true
    }
    if (/video[_-]?url|playback/i.test(raw) && /https?:\/\//i.test(raw)) {
      return true
    }
    return false
  }

  // audio
  if (/data:audio\//i.test(raw)) return true
  if (
    /https?:\/\/[^\s"'\\<>)\]]+\.(mp3|wav|ogg|m4a|flac|aac)(\?|#|$)/i.test(raw)
  ) {
    return true
  }
  return false
}

/** Tone for ops chrome — never fake green on JSON-only media. */
export function resultTone(
  modality: ModelModality,
  ok: boolean,
  responsePreview: string,
): 'ok' | 'bad' | 'async' {
  if (!ok) return 'bad'
  if (modality === 'text') return 'ok'
  if (hasMediaEvidence(modality, responsePreview)) return 'ok'
  return 'async'
}
