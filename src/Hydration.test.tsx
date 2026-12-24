import { createColumnHelper } from "@tanstack/react-table"
import { act } from "@testing-library/react"
import { hydrateRoot } from "react-dom/client"
import { renderToString } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import { DataTable } from "./components/DataTable"
import { localStorageLayout } from "./core/persistence"
import type { TableLayout } from "./types"
import { useDataTable, type DataTableFeatures } from "./useDataTable"

/** A table rendered on the server, then hydrated in a browser that remembers a layout. */

interface Row {
  id: string
  name: string
  qty: number
}

const helper = createColumnHelper<DataTableFeatures, Row>()
const columns = [helper.accessor("name", { header: "Name" }), helper.accessor("qty", { header: "Qty" })]
const data: Row[] = [{ id: "1", name: "a", qty: 1 }]

function Table() {
  return <DataTable instance={useDataTable<Row>({ id: "ssr", data, columns, storage: localStorageLayout() })} />
}

/** Render as a server would, remember `layout`, hydrate, and hand the page to `inspect`. */
async function hydrateWith(layout: Partial<TableLayout>, inspect: (host: HTMLElement) => void) {
  localStorage.clear()
  const html = renderToString(<Table />)
  localStorage.setItem("data-table:layout:ssr", JSON.stringify({ v: 1, layout }))
  const host = document.createElement("div")
  document.body.append(host)
  host.innerHTML = html
  const problems: unknown[] = []
  const consoleError = vi.spyOn(console, "error").mockImplementation((...args) => void problems.push(args))
  let root: ReturnType<typeof hydrateRoot> | undefined
  await act(async () => {
    root = hydrateRoot(host, <Table />, { onRecoverableError: (error) => problems.push(error) })
  })
  consoleError.mockRestore()
  try {
    inspect(host)
    expect(problems).toEqual([])
  } finally {
    act(() => root?.unmount())
    host.remove()
  }
}

describe("hydrating a table with a stored layout", () => {
  afterEach(() => localStorage.clear())

  it("draws the stored width", async () => {
    await hydrateWith({ columnSizing: { name: 333 } }, (host) => {
      expect(host.querySelector<HTMLElement>('col[data-column-id="name"]')?.style.width).toBe("333px")
    })
  })

  it("hides the stored hidden column", async () => {
    await hydrateWith({ columnVisibility: { qty: false } }, (host) => {
      expect(host.querySelector('th[data-column-id="name"]')).not.toBeNull()
      expect(host.querySelector('th[data-column-id="qty"]')).toBeNull()
    })
  })
})
