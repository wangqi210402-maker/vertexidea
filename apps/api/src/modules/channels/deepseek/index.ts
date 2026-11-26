export { DEEPSEEK_SEED } from './models.seed.js'
export { createDeepseekAdapter } from './adapter.js'
export * as deepseekHttp from './http.js'
export {
  recognizeDeepSeekImages,
  buildDeepSeekRecognitionBody,
  DEEPSEEK_RECOGNITION_MODEL,
  DEEPSEEK_RECOGNITION_TIMEOUT_MS,
  DEEPSEEK_RECOGNITION_MAX_TOKENS,
  DEEPSEEK_IMAGE_URL_MAX_CHARS,
  type DeepSeekRecognitionInput,
  type DeepSeekImageDetail,
} from './recognize.js'
