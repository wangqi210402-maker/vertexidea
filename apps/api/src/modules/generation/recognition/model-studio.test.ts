import { describe, expect, it } from 'vitest'
import { writeModelStudioStillPrompts } from './model-studio.js'

describe('writeModelStudioStillPrompts', () => {
  it('keeps the DeepSeek prompt and does not append fixed text', async () => {
    const first =
      'A very tall thin East Asian editor, short torso, very long legs, charcoal wool vest, both shoes visible, white studio.'
    const second =
      'A very tall thin East Asian researcher, hip above the midpoint, navy tailored skirt, both shoes visible, white studio.'
    const calls: { role: string; content: string }[][] = []
    const stills = await writeModelStudioStillPrompts(
      {
        feature: 'model-studio',
        userPrompt: '中国女模特',
        count: 2,
        resolution: '2K',
        region: 'chinese',
      },
      {
        random: () => 0,
        complete: async (messages) => {
          calls.push(messages)
          return calls.length === 1 ? first : second
        },
      },
    )
    expect(calls).toHaveLength(2)
    expect(calls[0]!.map((message) => message.content).join('\n')).not.toContain(
      '正面自然站立',
    )
    expect(calls[1]!.map((message) => message.content).join('\n')).not.toContain(
      calls[0]!.find((message) => message.role === 'user')?.content.match(
        /这一张的姿势是.+?。/,
      )?.[0] ?? 'missing-pose',
    )
    expect(stills).toHaveLength(2)
    expect(stills[0]!.prompt).toBe(first)
    expect(stills[1]!.prompt).toBe(second)
    expect(stills[0]!.prompt).not.toContain('CAMERA:')
    expect(stills[0]!.prompt).not.toContain('ORIGIN:')
    expect(stills[0]!.prompt).not.toContain('PRESENCE:')
    expect(stills[0]!.poseName).not.toBe(stills[1]!.poseName)
  })

  it('asks the model to invent each face and leaves the prompt unchanged', async () => {
    const calls: { role: string; content: string }[][] = []
    const written = 'She stands with both shoes visible in a white studio.'
    const stills = await writeModelStudioStillPrompts(
      { feature: 'model-studio', count: 2, resolution: '2K' },
      {
        random: () => 0,
        complete: async (messages) => {
          calls.push(messages)
          return written
        },
      },
    )
    const codeOf = (messages: { role: string; content: string }[]) =>
      messages.find((message) => message.role === 'user')?.content.match(/区别码是(\d+)/)?.[1]
    expect(codeOf(calls[0]!)).toBe('1000')
    expect(codeOf(calls[1]!)).toBe('1001')
    expect(calls[0]!.map((message) => message.content).join('\n')).not.toContain(
      'platinum-blonde',
    )
    expect(stills[0]!.prompt).toBe(written)
    expect(stills[1]!.prompt).toBe(written)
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
