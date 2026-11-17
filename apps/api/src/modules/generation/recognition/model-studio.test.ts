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
                label: '中国·站',
                poseName: '站姿',
                face: 'oval Chinese face, almond eyes, straight nose, soft lips, warm undertone',
                hair: 'long black hair',
                wardrobe: 'ivory silk dress',
                pose: 'standing, weight on the left leg',
              },
              {
                label: '中国·坐',
                poseName: '坐姿',
                face: 'square Chinese face, round eyes, low nose, defined lips, neutral undertone',
                hair: 'short black bob',
                wardrobe: 'black tailored blazer',
                pose: 'seated on a white block, ankles crossed',
              },
            ],
          }),
      },
    )
    expect(stills).toHaveLength(2)
    expect(stills[0]!.prompt).toContain('MODEL: oval Chinese face')
    expect(stills[0]!.prompt).toContain('WARDROBE: ivory silk dress')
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
