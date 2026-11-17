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
    expect(messages[0]!.content).toContain('DIFFERENT woman')
    expect(messages[0]!.content).toContain('"face"')
    expect(messages[0]!.content).toContain('different label')
    expect(messages[0]!.content).toContain('林晚')
    expect(messages[0]!.content).not.toContain('share the same face')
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
    expect(messages[0]!.content).toContain('DIFFERENT woman')
  })
})

describe('parseModelStudioWriterResponse', () => {
  it('composes a distinct identity card per still', () => {
    const stills = parseModelStudioWriterResponse(
      JSON.stringify({
        stills: [
          {
            label: '圆脸',
            poseName: '重心在左',
            face: 'round face, wide-set eyes, low nose, full lips, warm undertone',
            hair: 'long black hair with a center part',
            wardrobe: 'burgundy silk slip dress',
            pose: 'weight on the left leg',
          },
          {
            label: '长脸',
            poseName: '重心在右',
            face: 'long face, narrow eyes, high nose, thin lips, cool undertone',
            hair: 'short brown bob',
            wardrobe: 'navy tailored blazer and trousers',
            pose: 'weight on the right leg',
          },
        ],
      }),
      2,
    )
    expect(stills).toHaveLength(2)
    expect(stills[0]!.prompt).toContain('MODEL: round face')
    expect(stills[0]!.prompt).toContain('WARDROBE: burgundy silk slip dress')
    expect(stills[1]!.poseName).toBe('重心在右')
    expect(stills[0]!.prompt).not.toBe(stills[1]!.prompt)
  })

  it('accepts fenced JSON and refuses a short or repeated set', () => {
    expect(() =>
      parseModelStudioWriterResponse(
        '```json\n{"stills":[{"prompt":"only one","label":"x","poseName":"站"}]}\n```',
        3,
      ),
    ).toThrow(/需要 3 位/)
    expect(() =>
      parseModelStudioWriterResponse(
        JSON.stringify({
          stills: [
            { prompt: 'same face', label: 'a', poseName: '站' },
            { prompt: 'same face', label: 'b', poseName: '坐' },
          ],
        }),
        2,
      ),
    ).toThrow(/重复的模特描述/)
    expect(() =>
      parseModelStudioWriterResponse(
        JSON.stringify({
          stills: [
            {
              face: 'round face, wide eyes, low nose, full lips, warm skin',
              hair: 'long black hair',
              wardrobe: 'red silk dress',
              pose: 'weight left',
              label: 'a',
              poseName: '站',
            },
            {
              face: 'a round face with wide eyes, low nose, full lips and warm skin',
              hair: 'short bob',
              wardrobe: 'navy coat',
              pose: 'weight right',
              label: 'b',
              poseName: '坐',
            },
          ],
        }),
        2,
      ),
    ).toThrow(/相同的脸/)
    expect(() =>
      parseModelStudioWriterResponse(
        JSON.stringify({
          stills: [
            {
              label: '林晚',
              face: 'round face, wide eyes, low nose, full lips, warm skin',
              hair: 'long black hair',
              wardrobe: 'red silk dress',
              pose: 'weight left',
              poseName: '站',
            },
            {
              label: '林晚',
              face: 'long face, narrow eyes, high nose, thin lips, cool skin',
              hair: 'short brown bob',
              wardrobe: 'navy coat',
              pose: 'weight right',
              poseName: '坐',
            },
          ],
        }),
        2,
      ),
    ).toThrow(/重复的名字/)
  })

  it('rejects garbage', () => {
    expect(() => parseModelStudioWriterResponse('not json', 2)).toThrow(
      /合法 JSON/,
    )
  })

  it('rejects empty stills', () => {
    expect(() =>
      parseModelStudioWriterResponse(JSON.stringify({ stills: [] }), 1),
    ).toThrow(/0 位/)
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
