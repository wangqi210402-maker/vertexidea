/** Metadata for pluggable generation pipelines (no secrets). */

export type GenerationPipelineId =
  | 'reference_swap'
  | 'stub'
  | 'white_bg'
  | 'model_white'
  | 'buyer_show'

export type GenerationPipelineMeta = {
  id: GenerationPipelineId
  /** Feature ids this pipeline serves within a module. */
  features: readonly string[]
  /** Whether worker runs vision recognition before generate. */
  requiresRecognition: boolean
  defaultImageModelKey?: string
}

/** Effectgen feature → pipeline meta (public; no secrets). */
export const EFFECTGEN_PIPELINE_META: readonly GenerationPipelineMeta[] = [
  {
    id: 'reference_swap',
    features: ['effect'],
    requiresRecognition: true,
    defaultImageModelKey: 'gemini-nano-banana-2.1',
  },
  {
    id: 'stub',
    features: ['boots'],
    requiresRecognition: false,
  },
  {
    id: 'white_bg',
    features: ['white-bg'],
    requiresRecognition: true,
    defaultImageModelKey: 'gemini-nano-banana-2.1',
  },
  {
    id: 'model_white',
    features: ['model-white'],
    requiresRecognition: true,
    defaultImageModelKey: 'gemini-nano-banana-2.1',
  },
  {
    id: 'buyer_show',
    features: ['buyer-show'],
    requiresRecognition: true,
    defaultImageModelKey: 'gemini-nano-banana-2.1',
  },
] as const
