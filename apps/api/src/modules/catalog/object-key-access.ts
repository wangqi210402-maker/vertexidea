/**
 * Who may receive a fresh GET signature for an object key.
 * Same scope as POST /media/sign-gets: this job's tenant prefix,
 * shared `templates/`, catalog `aicgy/`, and shared library portraits
 * under `system/library/`.
 */
export function canSignObjectKey(
  key: string,
  scope: { orgId: string; projectId: string },
): boolean {
  const trimmed = key.trim()
  if (
    !trimmed ||
    trimmed.includes('..') ||
    trimmed.startsWith('/') ||
    trimmed.includes('\\') ||
    trimmed.includes('\0')
  ) {
    return false
  }
  if (
    trimmed.startsWith('templates/') ||
    trimmed.startsWith('aicgy/') ||
    trimmed.startsWith('system/library/')
  ) {
    return true
  }
  if (!scope.orgId || !scope.projectId) return false
  return trimmed.startsWith(`${scope.orgId}/${scope.projectId}/`)
}

/**
 * Recover a logical object key from a stored media URL, including an expired
 * signature. Same path rules as the web detail extractor.
 */
export function storedMediaObjectKey(url: string): string | null {
  try {
    const path = decodeURIComponent(new URL(url).pathname).replace(/^\/+/, '')
    if (!path) return null
    const orgIdx = path.search(/org_[A-Za-z0-9_-]+\//)
    if (orgIdx >= 0) return path.slice(orgIdx)
    const tpl = path.match(/(?:^|\/)(templates\/.+)$/)
    if (tpl?.[1]) return tpl[1]
    const aicgy = path.match(/(?:^|\/)(aicgy\/.+)$/)
    if (aicgy?.[1]) return aicgy[1]
    const library = path.match(/(?:^|\/)(system\/library\/.+)$/)
    if (library?.[1]) return library[1]
    return null
  } catch {
    return null
  }
}
