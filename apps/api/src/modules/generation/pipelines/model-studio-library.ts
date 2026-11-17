import { modelStudioLibraryName } from '@vertexidea/shared'
import type { AuthContext } from '../../identity/auth-service.js'
import type { ObjectStorePort } from '../../../infra/object-store.js'
import type { LibraryService } from '../../library/library-service.js'
import type { ProviderOutput } from '../../providers/port.js'

function givenName(output: ProviderOutput): string {
  const raw = output.meta?.label
  return typeof raw === 'string' ? raw.trim() : ''
}

function uniqueLibraryName(
  used: Set<string>,
  userName: string | undefined,
  label: string,
  index: number,
  total: number,
): string {
  const base = modelStudioLibraryName(userName, label, index, total)
  if (!used.has(base)) {
    used.add(base)
    return base
  }
  let n = 2
  let next = `${base} ${n}`
  while (used.has(next)) {
    n += 1
    next = `${base} ${n}`
  }
  const clipped = next.length > 128 ? next.slice(0, 128) : next
  used.add(clipped)
  return clipped
}

/**
 * Copy each finished still into the caller's model library.
 * The dialog has already closed; the job is the only writer left.
 */
export async function saveModelStudioLibrary(args: {
  library: LibraryService
  objects: ObjectStorePort
  orgId: string
  projectId: string
  userId: string
  name?: string
  categoryId?: string | null
  outputs: ProviderOutput[]
}): Promise<void> {
  const ready = args.outputs.filter(
    (out) => out.kind === 'image' && Boolean(out.objectKey?.trim()),
  )
  if (ready.length === 0) {
    throw new Error('生成结束，但没有可入库的图片')
  }
  const auth: AuthContext = {
    userId: args.userId,
    orgId: args.orgId,
    projectId: args.projectId,
    role: 'user',
    sessionId: 'job',
    tokenHash: 'job',
  }
  const createdIds: string[] = []
  const copiedKeys: string[] = []
  const usedNames = new Set<string>()
  try {
    for (let index = 0; index < ready.length; index++) {
      const out = ready[index]!
      const sourceKey = out.objectKey!.trim()
      const model = await args.library.createModel(auth, {
        name: uniqueLibraryName(
          usedNames,
          args.name,
          givenName(out),
          index,
          ready.length,
        ),
        categoryId: args.categoryId ?? null,
      })
      createdIds.push(model.id)
      const destKey = `${args.orgId}/${args.projectId}/library/models/${model.id}/identity.jpg`
      const stored = await args.objects.getObject(sourceKey)
      await args.objects.put({
        key: destKey,
        body: stored.body,
        contentType: stored.contentType ?? 'image/jpeg',
      })
      copiedKeys.push(destKey)
      await args.library.putModelSlots(auth, model.id, {
        slots: [
          {
            role: 'identity',
            objectKey: destKey,
            sortOrder: 0,
          },
        ],
      })
    }
  } catch (err) {
    const remove = args.objects.delete?.bind(args.objects)
    if (remove) {
      for (const key of copiedKeys) {
        try {
          await remove(key)
        } catch {
          /* row cleanup below is what the library list depends on */
        }
      }
    }
    for (const id of createdIds) {
      try {
        await args.library.deleteModel(auth, id)
      } catch {
        /* the original failure is the one the job should report */
      }
    }
    throw err
  }
}
