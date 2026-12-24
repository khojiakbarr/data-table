import { useRef, type FocusEvent } from "react"
import { useIsomorphicLayoutEffect } from "./useIsomorphicLayoutEffect"

/** Spread onto the element whose descendants may disappear while focused. */
export interface FocusFallbackProps {
  onFocus: (event: FocusEvent<HTMLElement>) => void
  onBlur: () => void
}

/**
 * Give the focus somewhere to go when the control holding it is removed.
 *
 * A "Clear" button that is gone once there is nothing to clear, a row scrolled
 * out of the rendered window: the browser hands their focus to `<body>`, and a
 * keyboard user's next Tab starts from the top of the page. React does not
 * report the blur of an element it removes, which is what tells that case
 * apart from a user who simply moved on.
 *
 * @param getFallback - The element to focus instead. Asked only when it is needed.
 * @returns Focus handlers for the container; see {@link FocusFallbackProps}.
 *
 * @example
 * const keepsFocus = useFocusFallback(() => sectionRef.current)
 * return <section ref={sectionRef} tabIndex={-1} {...keepsFocus}>…</section>
 */
export function useFocusFallback(getFallback: () => HTMLElement | null | undefined): FocusFallbackProps {
  const heldRef = useRef<Element | null>(null)

  // Every commit: any of them may be the one that removed the element.
  useIsomorphicLayoutEffect(() => {
    const held = heldRef.current
    if (held === null || held.isConnected) return
    heldRef.current = null
    // Somebody else has already said where the focus belongs.
    const { activeElement, body } = held.ownerDocument
    if (activeElement !== null && activeElement !== body) return
    getFallback()?.focus({ preventScroll: true })
  })

  return {
    onFocus: (event) => {
      heldRef.current = event.target
    },
    onBlur: () => {
      heldRef.current = null
    },
  }
}
