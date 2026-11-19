/**
 * Who may receive a fresh GET signature for an object key.
 * Same scope as POST /media/sign-gets: this job's tenant prefix,
 * shared `templates/`, and catalog `aicgy/`.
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
  if (trimmed.startsWith('templates/') || trimmed.startsWith('aicgy/')) {
    return true
  }
  if (!scope.orgId || !scope.projectId) return false
  return trimmed.startsWith(`${scope.orgId}/${scope.projectId}/`)
}
