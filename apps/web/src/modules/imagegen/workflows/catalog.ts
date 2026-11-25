import type { ImagegenShortcutFeatureId } from '@vertexidea/shared'
import { Copy, Image, Layers, Package, Sparkles, User } from '@vertexidea/ui'

export type WorkflowItem = {
  id: ImagegenShortcutFeatureId
  label: string
  hint: string
  icon: typeof Copy
}

export const IMAGEGEN_WORKFLOWS: readonly WorkflowItem[] = [
  {
    id: 'one-to-one-replace',
    label: '商品替换',
    hint: '效果图换鞋',
    icon: Copy,
  },
  { id: 'product-set', label: '商品套图', hint: '多角度主图', icon: Package },
  { id: 'creative', label: '创意生图', hint: '参考 / 文生图', icon: Sparkles },
  { id: 'bg-replace', label: '白底模特', hint: '站姿 + 坐姿，不固定', icon: Layers },
  { id: 'buyer-show', label: '种草素材', hint: '按说明生成多张', icon: User },
  { id: 'white-bg', label: '白底图', hint: '按角度出齐', icon: Image },
]

const BY_ID = new Map(IMAGEGEN_WORKFLOWS.map((item) => [item.id, item]))

export function workflowById(id: string): WorkflowItem | undefined {
  return BY_ID.get(id as ImagegenShortcutFeatureId)
}
