import { useEffect, useId } from 'react'

const open = new Set<string>()

/** Marks something on screen that is not in the save file, such as half-typed text. */
export function useUnsaved(active: boolean) {
  const id = useId()
  useEffect(() => {
    if (!active) return
    open.add(id)
    return () => {
      open.delete(id)
    }
  }, [active, id])
}
export const hasUnsaved = () => open.size > 0

/** How long the App must be left alone before it restarts on its own. */
export const idleBeforeRestart = 60 * 1000

export function mayRestart(state: {
  ready: boolean
  tried: boolean
  unsaved: boolean
  lastInput: number
  now: number
}) {
  return (
    state.ready &&
    !state.tried &&
    !state.unsaved &&
    state.now - state.lastInput >= idleBeforeRestart
  )
}
