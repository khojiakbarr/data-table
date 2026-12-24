import type { RefObject } from "react"
import { useIsomorphicLayoutEffect } from "./useIsomorphicLayoutEffect"

/** On an element React has let go of, while its last animation plays. */
export const LEAVING_ATTRIBUTE = "data-dt-leaving"

/** Longer than any leaving animation: a tab in the background may never finish one. */
const LONGEST_LEAVE_MS = 1000

/**
 * Let an element leave with an animation instead of vanishing.
 *
 * React removes an element at once, and everything about it is over at once:
 * its state, its listeners, its focus. Only the picture stays, put back where
 * it was, `inert` and hidden from assistive technology, until the animation
 * the stylesheet gives `[data-dt-leaving]` has played. With no animation there,
 * or in a browser that cannot tell, it is simply gone.
 *
 * @param ref - The outermost element of what leaves.
 *
 * @example
 * const ref = useRef<HTMLDivElement>(null)
 * useLeave(ref)
 */
export function useLeave(ref: RefObject<HTMLElement | null>): void {
  useIsomorphicLayoutEffect(() => {
    const node = ref.current
    if (!node || typeof node.getAnimations !== "function") return
    return () => {
      const { parentNode, nextSibling, offsetHeight } = node
      const scrolled = scrolledWithin(node)
      // After React's commit: StrictMode runs this cleanup on an element that stays.
      queueMicrotask(() => {
        if (node.isConnected || !parentNode?.isConnected) return
        node.setAttribute(LEAVING_ATTRIBUTE, "")
        node.setAttribute("aria-hidden", "true")
        node.toggleAttribute("inert", true)
        node.style.setProperty("--dt-leaving-height", `${offsetHeight}px`)
        parentNode.insertBefore(node, nextSibling?.parentNode === parentNode ? nextSibling : null)
        for (const [element, top] of scrolled) element.scrollTop = top
        const finished = node.getAnimations({ subtree: true }).filter(ends).map((animation) => animation.finished)
        const timeout = new Promise((resolve) => setTimeout(resolve, LONGEST_LEAVE_MS))
        void Promise.race([Promise.allSettled(finished), timeout]).then(() => node.remove())
      })
    }
  }, [ref])
}

/** Not a loading line or a shimmer, which run for ever. */
const ends = (animation: Animation): boolean => animation.effect?.getComputedTiming().endTime !== Infinity

/** What is scrolled inside an element, which taking it out of the page resets. */
function scrolledWithin(node: HTMLElement): [Element, number][] {
  return [node, ...node.querySelectorAll("*")].flatMap((element) => (element.scrollTop > 0 ? [[element, element.scrollTop]] : []))
}
