import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { and, eq } from 'drizzle-orm'
import {
  libraryModelSlots,
  libraryModels,
  memberships,
  projects,
} from '@vertexidea/db'
import type { Db } from '../../infra/pg.js'
import { resolveStillImageThumb } from '../../infra/image-thumb.js'
import type { ObjectStorePort } from '../../infra/object-store.js'
import { HotResource, type ReadCache } from '../../infra/read-cache.js'

/** Virtual models shipped with the motoutu skill pack. */
const BUILTIN_MODELS = [
  {
    code: 'M1',
    name: 'M1 蜜糖棕',
    hair: '蜜糖棕直发',
    vibe: '清冷高级',
    suitable: '缎面、极简、礼服',
  },
  {
    code: 'M2',
    name: 'M2 黑长直',
    hair: '黑长直',
    vibe: '冷白皮',
    suitable: '亮片、黑金、高级感',
  },
  {
    code: 'M3',
    name: 'M3 红棕微卷',
    hair: '红棕微卷',
    vibe: '温柔',
    suitable: '甜美、波点、针织',
  },
  {
    code: 'M4',
    name: 'M4 金发波浪',
    hair: '金发大波浪',
    vibe: '明艳',
    suitable: '强对比配色、浅色裙',
  },
  {
    code: 'M5',
    name: 'M5 栗棕长直',
    hair: '栗棕长直',
    vibe: '知性',
    suitable: '通勤、复古、莫兰迪',
  },
] as const

/**
 * Portraits promoted from the local library.
 * Bytes live once under system/library/models; every project row points there.
 */
const SHARED_LIBRARY_MODELS = [
  { code: 'lbm_78dab5404efbae7667d08d67', name: '魏安然' },
  { code: 'lbm_25fb5a088a56196747fe9598', name: '江知夏' },
  { code: 'lbm_dfd360b95b051d58f086749e', name: '白清和' },
  { code: 'lbm_bb2420df772dfaba7c6aa269', name: '蒋婉清' },
  { code: 'lbm_eb30ef01b5d9ef300f1fc3bb', name: '郭听澜' },
  { code: 'lbm_e4398a569d3270f63266d4d0', name: '郝慕晴' },
] as const

/** One portrait per builtin model (identity only). */
const SLOT_ROLES = ['identity'] as const

function sharedImageKey(code: string): string {
  return `system/library/models/${code}/identity.jpg`
}

function sharedThumbKey(code: string): string {
  return `system/library/models/${code}/identity.thumb.webp`
}

function assetRoot(): string {
  const here = path.dirname(fileURLToPath(import.meta.url))
  return path.resolve(here, '../../../assets/builtin-models')
}

type Scope = { orgId: string; projectId: string; userId: string }

async function projectOwners(db: Db): Promise<Scope[]> {
  const projectRows = await db
    .select({ id: projects.id, orgId: projects.orgId })
    .from(projects)
  const memberRows = await db
    .select({
      orgId: memberships.orgId,
      projectId: memberships.projectId,
      userId: memberships.userId,
      role: memberships.role,
    })
    .from(memberships)
    .where(eq(memberships.status, 'active'))

  const scopes: Scope[] = []
  for (const project of projectRows) {
    const inProject = memberRows.filter(
      (row) => row.projectId === project.id && row.orgId === project.orgId,
    )
    const orgWide = memberRows.filter(
      (row) => row.orgId === project.orgId && !row.projectId,
    )
    const owner =
      inProject.find((row) => row.role === 'owner') ??
      inProject[0] ??
      orgWide.find((row) => row.role === 'owner') ??
      orgWide[0]
    if (!owner) continue
    scopes.push({
      orgId: project.orgId,
      projectId: project.id,
      userId: owner.userId,
    })
  }
  return scopes
}

/**
 * Put M1–M5 and the shared portrait set into each project library
 * when that code is missing. Images stay in object storage.
 */
export async function seedBuiltinLibraryModels(deps: {
  db: Db
  objects: ObjectStorePort
  hot: ReadCache
}): Promise<{ created: number }> {
  const root = assetRoot()
  const scopes = await projectOwners(deps.db)
  let created = 0
  const touched = new Set<string>()

  for (const scope of scopes) {
    for (const [index, spec] of BUILTIN_MODELS.entries()) {
      const inserted = await ensureBuiltinModel(deps, scope, spec, root, index)
      if (inserted) {
        created += 1
        touched.add(`${scope.orgId}\n${scope.projectId}`)
      }
    }
    for (const [index, spec] of SHARED_LIBRARY_MODELS.entries()) {
      const inserted = await ensureSharedBuiltinModel(deps, scope, spec, index)
      if (inserted) {
        created += 1
        touched.add(`${scope.orgId}\n${scope.projectId}`)
      }
    }
  }

  for (const key of touched) {
    const [orgId, projectId] = key.split('\n')
    if (!orgId || !projectId) continue
    await deps.hot.invalidate({
      orgId,
      projectId,
      resource: HotResource.library,
    })
  }
  return { created }
}

