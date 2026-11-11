/**
 * Per-model text capability table — lives on `capabilities` JSON.
 * Pricing does not read these flags; the admin price row shows them.
 */

export type TextModelCapabilities = {
  /** Accepts image input. */
  vision?: boolean
  /** Accepts video input. */
  videoUnderstand?: boolean
  /** Exposes a thinking / reasoning mode. */
  thinking?: boolean
}

const LABEL: Record<keyof TextModelCapabilities, string> = {
  vision: '视觉',
  videoUnderstand: '视频理解',
  thinking: '思考',
}

export function parseTextCapabilities(
  raw: Record<string, unknown> | null | undefined,
): TextModelCapabilities {
  if (!raw) return {}
  return {
    vision: raw.vision === true ? true : undefined,
    videoUnderstand: raw.videoUnderstand === true ? true : undefined,
    thinking: raw.thinking === true ? true : undefined,
  }
}

/** Chinese labels for flags that are on. Empty when the table has none. */
export function textCapabilityLabels(caps: TextModelCapabilities): string[] {
  const out: string[] = []
  if (caps.vision) out.push(LABEL.vision)
  if (caps.videoUnderstand) out.push(LABEL.videoUnderstand)
  if (caps.thinking) out.push(LABEL.thinking)
  return out
}
