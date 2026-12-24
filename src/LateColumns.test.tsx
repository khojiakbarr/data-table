import { createColumnHelper } from "@tanstack/react-table"
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react"
import { useState } from "react"
import { describe, expect, it, vi } from "vitest"
import { DataTable } from "./components/DataTable"
import type { LayoutStorage, TableLayout } from "./types"
import { useDataTable, type DataTableFeatures, type DataTableInstance } from "./useDataTable"

/** Columns built from data come and go while the table stays: one per warehouse, one per month. */

interface Row {
  id: string
  name: string
  qty: number
}

const helper = createColumnHelper<DataTableFeatures, Row>()
const nameColumn = helper.accessor("name", { header: "Name" })
const qtyColumn = helper.accessor("qty", { header: "Qty" })
const base = [nameColumn, qtyColumn]
const late = [...base, helper.display({ id: "w1", header: "W1" }), helper.display({ id: "w2", header: "W2" })]
type Columns = typeof base | typeof late | (typeof nameColumn)[]
const data: Row[] = [{ id: "1", name: "a", qty: 1 }]

const visibleIds = (instance: DataTableInstance<Row>) =>
  instance.table.getVisibleLeafColumns().map((column) => column.id)

describe("a column that arrives after the first render", () => {
  it.each<[string, Partial<TableLayout> | null]>([
    ["nothing stored", null],
    ["an order stored before it existed", { columnOrder: ["name", "qty"] }],
    ["only a width stored", { columnOrder: [], columnSizing: { name: 200 } }],
  ])("can be dragged: %s", (_name, stored) => {
    const storage: LayoutStorage = { load: () => stored, save: () => {}, clear: () => {} }
    const { result, rerender } = renderHook(
      ({ columns }: { columns: Columns }) =>
        useDataTable<Row>({ id: "late", data, columns: columns as typeof base, storage }),
      { initialProps: { columns: base as Columns } },
    )
    rerender({ columns: late })
    expect(visibleIds(result.current)).toEqual(["name", "qty", "w1", "w2"])

    act(() => result.current.reorderColumn("w2", "w1", "start"))

    expect(visibleIds(result.current)).toEqual(["name", "qty", "w2", "w1"])
  })

  it("can be dragged when the declared order names only some columns", () => {
    const { result } = renderHook(() =>
      useDataTable<Row>({ id: "partial", data, columns: base, initialLayout: { columnOrder: ["qty"] } }),
    )
    act(() => result.current.reorderColumn("name", "qty", "start"))
    expect(visibleIds(result.current)).toEqual(["name", "qty"])
  })
})

describe("a column that goes away", () => {
  it("takes its open menu with it, and leaves the table standing", () => {
    let setColumns!: (columns: Columns) => void
    function Table() {
      const [columns, set] = useState<Columns>(base)
      setColumns = set
      return <DataTable instance={useDataTable<Row>({ id: "gone", data, columns: columns as typeof base })} />
    }
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {})
    render(<Table />)
    fireEvent.contextMenu(screen.getByRole("columnheader", { name: /qty/i }))
    expect(screen.getByRole("menu")).toBeInTheDocument()

    act(() => setColumns([nameColumn]))
    consoleError.mockRestore()

    expect(screen.queryByRole("menu")).toBeNull()
    expect(screen.getByRole("columnheader", { name: /name/i })).toBeInTheDocument()
  })
})
