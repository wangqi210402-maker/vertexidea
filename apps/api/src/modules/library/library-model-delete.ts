/** Who may delete a library model, and which object keys go with the row. */

export type LibraryModelOrigin = 'system' | 'user'

export function libraryModelAccess(
  row: { origin?: string | null; userId: string },
  authUserId: string,
): { origin: LibraryModelOrigin; deletable: boolean } {
  const origin: LibraryModelOrigin = row.origin === 'system' ? 'system' : 'user'
  return {
    origin,
    deletable: origin === 'user' && row.userId === authUserId,
  }
}

export function collectLibraryModelObjectKeys(input: {
  orgId: string
  projectId: string
  coverObjectKey?: string | null
  coverThumbObjectKey?: string | null
  slots: ReadonlyArray<{
    objectKey?: string | null
    thumbObjectKey?: string | null
  }>
}): string[] {
  const prefix = `${input.orgId}/${input.projectId}/library/`
  const keys = new Set<string>()
  const add = (key: string | null | undefined) => {
    const trimmed = key?.trim()
    if (!trimmed || !trimmed.startsWith(prefix)) return
    keys.add(trimmed)
  }
  add(input.coverObjectKey)
  add(input.coverThumbObjectKey)
  for (const slot of input.slots) {
    add(slot.objectKey)
    add(slot.thumbObjectKey)
  }
  return [...keys]
}
