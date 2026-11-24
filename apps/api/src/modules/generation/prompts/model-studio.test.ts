import { describe, expect, it } from 'vitest'
import {
  assignModelStudioVariations,
  buildModelStudioPromptWriterMessages,
  parseModelStudioPlainPrompt,
  parseModelStudioWriterResponse,
} from './model-studio.js'
import { assignModelStudioNames } from './model-studio-names.js'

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
    expect(messages[0]!.content).toContain('plain text')
    expect(messages[0]!.content).toContain('No JSON')
    expect(messages[0]!.content).not.toContain('exactly 2')
    expect(messages[0]!.content).toContain('高知女性')
    expect(messages[0]!.content).toContain('Real skin')
    expect(messages[0]!.content).toContain('adds no fixed sentences')
    expect(messages[0]!.content).not.toContain('face MUST')
    expect(messages[0]!.content).not.toContain('林晚')
    expect(messages[0]!.content).toContain('early twenties')
    expect(messages[0]!.content).toContain('light-skinned European')
    expect(messages[0]!.content).toContain('sells shoes')
    expect(messages[0]!.content).toContain('does not choose clothes')
    expect(messages[0]!.content).toContain('show her figure')
    expect(messages[0]!.content).toContain('not by baring skin')
    expect(messages[0]!.content).toContain('legs clearly longer than the torso')
    expect(messages[0]!.content).toContain('nine-head')
    expect(messages[0]!.content).toContain('very narrow waist')
    expect(messages[0]!.content).toContain('positive words only')
    expect(messages[1]!.content).toContain('不必露肤')
    expect(messages[1]!.content).toContain('要体现出身材')
    expect(messages[1]!.content).toContain('腰很细')
    expect(messages[1]!.content).toContain('九头身')
    expect(messages[0]!.content).toContain('both feet planted')
    expect(messages[0]!.content).toContain('not walking')
    expect(messages[0]!.content).toContain('fashion model')
    expect(messages[0]!.content).toContain('last digit 9')
    expect(messages[0]!.content).toContain('stops above the shoe')
    expect(messages[0]!.content).toContain('Fixed camera')
    expect(messages[1]!.content).toContain('眼睛对着镜头')
    expect(messages[1]!.content).toContain('时装模特')
    expect(messages[1]!.content).toContain('完整露出来')
    expect(messages[1]!.content).toContain('末位 9')
    expect(messages[0]!.content).not.toContain('loafers')
    expect(messages[0]!.content).not.toContain('slingback')
    expect(messages[1]!.content).not.toContain('侧身插袋')
    expect(messages[0]!.content).not.toContain('wardrobe:')
    expect(messages[1]!.content).not.toContain('wardrobe:')
    expect(messages[0]!.content).not.toContain('share the same face')
    expect(messages[1]!.content).toContain('（无）')
    expect(messages[1]!.content).toContain('人种: 随机')
    expect(messages[1]!.content).toContain('二十出头')
    expect(messages[0]!.content).not.toContain('120 English words')
    expect(messages[1]!.content).not.toContain('120 个英文词')
    expect(messages[1]!.content).toContain('不要 JSON')
    expect(messages[1]!.content).not.toContain('张数:')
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
    expect(messages[0]!.content).toContain('四十岁以上')
    expect(messages[0]!.content).toContain('East Asian')
    expect(messages[0]!.content).toContain('Keep that hair')
    expect(messages[1]!.content).toContain('区别码是')
    expect(messages[1]!.content).toContain('以描述为准')
    expect(messages[0]!.content).not.toContain('She is young, early twenties')
    expect(messages[0]!.content).not.toContain('defaults to 欧美')
    expect(messages[0]!.content).not.toContain('exactly 3')
    expect(messages[1]!.content).toContain('中国面孔')
  })

  it('gives neighboring stills different variation codes and no fixed face', () => {
    const codes = assignModelStudioVariations(2, () => 0)
    const input = {
      feature: 'model-studio' as const,
      count: 2 as const,
      resolution: '2K' as const,
    }
    const first = buildModelStudioPromptWriterMessages(input, codes[0])
    const second = buildModelStudioPromptWriterMessages(input, codes[1])
    expect(codes[0]).not.toBe(codes[1])
    expect(first[1]!.content).toContain(`区别码是${codes[0]}`)
    expect(second[1]!.content).toContain(`区别码是${codes[1]}`)
    expect(first[0]!.content).toContain('is not a face')
    expect(first[0]!.content).not.toContain('platinum-blonde')
    expect(second[0]!.content).not.toContain('jet-black')
    expect(first[0]!.content).toContain('both feet planted')
    expect(second[0]!.content).toContain('Fixed camera')
  })
})

describe('parseModelStudioPlainPrompt', () => {
  it('keeps plain text and unwraps one leftover prompt field', () => {
    expect(parseModelStudioPlainPrompt('  A young model on white.  ')).toBe(
      'A young model on white.',
    )
    expect(
      parseModelStudioPlainPrompt('```text\nA young model on white.\n```'),
    ).toBe('A young model on white.')
    expect(
      parseModelStudioPlainPrompt('{"prompt":"A young model on white."}'),
    ).toBe('A young model on white.')
    expect(() => parseModelStudioPlainPrompt('   ')).toThrow(/提示词为空/)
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
