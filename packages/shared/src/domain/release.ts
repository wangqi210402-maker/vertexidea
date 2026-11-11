/** Product version for the 0.1.0 testing line. */
export const APP_VERSION = '0.1.0'

/** How many release directories a host keeps for rollback. */
export const RELEASE_KEEP = 3

/** One published build. `release` changes on every publish; `version` stays 0.1.0 during testing. */
export type ReleaseInfo = {
  version: string
  release: string
}

/** True when the page was built from a different publish than the server is serving. */
export function releaseDiffers(local: string, remote: string): boolean {
  return local.trim() !== remote.trim()
}

/**
 * Directory names to remove after a successful publish.
 * `newestFirst` is release directory names, newest first.
 * The live directory is never removed, even if it is older than the kept set.
 */
export function releasesToDelete(
  newestFirst: readonly string[],
  current: string,
  keep: number = RELEASE_KEEP,
): string[] {
  const retained = new Set(newestFirst.slice(0, Math.max(0, keep)))
  if (current) retained.add(current)
  return newestFirst.filter((name) => !retained.has(name))
}

export function devRelease(): ReleaseInfo {
  return { version: APP_VERSION, release: APP_VERSION }
}
