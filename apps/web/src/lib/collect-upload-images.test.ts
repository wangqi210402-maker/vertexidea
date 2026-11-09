import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  groupByProductFolder,
  isUploadImage,
  productFolderSku,
} from './collect-upload-images.js'

describe('collect-upload-images', () => {
  it('detects product folder sku from relative path', () => {
    assert.equal(productFolderSku('Brand/SKU-1/a.jpg'), 'SKU-1')
    assert.equal(productFolderSku('Brand/SKU-1/nested/b.png'), 'SKU-1')
    assert.equal(productFolderSku('SKU-1/a.jpg'), null)
    assert.equal(productFolderSku('a.jpg'), null)
  })

  it('groups by product folder', () => {
    const files = [
      { path: 'Root/A/1.jpg' },
      { path: 'Root/A/2.jpg' },
      { path: 'Root/B/1.jpg' },
      { path: 'Root/flat.jpg' },
    ]
    const groups = groupByProductFolder(files, (f) => f.path)
    assert.ok(groups)
    assert.equal(groups!.length, 2)
    assert.equal(groups![0]!.sku, 'A')
    assert.equal(groups![0]!.items.length, 2)
    assert.equal(groups![1]!.sku, 'B')
  })

  it('accepts jpeg/png/webp by name when mime empty', () => {
    const file = { name: 'x.JPG', type: '' } as File
    assert.equal(isUploadImage(file), true)
    assert.equal(isUploadImage({ name: 'x.heic', type: '' } as File), false)
  })

  it('folder batch tree Brand/SKU/*.jpg groups like UploadProductDialog', () => {
    const tree = [
      '品牌根/SKU-100/a.jpg',
      '品牌根/SKU-100/b.webp',
      '品牌根/SKU-200/c.png',
      '品牌根/orphan.jpg',
    ]
    const groups = groupByProductFolder(tree, (p) => p)
    assert.ok(groups)
    assert.equal(groups!.length, 2)
    assert.deepEqual(
      groups!.map((g) => ({ sku: g.sku, n: g.items.length })),
      [
        { sku: 'SKU-100', n: 2 },
        { sku: 'SKU-200', n: 1 },
      ],
    )
  })
})
