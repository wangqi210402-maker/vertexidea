import { describe, expect, it } from 'vitest'
import {
  loadModelWhitePrepared,
  modelWhiteCancelPoseIds,
  modelWhitePoseBullId,
  modelWhitePoseBullIdCandidates,
} from './model-white-fanout.js'

describe('modelWhitePoseBullId', () => {
  it('joins without colons', () => {
    const id = modelWhitePoseBullId('job_1', 'standing')
    expect(id).toBe('job_1__model-white__standing')
    expect(id.includes(':')).toBe(false)
  })
})

describe('modelWhitePoseBullIdCandidates', () => {
  it('lists the new id first, then the legacy colon form', () => {
    expect(modelWhitePoseBullIdCandidates('job_1', 'standing')).toEqual([
      'job_1__model-white__standing',
      'job_1:model-white:standing',
    ])
  })
})

describe('modelWhiteCancelPoseIds', () => {
  it('covers the new slots and the old fixed pose ids', () => {
    const ids = modelWhiteCancelPoseIds()
    expect(ids).toContain('stand-1')
    expect(ids).toContain('sit-4')
    expect(ids).toContain('P1-1')
  })
})

describe('loadModelWhitePrepared', () => {
  const dossier = {
    primaryIndex: 0,
    colorHex: '#111111',
    colorName: '黑色',
    material: '皮',
    structure: '尖头',
  }

  it('reads written stills and drops a dossier that only has old pose ids', async () => {
    const redis = {
      async get() {
        return JSON.stringify({
          dossier,
          refs: ['https://cdn.example/face.jpg', 'https://cdn.example/body.jpg'],
          stills: [
            { id: 'stand-1', poseName: '侧身轻迈', prompt: 'stand prompt' },
            { id: 'sit-1', poseName: '坐沙发', prompt: 'sit prompt' },
          ],
        })
      },
    }
    const loaded = await loadModelWhitePrepared(redis, 'job_1')
    expect(loaded?.stills.map((still) => still.id)).toEqual(['stand-1', 'sit-1'])

    const legacy = {
      async get() {
        return JSON.stringify({
          dossier,
          refs: ['https://cdn.example/face.jpg'],
          poses: ['P1-1', 'P2-1'],
        })
      },
    }
    expect(await loadModelWhitePrepared(legacy, 'job_1')).toBeNull()
  })
})
