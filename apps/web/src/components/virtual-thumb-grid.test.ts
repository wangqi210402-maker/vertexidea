import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  colsForWidth,
  isNearScrollEnd,
  layoutThumbGrid,
  nextMeasuredWidth,
  productPageColumnsForDensity,
  resolveLayoutWidth,
} from './virtual-thumb-grid-layout.js'

describe('virtual-thumb-grid layout', () => {
  it('picks columns by breakpoint', () => {
    const cols = { base: 2, sm: 3, md: 4, lg: 5 }
    assert.equal(colsForWidth(500, cols), 2)
    assert.equal(colsForWidth(700, cols), 3)
    assert.equal(colsForWidth(800, cols), 4)
    assert.equal(colsForWidth(1200, cols), 5)
  })

  it('computes cell size from width and gap', () => {
    const layout = layoutThumbGrid({
      width: 430,
      columns: { base: 4 },
      gap: 10,
      itemCount: 8,
    })
    assert.equal(layout.colCount, 4)
    assert.equal(layout.rowCount, 2)
    assert.equal(layout.cellSize, 100)
  })

  it('maps density presets like shore productPage*', () => {
    assert.deepEqual(productPageColumnsForDensity('lg'), {
      base: 2,
      sm: 3,
      lg: 4,
    })
    assert.equal(productPageColumnsForDensity('sm').lg, 6)
    assert.equal(productPageColumnsForDensity('detail').lg, 3)
  })

  it('keeps prior width when measurement collapses to 0', () => {
    assert.equal(nextMeasuredWidth(400, 0), 400)
    assert.equal(nextMeasuredWidth(0, 0), 0)
    assert.equal(resolveLayoutWidth(0), 0)
    assert.equal(resolveLayoutWidth(320), 320)
  })

  it('detects near scroll end', () => {
    assert.equal(
      isNearScrollEnd({
        scrollOffset: 600,
        clientHeight: 400,
        totalSize: 1100,
        threshold: 200,
      }),
      true,
    )
    assert.equal(
      isNearScrollEnd({
        scrollOffset: 0,
        clientHeight: 400,
        totalSize: 2000,
        threshold: 200,
      }),
      false,
    )
  })
})
