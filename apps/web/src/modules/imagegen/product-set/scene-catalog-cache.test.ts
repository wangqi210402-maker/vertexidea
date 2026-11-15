import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ImageSetDetail, ProductSetListResponse } from '@vertexidea/shared'
import {
  imageSetDetailToScenes,
  imageSetToPackStub,
} from './mappers.js'
import {
  mergeSceneCatalogStubs,
  productSetDetailToScenes,
  productSetListToStubs,
  sceneNeedsFullImageUrl,
  warmSceneStubsFromCaches,
} from './scene-catalog-cache.js'
import { sceneFolderKey, type ScenePick } from './types.js'

const LIST: ProductSetListResponse = {
  groups: ['平底鞋'],
  sets: [
    {
      id: '06SB34',
      group: '平底鞋',
      name: '平底鞋06SB34',
      count: 3,
      coverUrl: 'https://cdn.example/cover?X-Amz-Expires=900',
      coverKey: 'aicgy/平底鞋/06SB34/cover.webp',
    },
  ],
}

describe('productSetListToStubs', () => {
  it('maps coverKey onto stub objectKey + thumbObjectKey', () => {
    const stubs = productSetListToStubs(LIST)
    assert.equal(stubs.length, 1)
    assert.equal(stubs[0]!.packStub, true)
    assert.equal(stubs[0]!.objectKey, 'aicgy/平底鞋/06SB34/cover.webp')
    assert.equal(stubs[0]!.thumbObjectKey, 'aicgy/平底鞋/06SB34/cover.webp')
    assert.ok(stubs[0]!.thumbUrl.includes('cdn.example/cover'))
  })
})

describe('productSetDetailToScenes', () => {
  it('uses thumbKey for display and imageKey for job objectKey', () => {
    const leaves = productSetDetailToScenes({
      id: '06SB34',
      group: '平底鞋',
      name: '平底鞋06SB34',
      count: 1,
      coverUrl: null,
      coverKey: 'aicgy/cover.webp',
      scenes: [
        {
          name: '06SB34-18',
          thumbUrl: 'https://cdn.example/t.webp',
          imageUrl: 'https://cdn.example/full.jpg',
          thumbKey: 'aicgy/t.webp',
          imageKey: 'aicgy/full.jpg',
        },
      ],
    })
    assert.equal(leaves.length, 1)
    assert.equal(leaves[0]!.thumbObjectKey, 'aicgy/t.webp')
    assert.equal(leaves[0]!.objectKey, 'aicgy/full.jpg')
    assert.equal(leaves[0]!.imageUrl, 'https://cdn.example/full.jpg')
    assert.equal(leaves[0]!.packStub, false)
  })

  it('keeps preview leaves with thumb only and empty imageUrl', () => {
    const leaves = productSetDetailToScenes({
      id: '06SB34',
      group: '平底鞋',
      name: '平底鞋06SB34',
      count: 1,
      coverUrl: null,
      scenes: [
        {
          name: '06SB34-18',
          thumbUrl: 'https://cdn.example/t.webp',
          imageUrl: null,
          thumbKey: 'aicgy/t.webp',
          imageKey: 'aicgy/full.jpg',
        },
      ],
    })
    assert.equal(leaves.length, 1)
    assert.equal(leaves[0]!.thumbUrl, 'https://cdn.example/t.webp')
    assert.equal(leaves[0]!.imageUrl, '')
    assert.equal(leaves[0]!.objectKey, 'aicgy/full.jpg')
  })
})

describe('sceneNeedsFullImageUrl', () => {
  it('is true when objectKey present but imageUrl empty', () => {
    assert.equal(
      sceneNeedsFullImageUrl({
        id: 'a',
        name: 'a',
        thumbUrl: 't',
        imageUrl: '',
        objectKey: 'full.jpg',
        thumbObjectKey: 't.webp',
      }),
      true,
    )
    assert.equal(
      sceneNeedsFullImageUrl({
        id: 'b',
        name: 'b',
        thumbUrl: 't',
        imageUrl: 'https://cdn.example/full.jpg',
        objectKey: 'full.jpg',
      }),
      false,
    )
  })
})

describe('imageSetToPackStub / imageSetDetailToScenes', () => {
  it('wires coverObjectKey and scene thumbObjectKey', () => {
    const stub = imageSetToPackStub({
      id: 'set1',
      groupId: 'g1',
      group: '私有',
      name: '我的套图',
      count: 2,
      coverUrl: 'https://cdn.example/c',
      coverObjectKey: 'org/proj/thumb.webp',
    })
    assert.equal(stub.objectKey, 'org/proj/thumb.webp')
    assert.equal(stub.thumbObjectKey, 'org/proj/thumb.webp')

    const detail: ImageSetDetail = {
      id: 'set1',
      groupId: 'g1',
      group: '私有',
      name: '我的套图',
      count: 1,
      coverUrl: null,
      scenes: [
        {
          id: 'sc1',
          name: 'a',
          sortOrder: 0,
          objectKey: 'org/proj/full.jpg',
          thumbObjectKey: 'org/proj/a.thumb.webp',
          thumbUrl: 'https://cdn.example/a.webp',
          imageUrl: 'https://cdn.example/a.jpg',
        },
      ],
    }
    const leaves = imageSetDetailToScenes(detail)
    assert.equal(leaves[0]!.objectKey, 'org/proj/full.jpg')
    assert.equal(leaves[0]!.thumbObjectKey, 'org/proj/a.thumb.webp')
  })
})

describe('mergeSceneCatalogStubs', () => {
  it('keeps expanded leaves for folders that still have stubs', () => {
    const stubs = productSetListToStubs(LIST)
    const folder = sceneFolderKey(stubs[0]!)
    const leaf: ScenePick = {
      id: 'set:平底鞋/06SB34/0:06SB34-18',
      name: '06SB34-18',
      thumbUrl: 'https://cdn.example/t',
      imageUrl: 'https://cdn.example/f',
      folderKey: folder,
      category: '平底鞋',
      setId: '06SB34',
      packStub: false,
      objectKey: 'aicgy/full.jpg',
      thumbObjectKey: 'aicgy/t.webp',
    }
    const merged = mergeSceneCatalogStubs(stubs, [...stubs, leaf])
    assert.deepEqual(
      merged.filter((s) => !s.packStub),
      [leaf],
    )
    assert.equal(merged.filter((s) => s.packStub).length, 1)
  })

  it('drops leaves when stub folder disappears', () => {
    const stubs = productSetListToStubs(LIST)
    const leaf: ScenePick = {
      id: 'orphan',
      name: 'x',
      thumbUrl: '',
      imageUrl: '',
      folderKey: 'gone-folder',
      packStub: false,
    }
    const merged = mergeSceneCatalogStubs(stubs, [leaf])
    assert.ok(merged.every((s) => s.packStub))
  })
})

describe('warmSceneStubsFromCaches', () => {
  it('combines product-sets and image-sets', () => {
    const out = warmSceneStubsFromCaches({
      productSets: LIST,
      imageSets: {
        groups: [],
        sets: [
          {
            id: 'priv1',
            groupId: 'g',
            group: '私有',
            name: 'P',
            count: 1,
            coverUrl: 'https://cdn.example/p',
            coverObjectKey: 'k',
          },
        ],
      },
    })
    assert.ok(out.some((s) => s.id.startsWith('setpack:')))
    assert.ok(out.some((s) => s.id.startsWith('imgset:')))
  })
})
