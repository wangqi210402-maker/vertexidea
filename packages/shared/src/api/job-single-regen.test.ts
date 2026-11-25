import { describe, expect, it } from 'vitest'
import { parseModelWhiteJobInput } from '../domain/model-white.js'
import { singleOutputJobInput } from './job-single-regen.js'

const modelWhite = {
  feature: 'model-white',
  productImageUrls: ['https://cdn.example/shoe.jpg'],
  identityImageUrl: 'https://cdn.example/face.jpg',
  fullbodyImageUrl: 'https://cdn.example/body.jpg',
  rounds: 2,
  count: 4,
  expectedOutputCount: 4,
}

describe('singleOutputJobInput', () => {
  it('keeps a one-still job as the same input', () => {
    const input = {
      feature: 'white-bg',
      angles: ['front'],
      count: 1,
      expectedOutputCount: 1,
    }
    expect(
      singleOutputJobInput({
        module: 'effectgen',
        feature: 'white-bg',
        input,
        slot: { angle: 'front' },
      }),
    ).toBe(input)
  })

  it('keeps only the clicked white-bg angle', () => {
    const input = {
      feature: 'white-bg',
      imageUrls: ['https://cdn.example/shoe.jpg'],
      angles: ['front', 'heel', 'sole'],
      count: 3,
      expectedOutputCount: 3,
    }
    expect(
      singleOutputJobInput({
        module: 'effectgen',
        feature: 'white-bg',
        input,
        slot: { angle: 'heel' },
      }),
    ).toMatchObject({
      angles: ['heel'],
      count: 1,
      expectedOutputCount: 1,
      imageUrls: input.imageUrls,
    })
    expect(input.angles).toEqual(['front', 'heel', 'sole'])
  })

  it('keeps only the clicked model-white pose', () => {
    const next = singleOutputJobInput({
      module: 'effectgen',
      feature: 'model-white',
      input: modelWhite,
      slot: { pose: 'sit-2' },
    })
    expect(next).toMatchObject({ onlyPose: 'sit-2', rounds: 2 })
    expect(parseModelWhiteJobInput(next).onlyPose).toBe('sit-2')
    expect(modelWhite).not.toHaveProperty('onlyPose')
  })

  it('leaves a model-white job that is already one pose unchanged', () => {
    const input = { ...modelWhite, rounds: 1, onlyPose: 'stand-1', count: 1 }
    expect(
      singleOutputJobInput({
        module: 'effectgen',
        feature: 'model-white',
        input,
        slot: { pose: 'stand-1' },
      }),
    ).toBe(input)
  })

  it('asks count-based jobs for one still', () => {
    const buyer = { feature: 'buyer-show', count: 4, expectedOutputCount: 4 }
    expect(
      singleOutputJobInput({
        module: 'effectgen',
        feature: 'buyer-show',
        input: buyer,
      }),
    ).toMatchObject({ count: 1, expectedOutputCount: 1 })

    const studio = {
      feature: 'model-studio',
      count: 3,
      userPrompt: '4张长发',
    }
    expect(
      singleOutputJobInput({
        module: 'effectgen',
        feature: 'model-studio',
        input: studio,
      }),
    ).toMatchObject({ count: 1, expectedOutputCount: 1, userPrompt: '4张长发' })

    const creative = { prompt: '白鞋', modelId: 'nb2', count: 4, expectedOutputCount: 4 }
    expect(
      singleOutputJobInput({
        module: 'imagegen',
        feature: 'creative',
        input: creative,
      }),
    ).toMatchObject({ count: 1, expectedOutputCount: 1 })
    expect(creative.count).toBe(4)
  })

  it('leaves a single creative still unchanged', () => {
    const input = { prompt: '白鞋', count: 1, expectedOutputCount: 1 }
    expect(
      singleOutputJobInput({
        module: 'imagegen',
        feature: 'creative',
        input,
      }),
    ).toBe(input)
  })
})
