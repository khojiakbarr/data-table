import { useSyncExternalStore } from "react"

/** Nothing ever changes: the answer differs only between the server's snapshot and the browser's. */
const subscribeToNothing = () => () => {}

/**
 * Whether browser-only state may be read in this render.
 *
 * `false` on the server and in the one render that hydrates its HTML, `true`
 * everywhere else — so an application rendered only in the browser reads its
 * stored layout in the very first render, with no flash of the default one,
 * while a hydrating one matches the server's markup first and then switches.
 *
 * @returns False while rendering on the server or hydrating.
 */
export function useIsHydrated(): boolean {
  return useSyncExternalStore(subscribeToNothing, () => true, () => false)
}
