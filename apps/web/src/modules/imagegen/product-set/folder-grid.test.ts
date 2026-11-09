import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  applyFolderSelection,
  folderCategoryLabel,
  folderSelectionState,
  folderToggleIds,
  folderToggleRequestIds,
  groupByCategoryFolder,
  overviewFolderItems,
} from './folder-grid.js'
import { sceneFolderKey } from './types.js'

describe('folder-grid', () => {
  it('labels empty category as 未分组', () => {
    assert.equal(folderCategoryLabel(null), '未分组')
    assert.equal(folderCategoryLabel('  '), '未分组')
    assert.equal(folderCategoryLabel('靴类'), '靴类')
  })

  it('groups items by category folder', () => {
    const groups = groupByCategoryFolder(
      [
        { id: 'a', category: '女鞋' },
        { id: 'b', category: '女鞋' },
        { id: 'c', category: null },
        { id: 'd', category: '靴类' },
      ],
      (item) => item.category,
    )
    assert.equal(groups.length, 3)
    assert.deepEqual(
      groups.find((g) => g.key === '女鞋')?.items.map((i) => i.id),
      ['a', 'b'],
    )
    assert.equal(groups.find((g) => g.key === '未分组')?.items.length, 1)
    assert.equal(groups.find((g) => g.key === '靴类')?.items.length, 1)
  })

  it('computes folder selection all / partial / none', () => {
    assert.deepEqual(folderSelectionState(['1', '2'], ['1', '2']), {
      selectedCount: 2,
      allSelected: true,
      partial: false,
    })
    assert.deepEqual(folderSelectionState(['1', '2'], ['1']), {
      selectedCount: 1,
      allSelected: false,
      partial: true,
    })
    assert.deepEqual(folderSelectionState(['1', '2'], []), {
      selectedCount: 0,
      allSelected: false,
      partial: false,
    })
  })

  it('applies folder multi-select without duplicating ids', () => {
    assert.deepEqual(applyFolderSelection(['a'], ['b', 'c'], true), [
      'a',
      'b',
      'c',
    ])
    assert.deepEqual(applyFolderSelection(['a', 'b', 'c'], ['b'], false), [
      'a',
      'c',
    ])
    assert.deepEqual(
      applyFolderSelection(['a', 'b'], ['a', 'b'], true),
      ['a', 'b'],
    )
  })

  it('keeps stub on overview and selects via leaf ids', () => {
    const stub = { id: 'setpack:g/s', packStub: true as const }
    const leaves = [
      { id: 'set:g/s/0:a', packStub: false as const },
      { id: 'set:g/s/1:b', packStub: false as const },
      { id: 'set:g/s/2:c', packStub: false as const },
    ]
    const mixed = [stub, ...leaves]
    assert.deepEqual(
      overviewFolderItems(mixed).map((i) => i.id),
      [stub.id],
    )
    assert.deepEqual(folderToggleIds(mixed), leaves.map((l) => l.id))
    assert.deepEqual(folderToggleRequestIds(mixed), [stub.id])
    assert.deepEqual(folderToggleIds([stub]), [stub.id])
    assert.deepEqual(
      folderSelectionState(folderToggleIds(mixed), leaves.map((l) => l.id)),
      { selectedCount: 3, allSelected: true, partial: false },
    )
  })

  it('groups effect scenes by 套图 folderKey, not 类目 category', () => {
    const scenes = [
      {
        id: '1',
        category: '平底鞋',
        folderKey: '平底鞋06S8J4',
      },
      {
        id: '2',
        category: '平底鞋',
        folderKey: '平底鞋06S8J4',
      },
      {
        id: '3',
        category: '平底鞋',
        folderKey: '平底鞋AA11',
      },
      {
        id: '4',
        category: '短靴',
        folderKey: '短靴99',
      },
    ]
    const groups = groupByCategoryFolder(scenes, (s) =>
      sceneFolderKey({
        id: s.id,
        name: s.id,
        thumbUrl: '',
        imageUrl: '',
        category: s.category,
        folderKey: s.folderKey,
      }),
    )
    assert.equal(groups.length, 3)
    assert.equal(
      groups.find((g) => g.key === '平底鞋06S8J4')?.items.length,
      2,
    )
    assert.equal(groups.find((g) => g.key === '平底鞋'), undefined)
    assert.equal(groups.find((g) => g.key === '平底鞋AA11')?.items.length, 1)
  })
})
