import type { VideogenMode } from '@vertexidea/shared'

export type VideogenImageRole = 'shoe' | 'apparel' | 'face' | 'background'

export type VideogenMediaRef = {
  url: string
  kind: 'image' | 'video'
  /** 1-based index within kind (@图片N or @视频N). */
  index: number
  role: VideogenImageRole | 'video'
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
  role: VideogenImageRole,
  count: number,
): string {
  if (role === 'shoe') {
    return `${tokenRange}：鞋子参考（${count} 张）。同款同色目标鞋的多视角/细节参考板，不代表多双鞋；鞋款与配色以这些图为准。`
  }
  if (role === 'apparel') {
    return `${tokenRange}：衣服参考（${count} 张）。只继承服装版型、材质、配色与穿搭气质；不代表多套衣服。`
  }
  if (role === 'face') {
    return `${tokenRange}：模特参考（${count} 张）。只继承人物外貌与五官气质；不带入图里的鞋、衣服和背景。`
  }
  return `${tokenRange}：场景参考（${count} 张）。只继承空间、光线与环境。`
}

function roleLabel(role: VideogenImageRole): string {
  if (role === 'shoe') return '鞋子参考'
  if (role === 'apparel') return '衣服参考'
  if (role === 'face') return '模特参考'
  return '场景参考'
}

/**
 * Build ordered multimodal refs + Chinese slot legend from actual uploads.
 * Order: shoe → apparel → model → background → video.
 * Empty groups are omitted. Smart mode does not require a shoe.
 */
export function buildVideogenRefBinding(input: {
  mode: VideogenMode
  shoeUrls: string[]
  apparelUrls?: string[]
  faceUrls?: string[]
  backgroundUrls?: string[]
  videoUrls: string[]
}): VideogenRefBinding {
  const shoeUrls = input.shoeUrls.map((u) => u.trim()).filter(Boolean)
  const apparelUrls = (input.apparelUrls ?? [])
    .map((u) => u.trim())
    .filter(Boolean)
  const faceUrls = (input.faceUrls ?? []).map((u) => u.trim()).filter(Boolean)
  const backgroundUrls = (input.backgroundUrls ?? [])
    .map((u) => u.trim())
    .filter(Boolean)
  const videoUrls = input.videoUrls.map((u) => u.trim()).filter(Boolean)
  const smart = input.mode === 'smart'

  if (videoUrls.length < 1) throw new Error('缺少参考视频')
  if (!smart && shoeUrls.length < 1) throw new Error('缺少鞋子参考图')

  const images: VideogenMediaRef[] = []
  const videos: VideogenMediaRef[] = []
  const legendParts: string[] = []
  const userPartLabels: string[] = []

  let imageIndex = 1

  const pushGroup = (urls: string[], role: VideogenImageRole): void => {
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

  const includeApparel =
    smart ||
    input.mode === 'shoe_apparel' ||
    input.mode === 'shoe_apparel_face'
  const includeFace =
    smart || input.mode === 'shoe_face' || input.mode === 'shoe_apparel_face'

  if (!smart && includeApparel && apparelUrls.length < 1) {
    throw new Error('当前模式缺少衣服参考图')
  }
  if (!smart && includeFace && faceUrls.length < 1) {
    throw new Error('当前模式缺少人脸参考图')
  }

  pushGroup(shoeUrls, 'shoe')
  if (includeApparel) pushGroup(apparelUrls, 'apparel')
  if (includeFace) pushGroup(faceUrls, 'face')
  if (smart) pushGroup(backgroundUrls, 'background')

  if (images.length < 1) {
    throw new Error('请至少上传鞋子、模特、服装、场景中的一类')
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
    userPartLabels.push(`以下为 ${token}（参考视频）`)
    videoIndex += 1
  }
  const videoRange = rangeLabel(1, videoUrls.length, '@视频')
  const replaced: string[] = []
  if (images.some((img) => img.role === 'shoe')) replaced.push('鞋款')
  if (images.some((img) => img.role === 'apparel')) replaced.push('服装')
  if (images.some((img) => img.role === 'face')) replaced.push('人物')
  const hasBackground = images.some((img) => img.role === 'background')
  legendParts.push(
    `${videoRange}：参考视频，是待编辑的成片。只继承运镜、节奏、时长` +
      (hasBackground ? '' : '与场景空间氛围') +
      `；不继承将被替换的${replaced.join('、') || '内容'}。` +
      (hasBackground ? '场景以场景参考图为准。' : '场景跟参考视频。') +
      '图例里没有的槽位跟随这条参考视频，不得编造。',
  )

  return {
    mode: input.mode,
    images,
    videos,
    slotLegend: legendParts.join('\n'),
    userPartLabels,
  }
}
