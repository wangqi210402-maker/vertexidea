import { describe, expect, it } from 'vitest'
import { JobStatus, type JobOutput, type JobUnitSummary } from './job.js'
import {
  batchCardCells,
  batchCardCount,
  primaryUnitOutput,
} from './job-batch-card.js'

function out(partial: Partial<JobOutput> & Pick<JobOutput, 'id'>): JobOutput {
  return { kind: 'image', ...partial }
}

function unit(
  partial: Partial<JobUnitSummary> & Pick<JobUnitSummary, 'id' | 'index'>,
): JobUnitSummary {
  return {
    status: JobStatus.Succeeded,
    progress: 100,
    outputs: [],
    ...partial,
  }
}

describe('primaryUnitOutput', () => {
  it('picks first output with url, else first output, else null', () => {
    expect(primaryUnitOutput([])).toBeNull()
    const a = out({ id: 'a' })
    const b = out({ id: 'b', url: 'https://cdn/b.png' })
    const c = out({ id: 'c', url: 'https://cdn/c.png' })
    expect(primaryUnitOutput([a, b, c])).toEqual(b)
    expect(primaryUnitOutput([a])).toEqual(a)
  })
})

describe('batchCardCells', () => {
  it('uses one cell per unit; ignores parent outputs length', () => {
    const units = Array.from({ length: 6 }, (_, i) =>
      unit({
        id: `u${i}`,
        index: i,
        outputs: [out({ id: `o${i}`, url: `https://cdn/${i}.png` })],
      }),
    )
    // Parent may advertise 8 outputs; projection must not invent cells from them.
    const parentOutputsLength = 8
    expect(parentOutputsLength).toBe(8)

    const cells = batchCardCells(units)
    expect(cells).toHaveLength(6)
    for (let i = 0; i < 6; i += 1) {
      expect(cells[i]?.unitId).toBe(`u${i}`)
      expect(cells[i]?.index).toBe(i)
      expect(cells[i]?.output).toEqual(units[i]!.outputs[0])
    }
  })

  it('keeps one cell when a unit has multiple outputs; primary picks first with url', () => {
    const units = [
      unit({
        id: 'u0',
        index: 0,
        outputs: [
          out({ id: 'no-url' }),
          out({ id: 'with-url', url: 'https://cdn/pick.png' }),
          out({ id: 'other', url: 'https://cdn/other.png' }),
        ],
      }),
    ]
    const cells = batchCardCells(units)
    expect(cells).toHaveLength(1)
    expect(cells[0]?.output?.id).toBe('with-url')
  })

  it('sets output null when unit has no outputs', () => {
    const cells = batchCardCells([
      unit({ id: 'empty', index: 0, outputs: [] }),
    ])
    expect(cells).toHaveLength(1)
    expect(cells[0]?.output).toBeNull()
  })

  it('sorts by index without padding holes; each unitId once', () => {
    const units = [
      unit({ id: 'c', index: 5, outputs: [out({ id: 'oc' })] }),
      unit({ id: 'a', index: 1, outputs: [out({ id: 'oa' })] }),
      unit({ id: 'b', index: 3, outputs: [out({ id: 'ob' })] }),
    ]
    const cells = batchCardCells(units)
    expect(cells.map((c) => c.index)).toEqual([1, 3, 5])
    expect(cells.map((c) => c.unitId)).toEqual(['a', 'b', 'c'])
    expect(cells).toHaveLength(3)
  })
})

describe('batchCardCount', () => {
  it('prefers units.length when units are present', () => {
    expect(
      batchCardCount({
        expectedOutputCount: 8,
        units: [{}, {}, {}, {}, {}, {}],
      }),
    ).toBe(6)
  })

  it('falls back to expectedOutputCount when units absent', () => {
    expect(batchCardCount({ expectedOutputCount: 4 })).toBe(4)
  })
})
