import type { RefObject } from "react"
import { play } from "./motion"
import { useIsomorphicLayoutEffect } from "./useIsomorphicLayoutEffect"
import { useLeave } from "./useLeave"

/**
 * A strip between the toolbar and the rows — a selection's actions, a refused
 * edit, a failed load — unrolls from under what is above it, and rolls back.
 *
 * It has to push the rows down; played this way they go down with it instead
 * of being somewhere else a moment later. What moves is its bottom margin, so
 * its words are never squeezed.
 *
 * @param ref - The strip.
 */
export function useStrip(ref: RefObject<HTMLElement | null>): void {
  useLeave(ref)
  useIsomorphicLayoutEffect(() => {
    if (ref.current) play(ref.current, { marginBottom: `${-ref.current.offsetHeight}px`, opacity: 0 }, "base")
  }, [ref])
}
