import type { JobOutput, JobStatus, JobUnitSummary } from './job.js'

export type BatchCardCell = {
  unitId: string
  index: number
  status: JobStatus
  progress: number
  output: JobOutput | null
  errorMessage: string | null
}

/** One unit's card image: first output with url, else first output, else null. */
export function primaryUnitOutput(
  outputs: readonly JobOutput[],
): JobOutput | null {
  if (outputs.length === 0) return null
  const withUrl = outputs.find((o) => typeof o.url === 'string' && o.url.length > 0)
  return withUrl ?? outputs[0] ?? null
}

/** Sort by index; one cell per unit. Do not read parent outputs; do not pad missing indexes. */
export function batchCardCells(
  units: readonly JobUnitSummary[],
): BatchCardCell[] {
  return [...units]
    .sort((a, b) => a.index - b.index)
    .map((u) => ({
      unitId: u.id,
      index: u.index,
      status: u.status,
      progress: u.progress,
      output: primaryUnitOutput(u.outputs),
      errorMessage: u.errorMessage ?? null,
    }))
}

/** Prefer units.length when present; else expectedOutputCount. */
export function batchCardCount(job: {
  expectedOutputCount: number
  units?: readonly unknown[]
}): number {
  if (job.units != null) return job.units.length
  return job.expectedOutputCount
}
