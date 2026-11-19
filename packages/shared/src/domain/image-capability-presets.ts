/**
 * Documented image capability tables for seeded catalog rows.
 * Sources: APIMart docs (docs.apimart.ai), Volcengine Ark Seedream 5.0,
 * Google Nano Banana 2.1 (max 14 images/prompt), OpenAI Images edit (max 16),
 * Tencent Seedream 5.0 guide (Pro/Flash 10, Lite 14).
 */
import type { ImageModelCapabilities } from './image-capabilities.js'

/** GPT-Image-2 / 2.5 family (APIMart + compatible gateways). */
export const CAPS_GPT_IMAGE_25: ImageModelCapabilities = {
  sizeWire: 'aspect_and_resolution',
  aspectRatios: [
    'auto',
    '1:1',
    '3:2',
    '2:3',
    '4:3',
    '3:4',
    '5:4',
    '4:5',
    '16:9',
    '9:16',
    '2:1',
    '1:2',
    '21:9',
    '9:21',
    '3:1',
    '1:3',
  ],
  defaultAspectRatio: '1:1',
  resolutions: ['1k', '2k', '4k'],
  defaultResolution: '1k',
  seed: true,
  maxInputImages: 16,
}

/**
 * GPT-Image-2.6 Flare / Sunburst (APIMart).
 * Size table matches 2.5. Resolutions are lowercase `1k` / `2k` / `4k`.
 * Up to 16 reference images. `quality` and `complexity` are request fields,
 * not geometry. The 2.6 docs do not list a seed.
 */
export const CAPS_GPT_IMAGE_26: ImageModelCapabilities = {
  sizeWire: 'aspect_and_resolution',
  aspectRatios: [
    'auto',
    '1:1',
    '3:2',
    '2:3',
    '4:3',
    '3:4',
    '5:4',
    '4:5',
    '16:9',
    '9:16',
    '2:1',
    '1:2',
    '21:9',
    '9:21',
    '3:1',
    '1:3',
  ],
  defaultAspectRatio: '1:1',
  resolutions: ['1k', '2k', '4k'],
  defaultResolution: '1k',
  maxInputImages: 16,
}

/** Nano Banana 2 (`gemini-3.1-flash-image-preview`). */
export const CAPS_NANO_BANANA_2: ImageModelCapabilities = {
  sizeWire: 'aspect_and_resolution',
  aspectRatios: [
    'auto',
    '1:1',
    '3:2',
    '2:3',
    '4:3',
    '3:4',
    '16:9',
    '9:16',
    '5:4',
    '4:5',
    '21:9',
    '1:4',
    '4:1',
    '1:8',
    '8:1',
  ],
  defaultAspectRatio: '1:1',
  resolutions: ['0.5K', '1K', '2K', '4K'],
  defaultResolution: '1K',
  maxInputImages: 14,
}

/** Nano Banana 2.1 (`gemini-nano-banana-2.1`). */
export const CAPS_NANO_BANANA_21: ImageModelCapabilities = {
  sizeWire: 'aspect_and_resolution',
  aspectRatios: [
    'auto',
    '1:1',
    '2:3',
    '3:2',
    '3:4',
    '4:3',
    '4:5',
    '5:4',
    '9:16',
    '16:9',
    '21:9',
    '1:4',
    '4:1',
    '1:8',
    '8:1',
  ],
  defaultAspectRatio: '1:1',
  resolutions: ['1K', '2K', '4K'],
  defaultResolution: '1K',
  maxInputImages: 14,
}

/** Nano Banana Pro (`gemini-3-pro-image-preview`). */
export const CAPS_NANO_BANANA_PRO: ImageModelCapabilities = {
  sizeWire: 'aspect_and_resolution',
  aspectRatios: [
    'auto',
    '1:1',
    '2:3',
    '3:2',
    '3:4',
    '4:3',
    '4:5',
    '5:4',
    '9:16',
    '16:9',
    '21:9',
  ],
  defaultAspectRatio: '1:1',
  resolutions: ['1K', '2K', '4K'],
  defaultResolution: '1K',
  maxInputImages: 14,
}

/**
 * Seedream 5.5 on APIMart (`seedream-5-5`).
 * Image generation: 0–10 refs, aspects plus 1K / 1.5K / 2K, `n` must be 1.
 * Default tier is 2K. No seed. `size: "auto"` is a 2K alias, not an aspect.
 */
export const CAPS_SEEDREAM_55_APIMART: ImageModelCapabilities = {
  sizeWire: 'aspect_and_resolution',
  aspectRatios: [
    '1:1',
    '4:3',
    '3:4',
    '16:9',
    '9:16',
    '3:2',
    '2:3',
    '21:9',
    '2:1',
    '1:2',
  ],
  defaultAspectRatio: '1:1',
  resolutions: ['1K', '1.5K', '2K'],
  defaultResolution: '2K',
  maxInputImages: 10,
  maxOutputImages: 1,
}

