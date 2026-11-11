import { readFile } from 'node:fs/promises'
import { APP_VERSION, devRelease, type ReleaseInfo } from '@vertexidea/shared'

/**
 * Read the publish stamp written next to the running release.
 * A missing or unreadable file means local development: version and release are both 0.1.0.
 */
export async function readRelease(
  filePath = process.env.RELEASE_FILE,
): Promise<ReleaseInfo> {
  const path = filePath?.trim()
  if (!path) return devRelease()
  try {
    const raw = JSON.parse(await readFile(path, 'utf8')) as {
      version?: unknown
      release?: unknown
    }
    const version =
      typeof raw.version === 'string' && raw.version.trim()
        ? raw.version.trim()
        : APP_VERSION
    const release =
      typeof raw.release === 'string' && raw.release.trim()
        ? raw.release.trim()
        : version
    return { version, release }
  } catch {
    return devRelease()
  }
}
