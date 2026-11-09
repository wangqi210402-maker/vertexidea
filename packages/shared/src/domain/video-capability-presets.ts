/**
 * Documented video capability tables for seeded catalog rows.
 * Sources: APIMart docs (docs.apimart.ai seedance-2.5 / wan3.0-video);
 * Seedance 2.0 multimodal refs (≤9 images / ≤3 videos / ≤12 files total);
 * Wan 2.6 R2V family (≤5 image+video refs combined) applied to wan3.0 until
 * channel docs override.
 */
import type { VideoModelCapabilities } from './video-capabilities.js'

/**
 * APIMart `seedance-2.5` — POST /v1/videos/generations.
 * size = aspect (adaptive default); resolution 480p|720p|1080p (no 4k);
 * duration 4–30 or -1; generate_audio default true.
 */
export const CAPS_SEEDANCE_25_APIMART: VideoModelCapabilities = {
  sizeWire: 'size_as_aspect',
  aspectRatios: ['adaptive', '16:9', '4:3', '1:1', '3:4', '9:16', '21:9'],
  defaultAspectRatio: 'adaptive',
  resolutions: ['480p', '720p', '1080p'],
  defaultResolution: '720p',
  durations: [4, 5, 6, 8, 10, 12, 15, 20, 25, 30],
  defaultDuration: 5,
  minDuration: 4,
  maxDuration: 30,
  durationAuto: true,
  generateAudio: true,
  defaultGenerateAudio: true,
  seed: true,
  maxReferenceImages: 9,
  maxReferenceVideos: 3,
  maxReferenceFiles: 12,
}

/**
 * APIMart `wan3.0-video` (+ prime via qualityTiers) — same geometry wire as Seedance,
 * but resolution enums are uppercase (`480P`…) and duration min is 2s; no 21:9.
 */
export const CAPS_WAN30_VIDEO_APIMART: VideoModelCapabilities = {
  sizeWire: 'size_as_aspect',
  aspectRatios: ['adaptive', '16:9', '4:3', '1:1', '3:4', '9:16'],
  defaultAspectRatio: 'adaptive',
  resolutions: ['480P', '720P', '1080P'],
  defaultResolution: '720P',
  durations: [2, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30],
  defaultDuration: 5,
  minDuration: 2,
  maxDuration: 30,
  durationAuto: true,
  generateAudio: true,
  defaultGenerateAudio: true,
  maxReferenceImages: 5,
  maxReferenceVideos: 3,
  maxReferenceFiles: 5,
}

/**
 * Qixing Ark Seedance 2.5 — ratio wire; generateAudio on the same row.
 * Geometry enums are channel-specific; keep duration/audio honest until Ark docs
 * are wired into a fuller table.
 */
export const CAPS_SEEDANCE_25_QIXING: VideoModelCapabilities = {
  sizeWire: 'ratio',
  aspectRatios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'],
  defaultAspectRatio: '16:9',
  durations: [4, 5, 6, 8, 10, 12, 15],
  defaultDuration: 5,
  minDuration: 4,
  maxDuration: 15,
  generateAudio: true,
  defaultGenerateAudio: true,
  maxReferenceImages: 9,
  maxReferenceVideos: 3,
  maxReferenceFiles: 12,
}
