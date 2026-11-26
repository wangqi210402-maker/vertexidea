import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  groupByProductFolder,
  groupByTopFolder,
  groupDetailTemplateFolders,
  isUploadImage,
  productFolderSku,
  topFolderName,
} from './collect-upload-images.ts'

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

  it('groups dragged template folders by top path segment', () => {
    assert.equal(topFolderName('短靴详情/a.jpg'), '短靴详情')
    assert.equal(topFolderName('a.jpg'), null)
    const groups = groupByTopFolder(
      [{ path: '短靴/a.jpg' }, { path: '短靴/b.jpg' }, { path: '长靴/c.png' }],
      (f) => f.path,
    )
    assert.ok(groups)
    assert.deepEqual(
      groups!.map((g) => ({ sku: g.sku, n: g.items.length })),
      [
        { sku: '短靴', n: 2 },
        { sku: '长靴', n: 1 },
      ],
    )
  })

  it('detail template grouping prefers parent/sku then top folder', () => {
    const nested = groupDetailTemplateFolders(
      ['父/模板甲/1.jpg', '父/模板乙/2.jpg'],
      (p) => p,
    )
    assert.deepEqual(
      nested!.map((g) => g.sku),
      ['模板甲', '模板乙'],
    )
    const flat = groupDetailTemplateFolders(
      ['模板甲/1.jpg', '模板乙/2.jpg'],
      (p) => p,
    )
    assert.deepEqual(
      flat!.map((g) => g.sku),
      ['模板甲', '模板乙'],
    )
  })
})
