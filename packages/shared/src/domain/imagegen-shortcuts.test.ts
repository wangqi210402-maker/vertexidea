import { describe, expect, it } from 'vitest'
import {
  DEFAULT_IMAGEGEN_SHORTCUTS,
  ephemeralAfterSelect,
  imagegenModuleEntryPath,
  imagegenShortcutsFromStored,
  imagegenShortcutsToStored,
  normalizeImagegenShortcutIds,
  parseImagegenShortcutIds,
  resolveVisibleShortcuts,
  shouldClearEphemeral,
} from './me.js'

const saved = [...DEFAULT_IMAGEGEN_SHORTCUTS]

describe('imagegen shortcuts', () => {
  it('rejects lists that are not four distinct known features', () => {
    expect(parseImagegenShortcutIds(saved)).toEqual(saved)
    expect(parseImagegenShortcutIds(['buyer-show'])).toBeNull()
    expect(
      parseImagegenShortcutIds([
        'buyer-show',
        'buyer-show',
        'creative',
        'white-bg',
      ]),
    ).toBeNull()
    expect(
      parseImagegenShortcutIds([
        'buyer-show',
        'creative',
        'white-bg',
        'not-a-feature',
      ]),
    ).toBeNull()
  })

  it('uses the default four when the stored value is empty or invalid', () => {
    expect(normalizeImagegenShortcutIds(undefined)).toEqual(saved)
    expect(imagegenShortcutsFromStored(null)).toEqual(saved)
    expect(imagegenShortcutsFromStored('')).toEqual(saved)
    expect(imagegenShortcutsFromStored('not-json')).toEqual(saved)
    expect(imagegenShortcutsFromStored(imagegenShortcutsToStored([
      'white-bg',
      'buyer-show',
      'creative',
      'product-set',
    ]))).toEqual(['white-bg', 'buyer-show', 'creative', 'product-set'])
  })

  it('opens 生图 on the saved first slot', () => {
    expect(imagegenModuleEntryPath(saved)).toBe('/imagegen/one-to-one-replace')
    expect(
      imagegenModuleEntryPath([
        'creative',
        'product-set',
        'buyer-show',
        'white-bg',
      ]),
    ).toBe('/imagegen/creative')
  })

  it('puts an unpinned open feature in slot 1 and restores otherwise', () => {
    expect(resolveVisibleShortcuts(saved, 'buyer-show', 'buyer-show')).toEqual([
      'buyer-show',
      'product-set',
      'creative',
      'bg-replace',
    ])
    expect(resolveVisibleShortcuts(saved, 'buyer-show', 'creative')).toEqual(
      saved,
    )
    expect(resolveVisibleShortcuts(saved, null, 'white-bg')).toEqual(saved)
    expect(ephemeralAfterSelect(saved, 'creative')).toBeNull()
    expect(ephemeralAfterSelect(saved, 'white-bg')).toBe('white-bg')
    expect(shouldClearEphemeral(saved, 'creative', 'buyer-show')).toBe(true)
    expect(shouldClearEphemeral(saved, 'buyer-show', 'buyer-show')).toBe(false)
    expect(
      shouldClearEphemeral(
        ['buyer-show', 'product-set', 'creative', 'bg-replace'],
        'buyer-show',
        'buyer-show',
      ),
    ).toBe(true)
  })
})