import { createColumnHelper } from "@tanstack/react-table"
import { act, fireEvent, render, screen } from "@testing-library/react"
import { useState } from "react"
import { describe, expect, it } from "vitest"
import { DataTable } from "./components/DataTable"
import type { CellEdit } from "./core/cellEditing"
import { useDataTable, type DataTableFeatures } from "./useDataTable"

/** What a cell shows between the user's edit and the host's own data catching up with it. */

interface Row {
  id: string
  name: string
}

const helper = createColumnHelper<DataTableFeatures, Row>()
const columns = [helper.accessor("name", { header: "Name", meta: { editable: "text" } })]

const cell = (): HTMLElement => {
  const found = document.querySelector<HTMLElement>('tbody td[data-column-id="name"]')
  if (found === null) throw new Error("no cell")
  return found
}

/** Right-click → Edit, and hand back the field. */
function openEditor(): HTMLInputElement {
  fireEvent.contextMenu(cell())
  fireEvent.click(screen.getByRole("menuitem", { name: /edit/i }))
  const field = cell().querySelector("input")
  if (field === null) throw new Error("no editor")
  return field
}

function edit(value: string) {
  const field = openEditor()
  fireEvent.change(field, { target: { value } })
  fireEvent.keyDown(field, { key: "Enter" })
}

describe("an edit the host has not answered yet", () => {
  it("keeps the second of two quick edits, not the value before both", async () => {
    const writes: (() => void)[] = []
    const data: Row[] = [{ id: "1", name: "A" }]
    function Table() {
      const instance = useDataTable<Row>({ id: "quick", mode: "server", rowCount: 1, data, columns, getRowId: (row) => row.id })
      return <DataTable instance={instance} onCellEdit={() => new Promise<void>((resolve) => writes.push(resolve))} />
    }
    render(<Table />)

    edit("B")
    await act(async () => writes[0]?.())
    expect(cell()).toHaveTextContent("B")

    edit("C")
    await act(async () => writes[1]?.())
    expect(cell()).toHaveTextContent("C")
  })

  it("steps aside for a refetch that brings back the value it started from", async () => {
    let refetch!: () => void
    function Table() {
      const [data, setData] = useState<Row[]>([{ id: "1", name: "Foo" }])
      refetch = () => setData([{ id: "1", name: "Foo" }])
      const instance = useDataTable<Row>({ id: "kept", mode: "server", rowCount: 1, data, columns, getRowId: (row) => row.id })
      return <DataTable instance={instance} onCellEdit={async () => {}} />
    }
    render(<Table />)

    edit("Foo!!")
    await act(async () => {})
    expect(cell()).toHaveTextContent("Foo!!")

    // The server trimmed the edit back to what it had: that is its answer.
    act(() => refetch())
    expect(cell().textContent).toBe("Foo")
  })
})

describe("an edit when the table becomes another one", () => {
  const stock: Record<string, Row[]> = { a: [{ id: "1", name: "Cement A" }], b: [{ id: "1", name: "Cement B" }] }

  function setup() {
    const commits: { warehouse: string; edit: CellEdit<Row> }[] = []
    let setWarehouse!: (warehouse: string) => void
    function Table() {
      const [warehouse, set] = useState("a")
      setWarehouse = set
      const instance = useDataTable<Row>({
        id: `stock-${warehouse}`,
        data: stock[warehouse] ?? [],
        columns,
        getRowId: (row) => row.id,
      })
      return <DataTable instance={instance} onCellEdit={(committed) => void commits.push({ warehouse, edit: committed })} />
    }
    render(<Table />)
    return { commits, showWarehouse: (warehouse: string) => act(() => setWarehouse(warehouse)) }
  }

  it("does not draw one warehouse's edit over the other's record", async () => {
    const { showWarehouse } = setup()
    edit("Lime")
    await act(async () => {})
    expect(cell()).toHaveTextContent("Lime")

    showWarehouse("b")
    expect(cell()).toHaveTextContent("Cement B")
  })

  it("closes the open editor without committing it to the other warehouse", () => {
    const { commits, showWarehouse } = setup()
    fireEvent.change(openEditor(), { target: { value: "typed for A" } })

    showWarehouse("b")

    expect(cell().querySelector("input")).toBeNull()
    expect(commits.filter(({ warehouse }) => warehouse === "b")).toEqual([])
  })
})
