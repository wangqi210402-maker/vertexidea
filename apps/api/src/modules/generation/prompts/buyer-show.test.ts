import { describe, expect, it } from 'vitest'
import type { BuyerShowJobInput } from '@vertexidea/shared'
import {
  BuyerShowPromptError,
  buildBuyerShowRecognitionPrompt,
  buildBuyerShowShotPrompt,
  parseBuyerShowDossier,
  parseBuyerShowShotPrompt,
} from './buyer-show.js'

const input: BuyerShowJobInput = {
  feature: 'buyer-show',
  productImageUrls: ['https://cdn.example/shoe.jpg'],
  count: 2,
  aspectRatio: 'auto',
  resolution: '2K',
}

const dossierPayload = {
  primaryIndex: 0,
  colorHex: '#111111',
  colorName: '黑色',
  material: '漆皮',
  structure: '细跟，鞋头有蝴蝶结',
  reading: '商品图是一双黑色漆皮细跟鞋。没有模特、服装和场景图。',
}

describe('parseBuyerShowDossier', () => {
  it('accepts a fenced JSON object without shot prompts', () => {
    const parsed = parseBuyerShowDossier(
      '```json\n' + JSON.stringify(dossierPayload) + '\n```',
      input,
    )
    expect(parsed.colorName).toBe('黑色')
    expect(parsed.reading).toContain('漆皮')
    const recognition = buildBuyerShowRecognitionPrompt(input)
    expect(recognition).toContain('reading')
    expect(recognition).not.toContain('shots 长度')
  })

  it('rejects a bad color and a bad primary index', () => {
    expect(() =>
      parseBuyerShowDossier(
        JSON.stringify({ ...dossierPayload, colorHex: 'black' }),
        input,
      ),
    ).toThrow(/颜色值/)
    expect(() =>
      parseBuyerShowDossier(
        JSON.stringify({ ...dossierPayload, primaryIndex: 3 }),
        input,
      ),
    ).toThrow(BuyerShowPromptError)
  })
})

describe('parseBuyerShowShotPrompt', () => {
  it('accepts one prompt and refuses a shot list', () => {
    const shot = parseBuyerShowShotPrompt(
      JSON.stringify({
        prompt: '一位成年人在小区门口侧身停下，手机略仰，两只鞋都完整。',
      }),
      '1',
    )
    expect(shot).toEqual({
      id: '1',
      prompt: '一位成年人在小区门口侧身停下，手机略仰，两只鞋都完整。',
    })
    expect(() =>
      parseBuyerShowShotPrompt(
        JSON.stringify({
          shots: [{ id: '1', prompt: '一位成年人在小区门口侧身停下，手机略仰。' }],
        }),
        '1',
      ),
    ).toThrow(/一条提示词/)
    expect(() =>
      parseBuyerShowShotPrompt(JSON.stringify({ prompt: '太短' }), '1'),
    ).toThrow(/过短/)
  })

  it('assigns this still its own brief', () => {
    const prompt = buildBuyerShowShotPrompt({
      input,
      dossier: dossierPayload,
      shotId: '2',
    })
    expect(prompt).toContain('第 2 张，共 2 张')
    expect(prompt).toContain('家里玄关')
    expect(prompt).toContain('字段只有 prompt')
    expect(prompt).not.toContain('shots 长度')
  })
})
