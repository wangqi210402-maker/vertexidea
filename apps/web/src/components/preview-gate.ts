/**
 * Single active hover-preview player gate.
 * claim() pauses / notifies the previous owner; only one cardId is active.
 */

type Listener = (activeId: string | null) => void

let activeId: string | null = null
const listeners = new Set<Listener>()

function emit(): void {
  for (const l of listeners) l(activeId)
}

export const previewGate = {
  getActive(): string | null {
    return activeId
  },

  claim(cardId: string): void {
    if (activeId === cardId) return
    activeId = cardId
    emit()
  },

  release(cardId: string): void {
    if (activeId !== cardId) return
    activeId = null
    emit()
  },

  isActive(cardId: string): boolean {
    return activeId === cardId
  },

  subscribe(listener: Listener): () => void {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
}