/** Seedream 5.0 Pro on APIMart (`seedream-5-0-pro`). */
export const CAPS_SEEDREAM_50_PRO_APIMART: ImageModelCapabilities = {
  sizeWire: 'aspect_and_resolution',
  aspectRatios: [
    'auto',
    '1:1',
    '4:3',
    '3:4',
    '16:9',
    '9:16',
    '3:2',
    '2:3',
    '2:1',
    '1:2',
    '21:9',
  ],
  defaultAspectRatio: '1:1',
  resolutions: ['1K', '1.5K', '2K'],
  defaultResolution: '1K',
  seed: true,
  maxInputImages: 10,
}

/**
 * Volcengine Ark Seedream 5.0 Pro/Flash — `size` is resolution tier or WxH;
 * no aspect_ratio field. Pixel map used when aspect is selected.
 */
const SEEDREAM_ARK_PIXELS: NonNullable<ImageModelCapabilities['pixelSizes']> = {
  '1K': {
    '1:1': '1024x1024',
    '4:3': '1152x864',
    '3:4': '864x1152',
    '16:9': '1424x800',
    '9:16': '800x1424',
    '3:2': '1248x832',
    '2:3': '832x1248',
    '21:9': '1568x672',
  },
  '1.5K': {
    '1:1': '1536x1536',
    '4:3': '1792x1344',
    '3:4': '1344x1792',
    '16:9': '2048x1152',
    '9:16': '1152x2048',
    '3:2': '1872x1248',
    '2:3': '1248x1872',
    '21:9': '2352x1008',
  },
  '2K': {
    '1:1': '2048x2048',
    '4:3': '2368x1776',
    '3:4': '1776x2368',
    '16:9': '2816x1584',
    '9:16': '1584x2816',
    '3:2': '2496x1664',
    '2:3': '1664x2496',
    '21:9': '3136x1344',
  },
}

export const CAPS_SEEDREAM_ARK_PRO: ImageModelCapabilities = {
  sizeWire: 'resolution_as_size',
  aspectRatios: ['1:1', '4:3', '3:4', '16:9', '9:16', '3:2', '2:3', '21:9'],
  defaultAspectRatio: '1:1',
  resolutions: ['1K', '1.5K', '2K'],
  defaultResolution: '2K',
  pixelSizes: SEEDREAM_ARK_PIXELS,
  seed: true,
  maxInputImages: 10,
}

/** Seedream 5.0 Lite / base tiers (2K / 3K / 4K) via Ark-style size. */
const SEEDREAM_LITE_PIXELS: NonNullable<ImageModelCapabilities['pixelSizes']> = {
  '2K': {
    '1:1': '2048x2048',
    '4:3': '2304x1728',
    '3:4': '1728x2304',
    '16:9': '2848x1600',
    '9:16': '1600x2848',
    '3:2': '2496x1664',
    '2:3': '1664x2496',
    '21:9': '3136x1344',
  },
  '3K': {
    '1:1': '3072x3072',
    '4:3': '3456x2592',
    '3:4': '2592x3456',
    '16:9': '4096x2304',
    '9:16': '2304x4096',
    '3:2': '3744x2496',
    '2:3': '2496x3744',
    '21:9': '4704x2016',
  },
  '4K': {
    '1:1': '4096x4096',
    '4:3': '4704x3520',
    '3:4': '3520x4704',
    '16:9': '5504x3040',
    '9:16': '3040x5504',
    '3:2': '4992x3328',
    '2:3': '3328x4992',
    '21:9': '6240x2656',
  },
}

export const CAPS_SEEDREAM_ARK_LITE: ImageModelCapabilities = {
  sizeWire: 'resolution_as_size',
  aspectRatios: ['1:1', '4:3', '3:4', '16:9', '9:16', '3:2', '2:3', '21:9'],
  defaultAspectRatio: '1:1',
  resolutions: ['2K', '3K', '4K'],
  defaultResolution: '2K',
  pixelSizes: SEEDREAM_LITE_PIXELS,
  seed: true,
  maxInputImages: 14,
}

/**
 * Qwen Image via Seedream-compatible path on 奇星 — treat like Ark size tiers
 * until a dedicated capability doc is wired.
 */
export const CAPS_QWEN_IMAGE: ImageModelCapabilities = {
  ...CAPS_SEEDREAM_ARK_PRO,
}

/**
 * Gemini image via `generateContent` on 奇星 — adapter does not yet map
 * size/aspect; keep empty so UI stays honest (disabled), not fake.
 */
export const CAPS_GEMINI_IMAGE_UNWIRED: ImageModelCapabilities = {}
