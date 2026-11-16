import { describe, expect, it } from 'vitest'
import {
  buildWhiteBgAnglePrompt,
  buildWhiteBgRecognitionPrompt,
  orderWhiteBgRefs,
  parseWhiteBgRecognition,
} from './white-bg.js'

const okText = `STATUS=ok
PRIMARY=2
COLOR=#1A1A1A
COLOR_NAME=黑色漆皮
MATERIAL=细密粒面、半哑光
STRUCTURE=方头，约 3.5cm 梯形粗跟，外侧面一枚金色金属扣。`

describe('parseWhiteBgRecognition', () => {
  it('reads a same-model dossier and keeps the named anchor', () => {
    const dossier = parseWhiteBgRecognition(okText, 3)
    expect(dossier.primaryIndex).toBe(1)
    expect(dossier.colorHex).toBe('#1A1A1A')
    expect(dossier.colorName).toBe('黑色漆皮')
    expect(dossier.structure).toContain('金色金属扣')
  })

  it('refuses mixed models but accepts legacy multi_color when COLOR is present', () => {
    expect(() =>
      parseWhiteBgRecognition('STATUS=multi_model\nSTRUCTURE=两款', 2),
    ).toThrow(/多个型号/)
    const dossier = parseWhiteBgRecognition(
      `STATUS=multi_color
PRIMARY=1
COLOR=#111111
COLOR_NAME=黑色
MATERIAL=哑光
STRUCTURE=圆头低跟，鞋面黑色。`,
      2,
    )
    expect(dossier.primaryIndex).toBe(0)
    expect(dossier.colorHex).toBe('#111111')
  })
})

describe('buildWhiteBgAnglePrompt', () => {
  it('locks the camera and only repeats observed structure', () => {
    const dossier = parseWhiteBgRecognition(okText, 2)
    const prompt = buildWhiteBgAnglePrompt('sole', dossier, '只要黑色')
    expect(prompt).toContain('鞋底')
    expect(prompt).toContain('90 度')
    expect(prompt).toContain('方头')
    expect(prompt).toContain('不要任何投影')
    expect(prompt).toContain('只要黑色')
    expect(prompt).not.toContain('通常')
  })
})

describe('orderWhiteBgRefs', () => {
  it('moves the texture anchor to the front', () => {
    expect(orderWhiteBgRefs(['a', 'b', 'c'], 2)).toEqual(['c', 'a', 'b'])
    expect(orderWhiteBgRefs(['a', 'b'], 0)).toEqual(['a', 'b'])
  })
})

describe('buildWhiteBgRecognitionPrompt', () => {
  it('tells the model that every image is the same shoe and defaults color to 图1', () => {
    const prompt = buildWhiteBgRecognitionPrompt(2, '只要黑色')
    expect(prompt).toContain('同一个型号')
    expect(prompt).toContain('【用户补充需求】')
    expect(prompt).toContain('只要黑色')
    expect(prompt).toContain('STATUS=ok')
    expect(prompt).toContain('目标色默认以图1为准')
    expect(prompt).toContain('不要返回 multi_color')
    expect(buildWhiteBgRecognitionPrompt(3)).toContain('一次性任务')
  })
})
