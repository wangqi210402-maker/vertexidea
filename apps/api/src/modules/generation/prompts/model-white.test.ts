import { describe, expect, it } from 'vitest'
import type { ModelWhiteJobInput } from '@vertexidea/shared'
import {
  assignModelWhiteSeats,
  buildModelWhitePromptWriterMessages,
  buildModelWhiteStills,
  ModelWhitePromptError,
} from './model-white.js'
import type { WhiteBgDossier } from './white-bg.js'

const dossier: WhiteBgDossier = {
  primaryIndex: 0,
  colorHex: '#1A1A1A',
  colorName: '黑色漆皮',
  material: '漆皮',
  structure: '尖头，细跟，鞋头有蝴蝶结',
}

const input: ModelWhiteJobInput = {
  feature: 'model-white',
  productImageUrls: ['https://cdn.example/shoe.jpg'],
  identityImageUrl: 'https://cdn.example/face.jpg',
  fullbodyImageUrl: 'https://cdn.example/body.jpg',
  resolution: '2K',
  rounds: 1,
}

const stand =
  'Full-body lookbook on a pure white seamless. She stands in a three-quarter turn, weight on the back leg, front foot angled toward the camera, both shoes fully visible, eyes on the lens.'
const sitStool =
  'Full-body lookbook on a pure white seamless. She sits on a round wooden stool, ankles crossed, both shoes fully visible, eyes on the lens, no other props.'
const standTwo =
  'Full-body lookbook on a pure white seamless. She stands square to the camera with one knee soft and a hand resting near her collarbone, both shoes flat and fully visible.'
const sitSofa =
  'Full-body lookbook on a pure white seamless. She sits on the front edge of a light fabric sofa, one leg extended, both shoes fully visible, eyes on the lens.'

describe('assignModelWhiteSeats', () => {
  it('flips a coin for one round and keeps both seats when several rounds match', () => {
    expect(assignModelWhiteSeats(1, () => 0)).toEqual(['stool'])
    expect(assignModelWhiteSeats(1, () => 0.9)).toEqual(['sofa'])
    expect(assignModelWhiteSeats(2, () => 0)).toEqual(['sofa', 'stool'])
  })
})

describe('buildModelWhitePromptWriterMessages', () => {
  it('asks for one standing prompt and one sitting prompt without a fixed pose script', () => {
    const messages = buildModelWhitePromptWriterMessages({
      input,
      dossier,
      seats: ['sofa'],
    })
    const text = messages.map((message) => message.content).join('\n')
    expect(text).toContain('sofa')
    expect(text).toContain('黑色漆皮')
    expect(text).toContain('#1A1A1A')
    expect(text).not.toContain('P1-1')
    expect(text).not.toContain('plain matte white cube')
  })
})

describe('buildModelWhiteStills', () => {
  it('keeps the written pose and locks the shoe colour', () => {
    const stills = buildModelWhiteStills({
      raw: JSON.stringify({
        pairs: [
          {
            standName: '侧身轻迈',
            stand,
            sitName: '圆凳交叠',
            sit: sitStool,
          },
        ],
      }),
      rounds: 1,
      seats: ['stool'],
      dossier,
      productCount: 1,
      hasGarment: false,
    })
    expect(stills.map((still) => still.id)).toEqual(['stand-1', 'sit-1'])
    expect(stills[0]?.poseName).toBe('侧身轻迈')
    expect(stills[0]?.prompt.startsWith(stand)).toBe(true)
    expect(stills[0]?.prompt).toContain('#1A1A1A')
    expect(stills[0]?.prompt).not.toContain('plain matte white cube')
    expect(stills[1]?.prompt).toContain('stool')
  })

  it('accepts fenced JSON and orders every stand before the sits', () => {
    const stills = buildModelWhiteStills({
      raw: '```json\n' + JSON.stringify({
        pairs: [
          { standName: '轻迈', stand, sitName: '坐凳', sit: sitStool },
          { standName: '站定', stand: standTwo, sitName: '沙发', sit: sitSofa },
        ],
      }) + '\n```',
      rounds: 2,
      seats: ['stool', 'sofa'],
      dossier,
      productCount: 1,
      hasGarment: false,
    })
    expect(stills.map((still) => still.id)).toEqual([
      'stand-1',
      'stand-2',
      'sit-1',
      'sit-2',
    ])
    expect(stills.map((still) => still.poseName)).toEqual([
      '轻迈',
      '站定',
      '坐凳',
      '沙发',
    ])
  })

  it('rejects a sitting prompt that ignores the drawn seat', () => {
    expect(() =>
      buildModelWhiteStills({
        raw: JSON.stringify({
          pairs: [{ stand, sit: sitStool.replaceAll('stool', 'chair') }],
        }),
        rounds: 1,
        seats: ['stool'],
        dossier,
        productCount: 1,
        hasGarment: false,
      }),
    ).toThrow(ModelWhitePromptError)
  })

  it('rejects a repeated pose', () => {
    expect(() =>
      buildModelWhiteStills({
        raw: JSON.stringify({
          pairs: [
            { stand, sit: sitStool },
            { stand, sit: sitSofa },
          ],
        }),
        rounds: 2,
        seats: ['stool', 'sofa'],
        dossier,
        productCount: 1,
        hasGarment: false,
      }),
    ).toThrow(/写重/)
  })
})
