import type { ComponentType, SVGProps } from 'react'
import { Image } from '@vertexidea/ui'
import {
  MediaAttachSlot,
  SetMediaChip,
  type MediaRef,
} from '../../../components/media-attach'
import type { EffectAttachSelection } from './effect-attach'

type IconType = ComponentType<SVGProps<SVGSVGElement> & { size?: number }>

export type EffectAttachControlProps = {
  label?: string
  icon?: IconType
  selection: EffectAttachSelection | null
  onOpen: () => void
  onClear: () => void
  slotId?: string
  dragGroup?: string
  onReceive?: (asset: MediaRef, fromSlotId: string) => void
}

/**
 * 效果图槽：single → MediaAttachSlot；set → SetMediaChip.
 * Keeps set semantics out of MediaRef / MediaAttachSlot.
 */
export function EffectAttachControl({
  label = '效果图',
  icon = Image,
  selection,
  onOpen,
  onClear,
  slotId = 'effect',
  dragGroup,
  onReceive,
}: EffectAttachControlProps) {
  if (selection?.mode === 'set') {
    return (
      <SetMediaChip
        label={label}
        icon={icon}
        cover={selection.cover}
        members={selection.members}
        name={selection.name}
        onOpen={onOpen}
        onClear={onClear}
      />
    )
  }

  return (
    <MediaAttachSlot
      label={label}
      icon={icon}
      assets={selection?.mode === 'single' ? [selection.ref] : []}
      onOpen={onOpen}
      onRemove={() => onClear()}
      single
      slotId={slotId}
      dragGroup={dragGroup}
      onReceive={onReceive}
    />
  )
}
