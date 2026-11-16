/**
 * BullMQ custom jobId rules (v5):
 * - Must not be integer-shaped (`${parseInt(id,10)} === id`)
 * - Colon is only tolerated when split(':').length === 3 today; next breaking
 *   release bans ':' entirely. Fan-out IDs must never contain ':'.
 */
const SEP = '__'

export function bullCustomJobId(...parts: string[]): string {
  const clean = parts.map((p) => p.trim()).filter((p) => p.length > 0)
  if (clean.length === 0) {
    throw new Error('BullMQ custom jobId requires at least one non-empty part')
  }
  for (const part of clean) {
    if (part.includes(':')) {
      throw new Error(`BullMQ custom jobId part cannot contain ':': ${part}`)
    }
  }
  const id = clean.join(SEP)
  if (id.includes(':')) {
    throw new Error(`BullMQ custom jobId cannot contain ':': ${id}`)
  }
  if (`${parseInt(id, 10)}` === id) {
    throw new Error(`BullMQ custom jobId cannot be integers: ${id}`)
  }
  return id
}
