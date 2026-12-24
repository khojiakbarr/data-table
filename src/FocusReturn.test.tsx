import { createColumnHelper } from "@tanstack/react-table"
import { act, render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { DataTable } from "./components/DataTable"
import { useFocusFallback } from "./core/useFocusFallback"
import { useDataTable, type DataTableFeatures } from "./useDataTable"
import { useRef, useState } from "react"

/** Where the focus is once the control that had it is gone. On `<body>`, the next Tab starts the page over. */

interface Row {
  id: string
  name: string
  city: string
}

const helper = createColumnHelper<DataTableFeatures, Row>()
const columns = [helper.accessor("name", { header: "Name" }), helper.accessor("city", { header: "City" })]
const data: Row[] = [{ id: "1", name: "a", city: "x" }]

function Table() {
  return <DataTable instance={useDataTable<Row>({ id: "focus", data, columns, getRowId: (row) => row.id })} />
}

const trigger = (name: RegExp) =>
  within(screen.getByRole("columnheader", { name })).getByRole("button", { name: /column actions/i })

describe("closing a column's menu", () => {
  it.each(["{Escape}", "{Enter}"])("gives the focus back to its trigger after %s", async (key) => {
    const user = userEvent.setup()
    render(<Table />)
    await user.click(trigger(/city/i))
    const menu = screen.getByRole("menu")
    within(menu).getByRole("menuitem", { name: /pin.*(left|start)/i }).focus()

    await user.keyboard(key)

    expect(screen.queryByRole("menu")).toBeNull()
    // Pinned, the column's header is another element: found by column, not remembered.
    expect(trigger(/city/i)).toHaveFocus()
  })

  it("leaves the focus where a click outside put it", async () => {
    const user = userEvent.setup()
    render(
      <>
        <button type="button">Elsewhere</button>
        <Table />
      </>,
    )
    await user.click(trigger(/city/i))
    await user.click(screen.getByRole("button", { name: "Elsewhere" }))
    expect(screen.getByRole("button", { name: "Elsewhere" })).toHaveFocus()
  })
})

describe("useFocusFallback", () => {
  function Section() {
    const [isClearable, setClearable] = useState(true)
    const ref = useRef<HTMLElement>(null)
    const keepsFocus = useFocusFallback(() => ref.current)
    return (
      <section aria-label="Zone" ref={ref} tabIndex={-1} {...keepsFocus}>
        {isClearable ? (
          <button type="button" onClick={() => setClearable(false)}>
            Clear
          </button>
        ) : null}
      </section>
    )
  }

  it("focuses the fallback when the focused control removes itself", async () => {
    const user = userEvent.setup()
    render(<Section />)
    await user.click(screen.getByRole("button", { name: "Clear" }))
    expect(screen.getByRole("region", { name: "Zone" })).toHaveFocus()
  })

  it("does not take the focus from a control that had already lost it", async () => {
    render(<Section />)
    const clear = screen.getByRole("button", { name: "Clear" })
    act(() => clear.focus())
    act(() => clear.blur())
    act(() => clear.click())
    expect(document.body).toHaveFocus()
  })
})
