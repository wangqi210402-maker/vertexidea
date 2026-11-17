import { fenToYuanString } from '@vertexidea/shared'

export function formatMoney(amountFen: number): string {
  const [yuan, frac] = fenToYuanString(amountFen).split('.')
  return `${Number(yuan).toLocaleString('zh-CN')}.${frac ?? '00'}`
}

export function formatPoints(points: number): string {
  return points.toLocaleString('zh-CN')
}

export function formatDelta(delta: number): string {
  const abs = Math.abs(delta).toLocaleString('zh-CN')
  return delta > 0 ? `+${abs}` : `−${abs}`
}

export function formatRemain(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}
