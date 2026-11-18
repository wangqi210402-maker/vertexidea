import { describe, expect, it } from 'vitest'
import type { BuyerShowJobInput } from '@vertexidea/shared'
import {
  BuyerShowPromptError,
  parseBuyerShowRecognition,
} from './buyer-show.js'

const input: BuyerShowJobInput = {
  feature: 'buyer-show',
  productImageUrls: ['https://cdn.example/shoe.jpg'],
  count: 2,
  aspectRatio: 'auto',
  resolution: '2K',
}

const payload = {
  primaryIndex: 0,
  colorHex: '#111111',
  colorName: '黑色',
  material: '漆皮',
  structure: '细跟，鞋头有蝴蝶结',
  shots: [
    {
      id: '1',
      prompt: '一位成年女性在便利店门口侧身停步，傍晚路灯，半身，双鞋完整。',
    },
    {
      id: '2',
      prompt: '另一位成年女性坐在玄关矮凳上，室内暖光，低头看鞋，双鞋并排。',
    },
  ],
}

describe('parseBuyerShowRecognition', () => {
  it('accepts a fenced JSON object and renumbers shots', () => {
    const parsed = parseBuyerShowRecognition(
      '```json\n' + JSON.stringify(payload) + '\n```',
      input,
    )
    expect(parsed.dossier.colorName).toBe('黑色')
    expect(parsed.shots.map((shot) => shot.id)).toEqual(['1', '2'])
  })

  it('rejects the wrong count, a duplicate, and a bad color', () => {
    expect(() =>
      parseBuyerShowRecognition(JSON.stringify({ ...payload, shots: payload.shots.slice(0, 1) }), input),
    ).toThrow(BuyerShowPromptError)
    expect(() =>
      parseBuyerShowRecognition(
        JSON.stringify({
          ...payload,
          shots: [payload.shots[0], payload.shots[0]],
        }),
        input,
      ),
    ).toThrow(/重复/)
    expect(() =>
      parseBuyerShowRecognition(
        JSON.stringify({ ...payload, colorHex: 'black' }),
        input,
      ),
    ).toThrow(/颜色值/)
  })
})
