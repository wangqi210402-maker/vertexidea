import {
  getVertexProduct,
  VERTEX_BUYER_SHOW_CODE,
  VERTEX_MODEL_WHITE_CODE,
  VERTEX_REPLACE_CODE,
  VERTEX_WHITE_BG_CODE,
  type VertexProductDef,
} from '@vertexidea/shared'

/** Imagegen feature id → vertex product code (single binding point). */
const FEATURE_PRODUCT: Record<string, string> = {
  'one-to-one-replace': VERTEX_REPLACE_CODE,
  'bg-replace': VERTEX_MODEL_WHITE_CODE,
  'buyer-show': VERTEX_BUYER_SHOW_CODE,
  'white-bg': VERTEX_WHITE_BG_CODE,
}

export function productCodeForImagegenFeature(
  featureId: string,
): string | undefined {
  return FEATURE_PRODUCT[featureId]
}

export function vertexProductForImagegenFeature(
  featureId: string,
): VertexProductDef | undefined {
  const code = productCodeForImagegenFeature(featureId)
  return code ? getVertexProduct(code) : undefined
}

export function isVertexProductFeature(featureId: string): boolean {
  return productCodeForImagegenFeature(featureId) != null
}
