import { describe, expect, it } from 'vitest'
import {
  buildVideogenReverseSystemPrompt,
  buildVideogenReverseUserText,
  normalizeVideogenPromptDurations,
} from './videogen-reverse.js'

const LEGEND = '@图片3：鞋子参考（1 张）。\n@视频1：模板参考视频。'

describe('buildVideogenReverseUserText', () => {
  it('omits the user-demand block when the prompt is empty', () => {
    const text = buildVideogenReverseUserText({
      durationSec: 8,
      userPrompt: '   ',
      partLabels: ['以下为 @图片1（鞋子参考）'],
    })
    expect(text).not.toContain('【用户需求】')
    expect(text).not.toContain('用户需求')
    expect(text).toContain('8')
  })

  it('includes the user-demand block only when the user typed text', () => {
    const text = buildVideogenReverseUserText({
      durationSec: 11,
      userPrompt: '强调鞋头反光',
      partLabels: ['以下为 @图片1（鞋子参考）'],
    })
    expect(text).toContain('【用户补充需求】')
    expect(text).toContain('强调鞋头反光')
    expect(text).toContain('必须写进成片提示词')
    expect(text).toContain('对齐 11')
  })

  it('writes the passed duration in seconds', () => {
    const text = buildVideogenReverseUserText({
      durationSec: 12.6,
      partLabels: [],
    })
    expect(text).toContain('13')
    expect(text).not.toContain('12.6')
  })
})

describe('buildVideogenReverseSystemPrompt', () => {
  it('locks the passed integer duration and the runtime slot legend', () => {
    const prompt = buildVideogenReverseSystemPrompt({
      mode: 'shoe',
      durationSec: 12.2,
      slotLegend: LEGEND,
    })
    expect(prompt).toContain('运镜剪辑师、场景氛围师和口播记录员')
    expect(prompt).toContain('生成一条12秒')
    expect(prompt).toContain('实测全长为 12 秒')
    expect(prompt).toContain('8–12秒')
    expect(prompt).toContain(LEGEND)
    expect(prompt).toContain('【本次槽位｜与实际上传一致】')
    expect(prompt).toContain('不换装、不换脸')
    expect(prompt).toContain('无字幕、水印、平台界面和片尾')
    expect(prompt).toContain('时间 | 说话人及唯一台词 | 画面、动作与表演')
    expect(prompt).not.toContain('@图片2：商品多视角参考板')
    expect(prompt).not.toContain('【用户需求】')
  })

  it('keeps face and apparel on their slots for the full swap mode', () => {
    const prompt = buildVideogenReverseSystemPrompt({
      mode: 'shoe_apparel_face',
      durationSec: 9,
      slotLegend: '@图片1：鞋子参考',
    })
    expect(prompt).toContain('人脸参考图槽位')
    expect(prompt).toContain('衣服参考图槽位')
    expect(prompt).toContain('不要继承视频里的原鞋、原装与原脸')
    expect(prompt).toContain('生成一条9秒')
  })

  it('writes only the uploaded scene slot and keeps the rest on the video', () => {
    const prompt = buildVideogenReverseSystemPrompt({
      slots: { shoe: false, apparel: false, model: false, background: true },
      durationSec: 8,
      slotLegend: '@图片1：场景参考（1 张）。\n@视频1：参考视频。',
    })
    expect(prompt).toContain('场景参考图槽位')
    expect(prompt).toContain('本任务不换鞋')
    expect(prompt).toContain('本任务不换装')
    expect(prompt).toContain('本任务不换脸')
    expect(prompt).not.toContain('鞋子参考图槽位')
  })

  it('keeps a shoe-only swap from inventing apparel or a new person', () => {
    const prompt = buildVideogenReverseSystemPrompt({
      slots: { shoe: true, apparel: false, model: false, background: false },
      durationSec: 6,
      slotLegend: '@图片1：鞋子参考（1 张）。',
    })
    expect(prompt).toContain('鞋子参考图槽位')
    expect(prompt).toContain('不换装、不换脸')
    expect(prompt).toContain('本任务不换背景')
  })
})

describe('normalizeVideogenPromptDurations', () => {
  it('rewrites the opening and timeline to the measured seconds', () => {
    const out = normalizeVideogenPromptDurations(
      '生成一条5秒、9:16的写实女鞋短视频。0–2.4秒：走近。2.4–5秒：特写。',
      8,
    )
    expect(out.startsWith('生成一条8秒')).toBe(true)
    expect(out).toContain('0–2秒')
    expect(out).toContain('2–5秒')
    expect(out).not.toContain('2.4')
  })
})
