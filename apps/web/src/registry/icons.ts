import type { ComponentType } from 'react'
import { Copy, Folder, HelpCircle, Home, Image, Layers, List, Package, User, Video, Wallet, type IconProps } from '@vertexidea/ui'

const ICON_MAP: Record<string, ComponentType<IconProps>> = {
  home: Home,
  copy: Copy,
  image: Image,
  video: Video,
  package: Package,
  layers: Layers,
  folder: Folder,
  list: List,
  user: User,
  wallet: Wallet,
  help: HelpCircle,
}

export function resolveNavIcon(
  key: string,
): ComponentType<IconProps> | undefined {
  return ICON_MAP[key]
}
