import type { VideogenReverseResult } from '@vertexidea/shared'

const NAME_MAX = 40

function asBool(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value
  if (value === 'true') return true
  if (value === 'false') return false
  return fallback
}

function jsonObject(raw: string): Record<string, unknown> {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const body = (fenced?.[1] ?? raw).trim()
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  if (start < 0 || end <= start) {
    throw new Error('视频反推未返回 JSON')
  }
  const parsed: unknown = JSON.parse(body.slice(start, end + 1))
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('视频反推未返回 JSON')
  }
  return parsed as Record<string, unknown>
}

function parseFallback(raw: string): VideogenReverseResult | null {
  const fenced = raw.match(/```(?:text|markdown)?\s*([\s\S]*?)```/i)
  const text = (fenced?.[1] ?? raw).trim()
  const match = text.match(
    /^name:\s*(.+)\r?\nneedsDialogue:\s*(true|false)\r?\ngenerateAudio:\s*(true|false)\r?\n\r?\n([\s\S]+)$/i,
  )
  if (!match?.[4]) return null
  const prompt = match[4].trim()
  if (!prompt) return null
  const nameRaw = match[1]?.trim() ?? ''
  return {
    name: (nameRaw || '视频换鞋').slice(0, NAME_MAX),
    prompt,
    needsDialogue: match[2]?.toLowerCase() === 'true',
    generateAudio: match[3]?.toLowerCase() === 'true',
  }
}

export function parseVideogenReverseResult(raw: string): VideogenReverseResult {
  const text = raw.trim()
  if (!text) throw new Error('视频反推未返回内容')
  try {
    const data = jsonObject(text)
    const prompt = typeof data.prompt === 'string' ? data.prompt.trim() : ''
    if (!prompt) throw new Error('视频反推未返回提示词')
    const nameRaw = typeof data.name === 'string' ? data.name.trim() : ''
    return {
      name: (nameRaw || '视频换鞋').slice(0, NAME_MAX),
      prompt,
      needsDialogue: asBool(data.needsDialogue, false),
      generateAudio: asBool(data.generateAudio, true),
    }
  } catch (err) {
    const fallback = parseFallback(text)
    if (fallback) return fallback
    if (err instanceof Error && err.message.startsWith('视频反推')) throw err
    throw new Error('视频反推未返回 JSON')
  }
}
