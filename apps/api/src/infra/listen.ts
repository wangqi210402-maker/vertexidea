/** First fd systemd passes with `LISTEN_FDS`. */
export const SD_LISTEN_FDS_START = 3

export type ListenTarget =
  | { fd: number; host: string }
  | { host: string; port: number }

/**
 * Use the systemd socket when this process was started by it.
 * The returned object must not include `port`: Node ignores `fd` when `port`
 * is set, and Fastify treats `host: "localhost"` as a request to bind extra
 * addresses beside the inherited fd.
 */
export function resolveListenTarget(
  env: NodeJS.ProcessEnv,
  pid: number,
  fallback: { host: string; port: number },
): ListenTarget {
  const raw = env.LISTEN_FDS
  if (raw == null || raw === '') {
    return { host: fallback.host, port: fallback.port }
  }
  const count = Number(raw)
  if (!Number.isInteger(count) || count < 1) {
    return { host: fallback.host, port: fallback.port }
  }
  const listenPid = Number(env.LISTEN_PID ?? '')
  if (listenPid !== pid) {
    throw new Error(
      `LISTEN_FDS=${raw} but LISTEN_PID=${env.LISTEN_PID ?? ''} does not match process ${pid}`,
    )
  }
  return { fd: SD_LISTEN_FDS_START, host: '127.0.0.1' }
}
