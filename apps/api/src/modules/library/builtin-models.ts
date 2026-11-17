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

/** One portrait per builtin model (identity only). */
const SLOT_ROLES = ['identity'] as const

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
 * Put M1–M5 into each project library when that code is missing.
 * Images stay in object storage; a later boot does not upload again.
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
