export {
  type ApiSuccess,
  type ApiError,
  type ApiResponse,
  isApiSuccess,
  isApiError,
  apiSuccess,
  apiError,
} from './envelope.js'

export {
  VertexErrorCode,
  VertexErrorHttpStatus,
  httpStatusForCode,
} from './errors.js'
export type { VertexErrorCode as VertexErrorCodeName } from './errors.js'

export {
  AuthHeader,
  CONTENT_TYPE_JSON,
  CONTENT_TYPE_MULTIPART,
  bearerAuthorization,
  parseBearerToken,
  buildAuthHeaders,
  type AuthHeaderName,
  type AuthenticatedHeaders,
} from './auth.js'

export {
  type Page,
  type PageQuery,
  DEFAULT_PAGE,
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  normalizePageQuery,
  emptyPage,
} from './pagination.js'

export {
  JobStatus,
  JobRole,
  JOB_MAX_OUTPUTS_PHASE_A,
  JOB_BATCH_MAX_UNITS,
  type Job,
  type JobOutput,
  type JobUnitSummary,
  type JobTask,
  type JobTaskState,
  jobSlotPhase,
  type CreateJobRequest,
  type CreateJobBatchRequest,
  type CreateJobBatchResponse,
  type JobListQuery,
  TERMINAL_JOB_STATUSES,
  isTerminalJobStatus,
  resolveExpectedOutputCount,
  normalizeJobCreateInput,
  jobStatusLabelZh,
  isAbnormalJobStatus,
  rollupBatchFromUnits,
} from './job.js'
export {
  singleOutputJobInput,
  type SingleOutputRegenSlot,
} from './job-single-regen.js'
export {
  type CancelJobRequest,
  type CancelJobResult,
  CANCELLABLE_JOB_STATUSES,
  isCancellableJobStatus,
  timelineStepMeansUpstreamSubmitted,
  jobHasUpstreamSubmission,
  uncommittedReserve,
} from './job-cancel.js'
export type { JobRole as JobRoleName } from './job.js'

export {
  JobTimelinePhase,
  JobTimelineStep,
  jobTimelineStepLabelZh,
  timelineStepFromPipelineMessage,
  type JobTimelineEvent,
  type JobTimelinePhase as JobTimelinePhaseName,
  type JobTimelineStep as JobTimelineStepName,
} from './job-timeline.js'

export {
  type BatchCardCell,
  primaryUnitOutput,
  batchCardCells,
  batchCardCount,
} from './job-batch-card.js'

export {
  RealtimeEventType,
  REALTIME_EVENT_TYPES,
  isRealtimeEventType,
  isRealtimeEventEnvelope,
} from './realtime.js'
export type {
  RealtimeEventType as RealtimeEventTypeName,
  RealtimeEventEnvelope,
  JobProgressPayload,
  JobSucceededPayload,
  JobFailedPayload,
  JobChunkPayload,
  HeartbeatPayload,
  JobProgressEvent,
  JobSucceededEvent,
  JobFailedEvent,
  JobChunkEvent,
  HeartbeatEvent,
  RealtimeEvent,
} from './realtime.js'

export { API_BASE, ApiPath, type ApiPathKey } from './paths.js'

export type {
  CatalogProduct,
  AdminProductPrice,
  AdminProductPriceTier,
  UpsertProductPriceRequest,
  ListProductPricesQuery,
} from './product-pricing.js'

export type {
  ProductSetSummary,
  ProductSetScene,
  ProductSetDetail,
  ProductSetListResponse,
} from './product-sets.js'

export {
  VIDEOGEN_WALL_CATEGORIES,
  VIDEOGEN_WALL_DEFAULT_CATEGORY_ID,
  isVideogenWallCategoryId,
} from './video-template-catalog.js'
export type {
  VideogenWallCategory,
  VideoTemplateCatalogResponse,
} from './video-template-catalog.js'

export type {
  ImageSetGroup,
  ImageSetSummary,
  ImageSetScene,
  ImageSetDetail,
  ImageSetListResponse,
  CreateImageSetGroupRequest,
  UpdateImageSetGroupRequest,
  CreateImageSetRequest,
  UpdateImageSetRequest,
  RegisterImageSetSceneRequest,
  RegisterImageSetScenesRequest,
  UpdateImageSetSceneRequest,
} from './image-sets.js'

export {
  LibraryCategoryKind,
  LIBRARY_CATEGORY_KINDS,
  isLibraryCategoryKind,
  LibraryModelSlotRole,
  LIBRARY_MODEL_SLOT_ROLES,
  isLibraryModelSlotRole,
  LibraryGarmentMediaRole,
  LIBRARY_GARMENT_MEDIA_ROLES,
  isLibraryGarmentMediaRole,
  LibrarySceneMediaRole,
  LIBRARY_SCENE_MEDIA_ROLES,
  isLibrarySceneMediaRole,
} from './library.js'
export type {
  LibraryCategoryKind as LibraryCategoryKindName,
  LibraryCategory,
  LibraryCategoryListResponse,
  CreateLibraryCategoryRequest,
  UpdateLibraryCategoryRequest,
  LibraryModelSlotRole as LibraryModelSlotRoleName,
  LibraryGarmentMediaRole as LibraryGarmentMediaRoleName,
  LibrarySceneMediaRole as LibrarySceneMediaRoleName,
  LibraryModelSlot,
  LibraryModelSummary,
  LibraryModelDetail,
  LibraryModelListResponse,
  CreateLibraryModelRequest,
  UpdateLibraryModelRequest,
  RegisterLibraryModelSlotRequest,
  RegisterLibraryModelSlotsRequest,
  LibraryGarmentMedia,
  LibraryGarmentSummary,
  LibraryGarmentDetail,
  LibraryGarmentListResponse,
  CreateLibraryGarmentRequest,
  UpdateLibraryGarmentRequest,
  RegisterLibraryGarmentMediaRequest,
  RegisterLibraryGarmentMediaListRequest,
  LibrarySceneMedia,
  LibrarySceneSummary,
  LibrarySceneDetail,
  LibrarySceneListResponse,
  CreateLibrarySceneRequest,
  UpdateLibrarySceneRequest,
  RegisterLibrarySceneMediaRequest,
  RegisterLibrarySceneMediaListRequest,
  LibraryListQuery,
} from './library.js'
