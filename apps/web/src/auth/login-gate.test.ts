import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

/**
 * Pure helpers mirroring LoginGate from-path rules (no React/DOM).
 * Dialog open/close is covered by provider wiring + acceptance checklist.
 */

function resolveFromPath(
  optsFrom: string | undefined,
  current: string,
): string {
  return optsFrom?.trim() || current
}

function navigateLoginState(fromPath: string | null, current: string): string {
  const from =
    fromPath && !fromPath.startsWith('/login') ? fromPath : current
  return from
}

describe('LoginGate from path', () => {
  it('prefers explicit from over current location', () => {
    assert.equal(
      resolveFromPath('/imagegen?x=1', '/workbench'),
      '/imagegen?x=1',
    )
  })

  it('falls back to current when from omitted', () => {
    assert.equal(resolveFromPath(undefined, '/imagegen'), '/imagegen')
  })

  it('avoids nesting /login as from', () => {
    assert.equal(
      navigateLoginState('/login', '/imagegen'),
      '/imagegen',
    )
    assert.equal(
      navigateLoginState('/imagegen/product-set', '/videogen'),
      '/imagegen/product-set',
    )
  })
})
