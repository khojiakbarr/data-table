import { afterEach, describe, expect, it, vi } from "vitest"
import { parseDuration, play } from "./motion"

/** An element that records what it was asked to play, as jsdom animates nothing. */
function stage(tokens: Record<string, string>) {
  const element = document.createElement("div")
  for (const [name, value] of Object.entries(tokens)) element.style.setProperty(name, value)
  document.body.append(element)
  const animate = vi.fn(() => ({}) as Animation)
  element.animate = animate
  return { element, animate }
}

/** The visitor's system setting. */
const reduceMotion = (matches: boolean) => vi.stubGlobal("matchMedia", () => ({ matches }))

describe("play", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    document.body.replaceChildren()
  })

  it("is timed by the table's own tokens", () => {
    const { element, animate } = stage({ "--dt-motion": "200ms", "--dt-ease": "ease-in" })
    play(element, { transform: "translateX(8px)" }, "base")
    expect(animate).toHaveBeenCalledWith([{ transform: "translateX(8px)" }, {}], { duration: 200, easing: "ease-in" })
  })

  it("plays nothing when the host set the token to 0", () => {
    const { element, animate } = stage({ "--dt-motion": "0ms" })
    expect(play(element, { opacity: 0 }, "base")).toBeNull()
    expect(animate).not.toHaveBeenCalled()
  })

  it("keeps the fade and drops the movement for a visitor who wants less motion", () => {
    reduceMotion(true)
    const { element, animate } = stage({ "--dt-motion": "200ms" })
    play(element, { opacity: 0, transform: "translateX(8px)" }, "base")
    expect(animate).toHaveBeenCalledWith([{ opacity: 0 }, {}], expect.anything())
    expect(play(element, { transform: "translateX(8px)" }, "base")).toBeNull()
  })
})

describe("parseDuration", () => {
  it("reads seconds and milliseconds, and nothing else", () => {
    expect([parseDuration("150ms"), parseDuration(" 0.2s"), parseDuration(""), parseDuration("fast")]).toEqual([150, 200, 0, 0])
  })
})
