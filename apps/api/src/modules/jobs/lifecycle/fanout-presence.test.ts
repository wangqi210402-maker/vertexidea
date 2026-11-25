import { describe, expect, it } from 'vitest'
import { deriveTruth } from './truth.js'
import {
  fanoutChildIdGroups,
  fanoutDispatchBullId,
  overlayFanoutPresence,
  resolveFanoutPresence,
} from './fanout-presence.js'

describe('fanoutChildIdGroups', () => {
  it('keeps a model-white regenerate on the clicked pose', () => {
    const groups = fanoutChildIdGroups('model-white', 'job_1', {
      feature: 'model-white',
      productImageUrls: ['https://cdn.example/shoe.jpg'],
      identityImageUrl: 'https://cdn.example/face.jpg',
      fullbodyImageUrl: 'https://cdn.example/body.jpg',
      rounds: 2,
      onlyPose: 'sit-2',
    })
    expect(groups).toEqual([
      ['job_1__model-white__sit-2', 'job_1:model-white:sit-2'],
    ])
  })
})

describe('fanoutDispatchBullId', () => {
  it('keeps the product job id off the dispatch message', () => {
    expect(fanoutDispatchBullId('job_1', 'model-studio')).toBe(
      'job_1__model-studio__dispatch',
    )
    expect(fanoutDispatchBullId('job_1', 'creative')).toBeNull()
  })
})

describe('overlayFanoutPresence', () => {
  it('ignores a dispatch that has not enqueued stills', () => {
    expect(overlayFanoutPresence(['absent', 'absent'])).toBeNull()
  })

  it('keeps the product job while any still message is in the queue', () => {
    const presence = overlayFanoutPresence(['completed', 'active'])
    expect(presence).toBe('active')
    expect(
      deriveTruth({
        pgStatus: 'running',
        bullPresence: presence!,
        ageMs: null,
        workerHeartbeatAgeMs: 0,
        live: { status: 'running', progress: 10 },
      }).action,
    ).toBe('keep')
  })

  it('does not treat finished still messages as a dead worker', () => {
    const presence = overlayFanoutPresence(['completed', 'completed'])
    expect(presence).toBe('active')
    expect(
      deriveTruth({
        pgStatus: 'running',
        bullPresence: presence!,
        ageMs: null,
        workerHeartbeatAgeMs: 0,
        live: { status: 'running', progress: 90 },
      }).action,
    ).toBe('keep')
  })

  it('surfaces a queue failure only when every still message failed', () => {
    expect(overlayFanoutPresence(['failed', 'failed'])).toBe('failed')
  })

  it('does not settle when the dispatch message finishes before stills are visible', () => {
    const presence = resolveFanoutPresence({
      child: null,
      parent: 'completed',
      parentFinishedAgeMs: 800,
    })
    expect(presence).toBe('active')
    expect(
      deriveTruth({
        pgStatus: 'running',
        bullPresence: presence,
        ageMs: null,
        workerHeartbeatAgeMs: 0,
        live: { status: 'running', progress: 10 },
      }).action,
    ).toBe('keep')
  })
})
