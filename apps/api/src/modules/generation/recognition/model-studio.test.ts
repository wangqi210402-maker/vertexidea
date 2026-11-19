import { describe, expect, it } from 'vitest'
import { writeModelStudioStillPrompts } from './model-studio.js'

describe('writeModelStudioStillPrompts', () => {
  it('keeps the DeepSeek prompt and does not append fixed text', async () => {
    const first =
      'A very tall thin East Asian editor, short torso, very long legs, charcoal wool vest, both shoes visible, white studio.'
    const second =
      'A very tall thin East Asian researcher, hip above the midpoint, navy tailored skirt, both shoes visible, white studio.'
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
                label: '1',
                poseName: '站姿',
                prompt: first,
              },
              {
                label: '2',
                poseName: '坐姿',
                prompt: second,
              },
            ],
          }),
      },
    )
    expect(stills).toHaveLength(2)
    expect(stills[0]!.prompt).toBe(first)
    expect(stills[1]!.prompt).toBe(second)
    expect(stills[0]!.prompt).not.toContain('CAMERA:')
    expect(stills[0]!.prompt).not.toContain('ORIGIN:')
    expect(stills[0]!.prompt).not.toContain('PRESENCE:')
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
