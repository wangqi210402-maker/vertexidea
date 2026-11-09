import type { VideogenMode } from '@vertexidea/shared'

export type VideogenMediaRef = {
  url: string
  kind: 'image' | 'video'
  /** 1-based index within kind (@图片N or @视频N). */
  index: number
  role: 'shoe' | 'apparel' | 'face' | 'video'
  /** Prompt token e.g. `@图片3`. */
  token: string
}

export type VideogenRefBinding = {
  mode: VideogenMode
  images: VideogenMediaRef[]
  videos: VideogenMediaRef[]
  /** Chinese legend injected into reverse system + user text. */
  slotLegend: string
  /** Short labels for each media part in the Gemini user message. */
  userPartLabels: string[]
}

function rangeLabel(start: number, count: number, prefix: string): string {
  if (count <= 0) return ''
  if (count === 1) return `${prefix}${start}`
  return `${prefix}${start}–${start + count - 1}`
}

function roleLine(
  tokenRange: string,
  role: 'shoe' | 'apparel' | 'face' | 'video',
  count: number,
): string {
  if (role === 'shoe') {
    return `${tokenRange}：鞋子参考（${count} 张）。同款同色目标鞋的多视角/细节参考板，不代表多双鞋；鞋款与配色以这些图为准。`
  }
  if (role === 'apparel') {
    return `${tokenRange}：衣服参考（${count} 张）。只继承服装版型、材质、配色与穿搭气质；不代表多套衣服。`
  }
  if (role === 'face') {
    return `${tokenRange}：人脸参考（${count} 张）。只继承人物外貌与五官气质；不代表多个人。`
  }
  return `${tokenRange}：模板参考视频（${count} 条）。只继承运镜、节奏、时长与场景空间氛围；不继承视频中将被替换的鞋款。场景跟参考视频。`
}

/**
 * Build ordered multimodal refs + Chinese slot legend from actual upload counts.
 * Order: shoe → apparel → face → video (continuous @图片N, then @视频N).
 */
export function buildVideogenRefBinding(input: {
  mode: VideogenMode
  shoeUrls: string[]
  apparelUrls?: string[]
  faceUrls?: string[]
  videoUrls: string[]
}): VideogenRefBinding {
  const shoeUrls = input.shoeUrls.map((u) => u.trim()).filter(Boolean)
  const apparelUrls = (input.apparelUrls ?? [])
    .map((u) => u.trim())
    .filter(Boolean)
  const faceUrls = (input.faceUrls ?? []).map((u) => u.trim()).filter(Boolean)
  const videoUrls = input.videoUrls.map((u) => u.trim()).filter(Boolean)

  if (shoeUrls.length < 1) throw new Error('缺少鞋子参考图')
  if (videoUrls.length < 1) throw new Error('缺少参考视频')

  const images: VideogenMediaRef[] = []
  const videos: VideogenMediaRef[] = []
  const legendParts: string[] = []
  const userPartLabels: string[] = []

  let imageIndex = 1

  const pushGroup = (
    urls: string[],
    role: 'shoe' | 'apparel' | 'face',
  ): void => {
    if (urls.length === 0) return
    const start = imageIndex
    for (const url of urls) {
      const token = `@图片${imageIndex}`
      images.push({ url, kind: 'image', index: imageIndex, role, token })
      userPartLabels.push(`以下为 ${token}（${roleLabel(role)}）`)
      imageIndex += 1
    }
    const tokenRange = rangeLabel(start, urls.length, '@图片')
    legendParts.push(roleLine(tokenRange, role, urls.length))
  }

  pushGroup(shoeUrls, 'shoe')
  if (input.mode === 'shoe_apparel' || input.mode === 'shoe_apparel_face') {
    if (apparelUrls.length < 1) throw new Error('当前模式缺少衣服参考图')
    pushGroup(apparelUrls, 'apparel')
  }
  if (input.mode === 'shoe_face' || input.mode === 'shoe_apparel_face') {
    if (faceUrls.length < 1) throw new Error('当前模式缺少人脸参考图')
    pushGroup(faceUrls, 'face')
  }

  let videoIndex = 1
  for (const url of videoUrls) {
    const token = `@视频${videoIndex}`
    videos.push({
      url,
      kind: 'video',
      index: videoIndex,
      role: 'video',
      token,
    })
    userPartLabels.push(`以下为 ${token}（模板参考视频）`)
    videoIndex += 1
  }
  const videoRange = rangeLabel(1, videoUrls.length, '@视频')
  legendParts.push(
    `${videoRange}：模板参考视频。只继承运镜、节奏、时长与场景空间氛围；不继承将被替换的鞋款` +
      (input.mode.includes('apparel') ? '、服装' : '') +
      (input.mode.includes('face') ? '、人脸' : '') +
      '。场景跟参考视频。',
  )

  return {
    mode: input.mode,
    images,
    videos,
    slotLegend: legendParts.join('\n'),
    userPartLabels,
  }
}

function roleLabel(role: 'shoe' | 'apparel' | 'face'): string {
  if (role === 'shoe') return '鞋子参考'
  if (role === 'apparel') return '衣服参考'
  return '人脸参考'
}
