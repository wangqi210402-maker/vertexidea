import { describe, expect, it } from 'vitest'
import {
  JOINT_EFFECT_REFUSAL_FALLBACK,
  jointEffectRefusalMessage,
  prepareJointEffectPrompt,
} from './joint-effect.js'

const input = {
  effectImageUrls: ['https://example.com/effect.jpg'],
  productImageUrls: ['https://example.com/product.jpg'],
}

describe('jointEffectRefusalMessage', () => {
  it('maps color_conflict to the color sentence', () => {
    expect(jointEffectRefusalMessage('CANNOT_EDIT\ncolor_conflict')).toBe(
      '商品图颜色不一致，请只保留同一双鞋的照片',
    )
  })

  it('uses the fallback when the model gives no code', () => {
    expect(jointEffectRefusalMessage('CANNOT_EDIT')).toBe(
      JOINT_EFFECT_REFUSAL_FALLBACK,
    )
    expect(jointEffectRefusalMessage('CANNOT_EDIT\nnot_a_code')).toBe(
      JOINT_EFFECT_REFUSAL_FALLBACK,
    )
  })

  it('ignores a normal recognition body', () => {
    expect(
      jointEffectRefusalMessage(
        'VIEW=other\n图1中可见鞋改为图2同款；主色 #112233。',
      ),
    ).toBeNull()
  })
})

describe('prepareJointEffectPrompt refusal', () => {
  it('fails a color conflict before asking for a view header', async () => {
    await expect(
      prepareJointEffectPrompt(input, {
        detectRearView: true,
        recognize: async () => 'CANNOT_EDIT\ncolor_conflict',
      }),
    ).rejects.toThrow('商品图颜色不一致，请只保留同一双鞋的照片')
  })

  it('sends model and garment images in slot order', async () => {
    let imageUrls: string[] = []
    let prompt = ''
    const result = await prepareJointEffectPrompt(
      {
        effectImageUrls: ['https://example.com/effect.jpg'],
        productImageUrls: ['https://example.com/shoe.jpg'],
        modelImageUrls: ['https://example.com/model.jpg'],
        garmentImageUrls: ['https://example.com/coat.jpg'],
      },
      {
        recognize: async (req) => {
          imageUrls = req.imageUrls
          prompt = req.prompt
          return '图2换鞋，图3换人，图4换衣，主色 #112233。'
        },
      },
    )
    expect(imageUrls).toEqual([
      'https://example.com/effect.jpg',
      'https://example.com/shoe.jpg',
      'https://example.com/model.jpg',
      'https://example.com/coat.jpg',
    ])
    expect(prompt).toContain('图3是模特图')
    expect(prompt).toContain('图4是服装图')
    expect(result.prompt).toContain('模特图：')
    expect(result.prompt).toContain('服装图：')
    expect(result.prompt).not.toContain('{{EDIT_PROMPT}}')
  })

  it('keeps a rear-view edit prompt', async () => {
    const result = await prepareJointEffectPrompt(input, {
      detectRearView: true,
      recognize: async () =>
        'VIEW=other\n图1中可见鞋改为图2同款；主色 #112233，辅色 #445566。',
    })
    expect(result.view).toBe('other')
    expect(result.editPrompt).toContain('#112233')
    expect(result.prompt).toContain('#112233')
  })
})