async function ensureBuiltinModel(
  deps: { db: Db; objects: ObjectStorePort },
  scope: Scope,
  spec: (typeof BUILTIN_MODELS)[number],
  root: string,
  index: number,
): Promise<boolean> {
  const [existing] = await deps.db
    .select({ id: libraryModels.id })
    .from(libraryModels)
    .where(
      and(
        eq(libraryModels.orgId, scope.orgId),
        eq(libraryModels.projectId, scope.projectId),
        eq(libraryModels.code, spec.code),
      ),
    )
    .limit(1)
  if (existing) return false

  const now = new Date(Date.now() - index * 1000)
  const modelId = `lbm_builtin_${scope.orgId}_${scope.projectId}_${spec.code}`
  await deps.db.insert(libraryModels).values({
    id: modelId,
    orgId: scope.orgId,
    projectId: scope.projectId,
    userId: scope.userId,
    origin: 'system',
    code: spec.code,
    name: spec.name,
    notes: '技能包内置虚拟模特',
    hair: spec.hair,
    vibe: spec.vibe,
    suitable: spec.suitable,
    coverObjectKey: null,
    createdAt: now,
    updatedAt: now,
  })

  let coverObjectKey: string | null = null
  let coverThumbObjectKey: string | null = null
  for (const role of SLOT_ROLES) {
    const objectKey = `${scope.orgId}/${scope.projectId}/library/models/${modelId}/${role}.jpg`
    const body = await readFile(path.join(root, spec.code, `${role}.jpg`))
    await deps.objects.put({
      key: objectKey,
      body,
      contentType: 'image/jpeg',
    })
    const thumbKey = await resolveStillImageThumb(deps.objects, objectKey, null)
    await deps.db.insert(libraryModelSlots).values({
      id: `lbs_builtin_${scope.orgId}_${scope.projectId}_${spec.code}_${role}`,
      modelId,
      orgId: scope.orgId,
      projectId: scope.projectId,
      role,
      objectKey,
      thumbObjectKey: thumbKey,
      sortOrder: role === 'identity' ? 0 : 1,
      createdAt: now,
    })
    if (role === 'identity') {
      coverObjectKey = objectKey
      coverThumbObjectKey = thumbKey
    }
  }

  if (coverObjectKey) {
    await deps.db
      .update(libraryModels)
      .set({
        coverObjectKey,
        coverThumbObjectKey,
        updatedAt: now,
      })
      .where(eq(libraryModels.id, modelId))
  }
  return true
}

/** One shared portrait, referenced by every project. No second upload. */
async function ensureSharedBuiltinModel(
  deps: { db: Db; objects: ObjectStorePort },
  scope: Scope,
  spec: (typeof SHARED_LIBRARY_MODELS)[number],
  index: number,
): Promise<boolean> {
  const [existing] = await deps.db
    .select({ id: libraryModels.id })
    .from(libraryModels)
    .where(
      and(
        eq(libraryModels.orgId, scope.orgId),
        eq(libraryModels.projectId, scope.projectId),
        eq(libraryModels.code, spec.code),
      ),
    )
    .limit(1)
  if (existing) return false

  const [sameName] = await deps.db
    .select({ id: libraryModels.id })
    .from(libraryModels)
    .where(
      and(
        eq(libraryModels.orgId, scope.orgId),
        eq(libraryModels.projectId, scope.projectId),
        eq(libraryModels.name, spec.name),
      ),
    )
    .limit(1)
  if (sameName) return false

  const imageKey = sharedImageKey(spec.code)
  if (deps.objects.exists && !(await deps.objects.exists(imageKey))) {
    console.warn(`[library] shared model missing object ${spec.code}`)
    return false
  }
  const thumbKey = sharedThumbKey(spec.code)
  const thumb =
    deps.objects.exists && (await deps.objects.exists(thumbKey)) ? thumbKey : null
  const now = new Date(Date.now() - (BUILTIN_MODELS.length + index) * 1000)
  const modelId = `lbm_builtin_${scope.orgId}_${scope.projectId}_${spec.code}`
  await deps.db.insert(libraryModels).values({
    id: modelId,
    orgId: scope.orgId,
    projectId: scope.projectId,
    userId: scope.userId,
    origin: 'system',
    code: spec.code,
    name: spec.name,
    notes: '系统内置虚拟模特',
    coverObjectKey: imageKey,
    coverThumbObjectKey: thumb,
    createdAt: now,
    updatedAt: now,
  })
  await deps.db.insert(libraryModelSlots).values({
    id: `lbs_builtin_${scope.orgId}_${scope.projectId}_${spec.code}_identity`,
    modelId,
    orgId: scope.orgId,
    projectId: scope.projectId,
    role: 'identity',
    objectKey: imageKey,
    thumbObjectKey: thumb,
    sortOrder: 0,
    createdAt: now,
  })
  return true
}
