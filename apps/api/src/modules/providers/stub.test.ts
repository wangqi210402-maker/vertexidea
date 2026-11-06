import { describe, it, expect } from 'vitest'
import { MemoryObjectStore } from '../../infra/object-store.js'
import { StubProvider } from './stub.js'

describe('StubProvider', () => {
  it('emits progress and returns outputs', async () => {
    const stub = new StubProvider(new MemoryObjectStore())
    const events: number[] = []
    const result = await stub.execute({
      jobId: 'job_test',
      orgId: 'org',
      projectId: 'proj',
      userId: 'user',
      module: 'imagegen',
      feature: 'creative',
      input: { prompt: 'x' },
      costPoints: 30,
      onEvent: (ev) => {
        if (ev.progress != null) events.push(ev.progress)
      },
    })
    expect(events.at(-1)).toBe(100)
    expect(result.outputs.length).toBe(1)
    expect(result.outputs[0]?.kind).toBe('image')
    expect(result.outputs[0]?.objectKey).toBeTruthy()
    expect(result.providerRef).toContain('stub:')
  })
})
