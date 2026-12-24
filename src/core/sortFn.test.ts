import { createColumnHelper } from "@tanstack/react-table"
import { act, renderHook } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { useDataTable, type DataTableFeatures } from "../useDataTable"

interface Row {
  id: string
  value: unknown
}

const helper = createColumnHelper<DataTableFeatures, Row>()
const columns = [helper.accessor("value", { header: "Value" })]

/** The column's values as the table orders them. */
function sorted(values: readonly unknown[], desc = false): unknown[] {
  const data = values.map((value, index) => ({ id: String(index), value }))
  const { result } = renderHook(() => useDataTable<Row>({ id: "sort", data, columns, getRowId: (row) => row.id }))
  act(() => result.current.table.setSorting([{ id: "value", desc }]))
  return result.current.table.getRowModel().rows.map((row) => row.original.value)
}

describe("the default sort", () => {
  it("orders a column whose first ten rows are blank", () => {
    const blanks = Array.from({ length: 11 }, () => null)
    expect(sorted([...blanks, "d", "a", null, "e", "c", "b"])).toEqual(["a", "b", "c", "d", "e", ...blanks, null])
  })

  it("keeps blanks together, last ascending and first descending", () => {
    expect(sorted([2, null, 1, undefined, 3])).toEqual([1, 2, 3, null, undefined])
    expect(sorted([2, null, 1, 3], true)).toEqual([null, 3, 2, 1])
  })

  it("reads digits inside text as numbers", () => {
    expect(sorted(["INV-10", "INV-9", "INV-1"])).toEqual(["INV-1", "INV-9", "INV-10"])
  })

  it("orders dates by time and numbers by size", () => {
    const early = new Date(2026, 0, 2)
    const late = new Date(2026, 0, 10)
    expect(sorted([late, early])).toEqual([early, late])
    expect(sorted([10, 9, -1])).toEqual([-1, 9, 10])
  })
})
