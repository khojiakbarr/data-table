import { createColumnHelper } from "@tanstack/react-table"
import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { TableLayout } from "./types"
import { useDataTable, type DataTableFeatures } from "./useDataTable"

/** Every announced query is a request a host sends: one per question the user asked, and none in between. */

interface Row {
  id: string
  name: string
  qty: number
}

const helper = createColumnHelper<DataTableFeatures, Row>()
const columns = [helper.accessor("name", { header: "Name" }), helper.accessor("qty", { header: "Qty" })]
const data: Row[] = Array.from({ length: 10 }, (_, index) => ({ id: String(index), name: `row ${index}`, qty: index }))

/** A server-mode table and the queries it announced, as `[id, search, page, number of sorts]`. */
function setup(stored: Record<string, Partial<TableLayout>> = {}) {
  const asked: [id: string, search: string | null, page: number, sorts: number][] = []
  const storage = { load: (id: string) => stored[id] ?? null, save: () => {}, clear: () => {} }
  const view = renderHook(
    ({ id }) =>
      useDataTable<Row>({
        id,
        mode: "server",
        data,
        columns,
        storage,
        rowCount: 100,
        getRowId: (row) => row.id,
        pagination: { pageSize: 10 },
        onQueryChange: (query) =>
          asked.push([id, query.search?.text ?? null, query.pagination.pageIndex, query.sorting.length]),
      }),
    { initialProps: { id: "a" } },
  )
  return { ...view, asked }
}

const settle = () => act(() => vi.advanceTimersByTime(400))

describe("queries announced to a server", () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it("asks once for a search typed on a later page", () => {
    const { result, asked } = setup()
    act(() => result.current.pagination.setPageIndex(5))
    asked.length = 0

    act(() => result.current.filtering.setSearch("cement"))
    settle()

    expect(asked).toEqual([["a", "cement", 0, 0]])
  })

  it("asks once when a reset clears the search and the sort together", () => {
    const { result, asked } = setup()
    act(() => result.current.filtering.setSearch("cement"))
    act(() => result.current.table.setSorting([{ id: "qty", desc: true }]))
    settle()
    asked.length = 0

    act(() => result.current.resetLayout())
    settle()

    expect(asked).toEqual([["a", null, 0, 0]])
  })

  it("asks for another table with its own layout, never with the last one's search", () => {
    const { result, rerender, asked } = setup({ b: { sorting: [{ id: "qty", desc: true }] } })
    act(() => result.current.filtering.setSearch("cement"))
    settle()
    asked.length = 0

    rerender({ id: "b" })
    expect(result.current.filtering.search).toBe("")
    settle()

    expect(asked).toEqual([["b", null, 0, 1]])
  })

  it("asks for another table even when the question is worded the same", () => {
    const { rerender, asked } = setup()
    rerender({ id: "b" })
    expect(asked).toEqual([["a", null, 0, 0], ["b", null, 0, 0]])
  })
})
