import { describe, expect, it } from 'vitest'
import {
  appendModelStudioCommon,
  buildModelStudioPromptWriterMessages,
  parseModelStudioWriterResponse,
} from './model-studio.js'

describe('buildModelStudioPromptWriterMessages', () => {
  it('marks empty description and random params', () => {
    const messages = buildModelStudioPromptWriterMessages({
      feature: 'model-studio',
      count: 2,
      resolution: '2K',
    })
    expect(messages).toHaveLength(2)
    expect(messages[0]!.role).toBe('system')
    expect(messages[0]!.content).toContain('PRIORITY')
    expect(messages[0]!.content).toContain('exactly 2')
    expect(messages[1]!.content).toContain('（无）')
    expect(messages[1]!.content).toContain('人种: 随机')
    expect(messages[1]!.content).toContain('张数: 2')
  })

  it('includes user description and structured hints', () => {
    const messages = buildModelStudioPromptWriterMessages({
      feature: 'model-studio',
      userPrompt: '40岁以上中国长发',
      region: 'chinese',
      age: '40s',
      hairStyle: 'long',
      body: 'slim',
      count: 3,
      resolution: '2K',
    })
    const user = messages[1]!.content
    expect(user).toContain('40岁以上中国长发')
    expect(user).toContain('人种: 中国面孔')
    expect(user).toContain('年龄: 四十岁以上')
    expect(user).toContain('发型: 长发')
    expect(user).toContain('身材: 苗条')
    expect(messages[0]!.content).toContain('exactly 3')
  })
})

describe('parseModelStudioWriterResponse', () => {
  it('parses stills object with exact count', () => {
    const stills = parseModelStudioWriterResponse(
      JSON.stringify({
        stills: [
          { prompt: 'MODEL A standing', label: 'A', poseName: '站姿' },
          { prompt: 'MODEL A sitting', label: 'A', poseName: '坐姿' },
        ],
      }),
      2,
    )
    expect(stills).toHaveLength(2)
    expect(stills[0]!.prompt).toContain('MODEL A standing')
    expect(stills[1]!.poseName).toBe('坐姿')
  })

  it('accepts fenced JSON and pads when short', () => {
    const stills = parseModelStudioWriterResponse(
      '```json\n{"stills":[{"prompt":"only one","label":"x","poseName":"站"}]}\n```',
      3,
    )
    expect(stills).toHaveLength(3)
    expect(stills.every((s) => s.prompt === 'only one')).toBe(true)
  })

  it('rejects garbage', () => {
    expect(() => parseModelStudioWriterResponse('not json', 2)).toThrow(
      /合法 JSON/,
    )
  })

  it('rejects empty stills', () => {
    expect(() =>
      parseModelStudioWriterResponse(JSON.stringify({ stills: [] }), 1),
    ).toThrow(/可用/)
  })
})

describe('appendModelStudioCommon', () => {
  it('appends camera and white bg constraints', () => {
    const full = appendModelStudioCommon('MODEL: a woman in black silk')
    expect(full).toContain('MODEL: a woman in black silk')
    expect(full).toContain('CAMERA:')
    expect(full).toContain('SOLID PURE WHITE')
    expect(full).toContain('STRICTLY AVOID')
  })

  it('rejects blank core', () => {
    expect(() => appendModelStudioCommon('  ')).toThrow(/为空/)
  })
})
