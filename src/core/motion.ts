/**
 * The table's motion, played from the tokens a host can change.
 *
 * Most of it is CSS (the end of `styles.css`). What is here is what CSS cannot see:
 * that a row or a column has a new place, or how tall a strip is.
 */

/** Which token a movement is timed by: a control's answer, or a change of state. */
export type MotionSpeed = "fast" | "base"

const DURATION_TOKENS: Record<MotionSpeed, string> = {
  fast: "--dt-motion-fast",
  base: "--dt-motion",
}

/** Whether the visitor asked their system for less movement. */
export function isMotionReduced(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
}

/** `"200ms"` or `"0.2s"` in milliseconds; 0 for anything else, a missing token included. */
export function parseDuration(value: string): number {
  const amount = Number.parseFloat(value)
  if (!Number.isFinite(amount)) return 0
  return value.trim().endsWith("ms") ? amount : amount * 1000
}

/**
 * Animate an element from somewhere to where it already stands.
 *
 * Nothing is left behind when it ends, so an interrupted or missing animation
 * is only a change without a movement. For a visitor who wants less motion the
 * fade stays and the movement goes.
 *
 * @param element - What moves.
 * @param from - The first frame; the last one is the element's own style.
 * @param speed - Which duration token times it.
 * @returns The animation, or null where there is nothing to play or no way to play it.
 *
 * @example
 * play(row, { transform: "translateY(40px)" }, "base")
 */
export function play(element: HTMLElement, from: Keyframe, speed: MotionSpeed): Animation | null {
  if (typeof element.animate !== "function") return null
  const frame: Keyframe = isMotionReduced() ? (from["opacity"] === undefined ? {} : { opacity: from["opacity"] }) : from
  if (Object.keys(frame).length === 0) return null
  const style = getComputedStyle(element)
  const duration = parseDuration(style.getPropertyValue(DURATION_TOKENS[speed]))
  if (duration <= 0) return null
  return element.animate([frame, {}], { duration, easing: style.getPropertyValue("--dt-ease").trim() || "ease-out" })
}
