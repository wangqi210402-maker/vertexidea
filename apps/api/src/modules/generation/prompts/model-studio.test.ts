import { describe, expect, it } from 'vitest'
import {
  buildModelStudioPromptWriterMessages,
  parseModelStudioWriterResponse,
} from './model-studio.js'
import { assignModelStudioNames } from './model-studio-names.js'
import { assignModelStudioLooks } from './model-studio-looks.js'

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
    expect(messages[0]!.content).toContain('"prompt"')
    expect(messages[0]!.content).toContain('高知女性')
    expect(messages[0]!.content).toContain('Do NOT lock the face')
    expect(messages[0]!.content).toContain('adds no fixed sentences')
    expect(messages[0]!.content).not.toContain('face MUST')
    expect(messages[0]!.content).toContain('placeholder')
    expect(messages[0]!.content).not.toContain('林晚')
    expect(messages[0]!.content).toContain('Never a 50/50 torso-and-leg split')
    expect(messages[0]!.content).toContain('one hand on the hip')
    expect(messages[0]!.content).toContain('slow step')
    expect(messages[0]!.content).toContain('plain solid-color dress')
    expect(messages[0]!.content).not.toContain('silk blouse')
    expect(messages[0]!.content).toContain('long trousers')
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
            wardrobe: 'burgundy silk mini slip',
            shoes: 'oxblood pointed leather pump',
            pose: 'weight on the left leg',
          },
          {
            label: '长脸',
            poseName: '重心在右',
            face: 'long face, narrow eyes, high nose, thin lips, cool undertone',
            hair: 'short brown bob',
            wardrobe: 'navy cropped jacket and tailored shorts',
            shoes: 'black sculptural leather heel',
            pose: 'weight on the right leg',
          },
        ],
      }),
      2,
    )
    expect(stills).toHaveLength(2)
    expect(stills[0]!.prompt).not.toContain('round face')
    expect(stills[0]!.prompt).toContain('HAIR: long black hair')
    expect(stills[0]!.prompt).toContain('WARDROBE: burgundy silk mini slip')
    expect(stills[0]!.prompt).toContain('SHOES: oxblood pointed leather pump')
    expect(stills[1]!.poseName).toBe('重心在右')
    expect(stills[0]!.prompt).not.toBe(stills[1]!.prompt)
    expect(stills[0]!.label).not.toBe('圆脸')
    expect(stills[0]!.label[0]).not.toBe(stills[1]!.label[0])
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
              hair: 'long black hair with a center part',
              wardrobe: 'red silk mini slip',
              shoes: 'black leather pump',
              pose: 'weight left',
              label: 'a',
              poseName: '站',
            },
            {
              hair: 'long black hair, center part',
              wardrobe: 'navy cropped jacket',
              shoes: 'ivory sculptural heel',
              pose: 'weight right',
              label: 'b',
              poseName: '坐',
            },
          ],
        }),
        2,
      ),
    ).toThrow(/相同的发型/)
    const repeated = parseModelStudioWriterResponse(
        JSON.stringify({
          stills: [
            {
              label: '林晚',
              hair: 'long black hair',
              wardrobe: 'red silk mini slip',
              shoes: 'black leather pump',
              pose: 'weight left',
              poseName: '站',
            },
            {
              label: '林晚',
              hair: 'short brown bob',
              wardrobe: 'navy cropped jacket',
              shoes: 'ivory sculptural heel',
              pose: 'weight right',
              poseName: '坐',
            },
          ],
        }),
      2,
      () => 0.3,
    )
    expect(repeated[0]!.label).not.toBe('林晚')
    expect(repeated[0]!.label).not.toBe(repeated[1]!.label)
    expect(repeated[0]!.label[0]).not.toBe(repeated[1]!.label[0])
  })

  it('sends DeepSeek prompt text through unchanged', () => {
    const written =
      'A very tall, very thin editor in a charcoal wool vest, short upper body, very long legs, hip above the midpoint, never a 50/50 split, white studio, both shoes visible.'
    const stills = parseModelStudioWriterResponse(
      JSON.stringify({
        stills: [
          {
            label: '1',
            poseName: '站姿',
            prompt: written,
            hair: 'long black hair',
            wardrobe: 'charcoal wool vest',
          },
        ],
      }),
      1,
    )
    expect(stills[0]!.prompt).toBe(written)
    expect(stills[0]!.prompt).not.toContain('HAIR:')
    expect(stills[0]!.prompt).not.toContain('CAMERA:')
    expect(stills[0]!.prompt).not.toContain('PRESENCE:')
  })

  it('reads a JSON object wrapped in a sentence and a fence', () => {
    const card = {
      label: '1',
      poseName: '正面站立',
      hair: 'long black waves',
      wardrobe: 'ivory vest and pleated mini',
      shoes: 'black patent pumps',
      pose: 'standing with arms down',
    }
    const stills = parseModelStudioWriterResponse(
      `Here is the card:\n\`\`\`json\n${JSON.stringify({ stills: [card] })}\n\`\`\``,
      1,
      () => 0.2,
    )
    expect(stills).toHaveLength(1)
    expect(stills[0]!.prompt).toContain('WARDROBE: ivory vest and pleated mini')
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

describe('assignModelStudioLooks', () => {
  it('draws different garments for one batch', () => {
    let n = 0
    const looks = assignModelStudioLooks(4, () => {
      n += 1
      return (n % 9) / 9
    })
    expect(new Set(looks.map((look) => look.wardrobe)).size).toBe(4)
    expect(looks.every((look) => look.accessory.length > 0)).toBe(true)
  })
})

describe('assignModelStudioNames', () => {
  it('gives each still a different surname', () => {
    let n = 0
    const names = assignModelStudioNames(8, () => {
      n += 1
      return (n % 17) / 17
    })
    expect(new Set(names).size).toBe(8)
    expect(new Set(names.map((name) => name[0])).size).toBe(8)
    expect(names.every((name) => name.startsWith('林') || name.startsWith('苏'))).toBe(
      false,
    )
  })
})
