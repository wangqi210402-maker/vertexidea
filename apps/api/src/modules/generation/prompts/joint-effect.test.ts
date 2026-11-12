import { describe, expect, it } from 'vitest'
import { buildJointEffectRecognitionPrompt } from './joint-effect.js'
import { effectReplacementPromptFor } from './effect-replacement.js'

describe('buildJointEffectRecognitionPrompt', () => {
  it('defaults to shoes wording', () => {
    const prompt = buildJointEffectRecognitionPrompt(1)
    expect(prompt).toContain('目标商品图')
    expect(prompt).toContain('衣物与背景保持不变')
  })

  it('names uploaded slots instead of guessing', () => {
    const prompt = buildJointEffectRecognitionPrompt(1, {
      modelCount: 1,
      garmentCount: 1,
      backgroundCount: 1,
    })
    expect(prompt).toContain('图2是商品图')
    expect(prompt).toContain('图3是模特图')
    expect(prompt).toContain('图4是服装图')
    expect(prompt).toContain('图5是场景图')
    expect(prompt).toContain('不要返回 no_product_shoe')
    expect(prompt).toContain('色块只针对鞋子')
    expect(prompt).toContain('不要为服装写色码')
    expect(prompt).toContain('不要为模特写色码')
    expect(prompt).toContain('不要为背景写色码')
    expect(prompt).toContain('不要因此 CANNOT_EDIT')
    expect(prompt).not.toContain('请分类为鞋/衣服/背景')
  })

  it('branches smart classification', () => {
    const prompt = buildJointEffectRecognitionPrompt(3, { swapMode: 'smart' })
    expect(prompt).toContain('附带素材')
    expect(prompt).toContain('智能替换')
  })

  it('branches combo binding and requires 2+ products', () => {
    expect(() =>
      buildJointEffectRecognitionPrompt(1, { swapMode: 'combo' }),
    ).toThrow(/组合商品替换/)
    const prompt = buildJointEffectRecognitionPrompt(2, { swapMode: 'combo' })
    expect(prompt).toContain('按位置绑定')
    expect(prompt).toContain('组合商品替换')
  })

  it('always includes user-intent system clause', () => {
    const prompt = buildJointEffectRecognitionPrompt(1)
    expect(prompt).toContain('若消息末尾含「【用户补充需求】」')
    expect(prompt).toContain('按默认替换流程')
    expect(prompt.endsWith('按默认替换流程，不臆造用户偏好。')).toBe(true)
  })

  it('asks every mode for a refusal reason code', () => {
    for (const swapMode of ['shoes', 'smart', 'combo'] as const) {
      const count = swapMode === 'shoes' ? 1 : 2
      const prompt = buildJointEffectRecognitionPrompt(count, { swapMode })
      expect(prompt).toContain('CANNOT_EDIT')
      expect(prompt).toContain('color_conflict')
    }
    const rear = buildJointEffectRecognitionPrompt(1, { detectRearView: true })
    expect(rear).toContain('不要输出 VIEW= 行')
  })

  it('appends userPrompt block when provided', () => {
    const prompt = buildJointEffectRecognitionPrompt(1, {
      userPrompt: '  强调鞋面光泽  ',
    })
    expect(prompt).toContain('【用户补充需求】\n强调鞋面光泽')
    expect(prompt.endsWith('强调鞋面光泽')).toBe(true)
  })
})

describe('effectReplacementPromptFor', () => {
  it('keeps clothes for shoes; allows clothes for smart', () => {
    expect(effectReplacementPromptFor('shoes')).toContain('保留背景、道具、人物、腿姿、衣物')
    expect(effectReplacementPromptFor('smart')).toContain('衣服替换')
    expect(effectReplacementPromptFor('combo')).toContain('绑定')
  })

  it('applies rear geometry override', () => {
    expect(effectReplacementPromptFor('shoes', 'rear')).toContain(
      '不提供旧鞋的体积',
    )
  })
})
