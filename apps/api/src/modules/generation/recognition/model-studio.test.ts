import { describe, expect, it } from 'vitest'
import { writeModelStudioStillPrompts } from './model-studio.js'

describe('writeModelStudioStillPrompts', () => {
  it('parses injected completion and appends COMMON', async () => {
    const stills = await writeModelStudioStillPrompts(
      {
        feature: 'model-studio',
        userPrompt: '中国女模特',
        count: 2,
        resolution: '2K',
        region: 'chinese',
      },
      {
        complete: async () =>
          JSON.stringify({
            stills: [
              {
                prompt: 'MODEL: Chinese woman standing',
                label: '中国·站',
                poseName: '站姿',
              },
              {
                prompt: 'MODEL: Chinese woman sitting',
                label: '中国·坐',
                poseName: '坐姿',
              },
            ],
          }),
      },
    )
    expect(stills).toHaveLength(2)
    expect(stills[0]!.prompt).toContain('MODEL: Chinese woman standing')
    expect(stills[0]!.prompt).toContain('CAMERA:')
    expect(stills[1]!.poseName).toBe('坐姿')
  })

  it('fails when complete returns empty', async () => {
    await expect(
      writeModelStudioStillPrompts(
        { feature: 'model-studio', count: 1, resolution: '2K' },
        { complete: async () => '' },
      ),
    ).rejects.toThrow()
  })
})
