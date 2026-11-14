/**
 * Phase budgets for generation pipelines. Channel HTTP must accept AbortSignal;
 * this module owns the policy, not individual pipelines.
 */

export type ExecutionPhase =
  | 'reverse'
  | 'upstream_submit'
  | 'upstream_poll'

/** Videogen Gemini reverse — was defined but unused on HTTP before. */
export const PHASE_TIMEOUT_MS: Record<ExecutionPhase, number> = {
  reverse: 10 * 60 * 1000,
  upstream_submit: 120_000,
  /** Align with video poll ceiling in clampTimeoutMs. */
  upstream_poll: 20 * 60 * 1000,
}

export function phaseTimeoutMs(phase: ExecutionPhase): number {
  return PHASE_TIMEOUT_MS[phase]
}

/**
 * AbortSignal that fires after the phase budget.
 * Callers should abort in-flight fetch; clear with `clearExecutionSignal`.
 */
export function executionSignal(
  phase: ExecutionPhase,
  timeoutMs: number = phaseTimeoutMs(phase),
): { signal: AbortSignal; clear: () => void } {
  const ctrl = new AbortController()
  const timer = setTimeout(() => {
    const err = new Error(`execution timeout (${phase}, ${timeoutMs}ms)`)
    err.name = 'TimeoutError'
    ctrl.abort(err)
  }, timeoutMs)
  // Avoid keeping the event loop alive solely for this timer in workers.
  if (typeof timer === 'object' && 'unref' in timer) {
    ;(timer as NodeJS.Timeout).unref()
  }
  return {
    signal: ctrl.signal,
    clear: () => clearTimeout(timer),
  }
}
