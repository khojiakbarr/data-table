import { Component, type ReactNode, type RefObject } from "react"
import { play } from "../core/motion"
import { LEAVING_ATTRIBUTE } from "../core/useLeave"

export interface FlipProps {
  /** What the places depend on; items move only when this changes. */
  on: unknown
  within: RefObject<HTMLElement | null>
  /** Which elements move, as a selector. One may hold others. */
  items: string
  children: ReactNode
}

/** Where each item stands, from the top of the page's view. */
function topsOf({ within, items }: FlipProps): Map<Element, number> {
  const found = within.current?.querySelectorAll(`:is(${items}):not([${LEAVING_ATTRIBUTE}])`) ?? []
  return new Map(Array.from(found, (element) => [element, element.getBoundingClientRect().top]))
}

/**
 * Slides the items of a list to their new place when one is moved, opened or
 * taken out, rather than having the list blink into its new order.
 *
 * A class for `getSnapshotBeforeUpdate`: the old places have to be read after
 * React has decided on the change and before it touches the page, which no hook
 * runs between.
 *
 * @example
 * <Flip on={order.join()} within={listRef} items="li"><ul ref={listRef}>…</ul></Flip>
 */
export class Flip extends Component<FlipProps> {
  override getSnapshotBeforeUpdate(previous: FlipProps): Map<Element, number> | null {
    return previous.on === this.props.on ? null : topsOf(this.props)
  }

  override componentDidUpdate(_props: FlipProps, _state: unknown, before: Map<Element, number> | null): void {
    if (before === null) return
    const moves = new Map<Element, number>()
    for (const [element, top] of topsOf(this.props)) moves.set(element, (before.get(element) ?? top) - top)
    for (const [element, move] of moves) {
      // An item inside another is carried by it, and moves only by what is left.
      const holder = element.parentElement?.closest(this.props.items)
      const own = move - ((holder && moves.get(holder)) ?? 0)
      if (Math.abs(own) >= 1 && element instanceof HTMLElement) play(element, { transform: `translateY(${own}px)` }, "base")
    }
  }

  override render(): ReactNode {
    return this.props.children
  }
}
