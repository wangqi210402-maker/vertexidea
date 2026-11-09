import { describe, expect, it } from 'vitest'
import { parseVideogenReverseResult } from './videogen-reverse-parse.js'

describe('parseVideogenReverseResult', () => {
  it('parses JSON object', () => {
    const parsed = parseVideogenReverseResult(
      JSON.stringify({
        name: '街拍换鞋',
        prompt: '生成一条5秒、9:16的写实女鞋短视频。@图片1：鞋子…',
        needsDialogue: false,
        generateAudio: true,
      }),
    )
    expect(parsed.name).toBe('街拍换鞋')
    expect(parsed.prompt).toContain('@图片1')
    expect(parsed.needsDialogue).toBe(false)
    expect(parsed.generateAudio).toBe(true)
  })

  it('strips markdown fences', () => {
    const parsed = parseVideogenReverseResult(`\`\`\`json
{"name":"测试","prompt":"正文","needsDialogue":true,"generateAudio":false}
\`\`\``)
    expect(parsed.needsDialogue).toBe(true)
    expect(parsed.generateAudio).toBe(false)
  })
})
