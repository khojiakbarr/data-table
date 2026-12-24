import { act, render, screen } from "@testing-library/react"
import { useRef, useState } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { useStrip } from "../core/useStrip"
import { Flip } from "./Flip"
import { TableMotion } from "./TableMotion"

/** jsdom lays out and animates nothing: a row is 40px tall here, a column 100px wide, and what was played is recorded. */
let played: { name: string; from: Keyframe }[] = []
let finishLeaving = () => {}

const indexIn = (element: Element) => Array.from(element.parentElement?.children ?? []).indexOf(element)
const nameOf = (element: Element) =>
  element.getAttribute("data-dt-row") ?? element.getAttribute("data-column-id") ?? element.getAttribute("data-name") ?? ""

beforeEach(() => {
  played = []
  Element.prototype.animate = function (this: Element, frames) {
    played.push({ name: nameOf(this), from: (frames as Keyframe[])[0] ?? {} })
    return {} as Animation
  }
  const finished = new Promise<Animation>((resolve) => {
    finishLeaving = () => resolve({} as Animation)
  })
  Element.prototype.getAnimations = () =>
    [{ finished, effect: { getComputedTiming: () => ({ endTime: 100 }) } }] as unknown as Animation[]
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    if (this.tagName === "DIV") return { top: 0, bottom: 400, height: 400, left: 0 } as DOMRect
    return { top: indexIn(this) * 40, left: indexIn(this) * 100 } as DOMRect
  })
  document.documentElement.style.setProperty("--dt-motion", "200ms")
  vi.stubGlobal("requestAnimationFrame", (seen: () => void) => {
    seen()
    return 1
  })
})

afterEach(() => {
  delete (Element.prototype as Partial<Element>).animate
  delete (Element.prototype as Partial<Element>).getAnimations
  document.documentElement.removeAttribute("style")
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function Table({ rows, columns = ["name", "qty"], scope = "stock" }: { rows: string[]; columns?: string[]; scope?: string }) {
  const tableRef = useRef<HTMLTableElement>(null)
  const viewportRef = useRef<HTMLDivElement>(null)
  return (
    <div ref={viewportRef}>
      <table ref={tableRef}>
        <thead>
          <tr>{columns.map((id) => <th key={id} data-column-id={id} />)}</tr>
        </thead>
        <tbody>
          {rows.map((id) => (
            <tr key={id} data-dt-row={id}>{columns.map((column) => <td key={column} data-column-id={column} />)}</tr>
          ))}
        </tbody>
      </table>
      <TableMotion tableRef={tableRef} viewportRef={viewportRef} rows={rows} columns={columns.join()} scope={scope} />
    </div>
  )
}

describe("TableMotion", () => {
  it("slides sorted rows from where they were", () => {
    const { rerender } = render(<Table rows={["a", "b", "c"]} />)
    rerender(<Table rows={["c", "a", "b"]} />)
    expect(played).toEqual([
      { name: "c", from: { transform: "translateY(80px)" } },
      { name: "a", from: { transform: "translateY(-40px)" } },
      { name: "b", from: { transform: "translateY(-40px)" } },
    ])
  })

  it("fades a new row in and closes the gap of one that went", () => {
    const { rerender } = render(<Table rows={["a", "b", "c"]} />)
    rerender(<Table rows={["b", "c", "d"]} />)
    expect(played).toEqual([
      { name: "b", from: { transform: "translateY(40px)" } },
      { name: "c", from: { transform: "translateY(40px)" } },
      { name: "d", from: { opacity: 0 } },
    ])
  })

  it("moves a column whole, its header and its cells together", () => {
    const rows = ["a"]
    const { rerender } = render(<Table rows={rows} columns={["name", "qty"]} />)
    rerender(<Table rows={rows} columns={["qty", "name"]} />)
    expect(played.map(({ name, from }) => [name, from["transform"]])).toEqual([
      ["qty", "translateX(100px)"],
      ["name", "translateX(-100px)"],
      ["qty", "translateX(100px)"],
      ["name", "translateX(-100px)"],
    ])
  })

  it("moves nothing for the same rows, nor for another table", () => {
    const rows = ["a", "b"]
    const { rerender } = render(<Table rows={rows} />)
    rerender(<Table rows={rows} />)
    rerender(<Table rows={["b", "a"]} scope="another warehouse" />)
    expect(played).toEqual([])
  })
})

describe("Flip", () => {
  function List({ groups }: { groups: Record<string, string[]> }) {
    const ref = useRef<HTMLUListElement>(null)
    return (
      <Flip on={JSON.stringify(groups)} within={ref} items="li">
        <ul ref={ref}>
          {Object.entries(groups).map(([group, names]) => (
            <li key={group} data-name={group}>
              <ol>{names.map((name) => <li key={name} data-name={name} />)}</ol>
            </li>
          ))}
        </ul>
      </Flip>
    )
  }

  it("moves an item inside a group only by what the group does not carry it", () => {
    // Each stands 40px after the one before it on the page, wherever it is nested.
    vi.mocked(Element.prototype.getBoundingClientRect).mockImplementation(function (this: Element) {
      return { top: Array.from(document.querySelectorAll("li")).indexOf(this as HTMLLIElement) * 40 } as DOMRect
    })
    const { rerender } = render(<List groups={{ x: ["1"], y: ["2", "3"] }} />)
    rerender(<List groups={{ y: ["2", "3"], x: ["1"] }} />)
    expect(played).toEqual([
      { name: "y", from: { transform: "translateY(80px)" } },
      { name: "x", from: { transform: "translateY(-120px)" } },
    ])
  })
})

describe("useStrip", () => {
  it("unrolls as it comes, and is still there to roll back as it goes", async () => {
    function Strip() {
      const ref = useRef<HTMLParagraphElement>(null)
      useStrip(ref)
      return <p ref={ref} data-name="strip">2 selected</p>
    }
    function Bar() {
      const [isShown, setShown] = useState(false)
      return (
        <section>
          <button type="button" onClick={() => setShown(!isShown)}>Toggle</button>
          {isShown ? <Strip /> : null}
        </section>
      )
    }
    render(<Bar />)
    const toggle = screen.getByRole("button")

    await act(async () => toggle.click())
    expect(played.at(-1)?.from).toMatchObject({ opacity: 0, marginBottom: expect.stringMatching(/px$/) as string })

    await act(async () => toggle.click())
    expect(document.querySelector("[data-dt-leaving]")).toHaveTextContent("2 selected")
    await act(async () => finishLeaving())
    expect(screen.queryByText("2 selected")).toBeNull()
  })
})
