import { createColumnHelper } from "@tanstack/react-table"
import { act, render, screen } from "@testing-library/react"
import { startTransition, StrictMode, Suspense, useState, type ReactNode } from "react"
import { describe, expect, it } from "vitest"
import { useDataTable, type DataTableFeatures, type DataTableInstance } from "./useDataTable"

/**
 * React may render a table, throw that render away and start over — a
 * transition whose tree suspends does exactly that. A reset that was noted in
 * a ref during the lost render was then never made in the kept one.
 */

interface Row {
  id: string
  name: string
}

const helper = createColumnHelper<DataTableFeatures, Row>()
const columns = [helper.accessor("name", { header: "Name" })]
const data: Row[] = Array.from({ length: 100 }, (_, index) => ({ id: String(index), name: `n${index % 2}` }))

/** Something a tree can wait for, until the test opens it. */
interface Gate {
  isOpen: boolean
  opened: Promise<void>
  open: () => void
}

function createGate(): Gate {
  let resolve = () => {}
  const opened = new Promise<void>((settle) => {
    resolve = settle
  })
  const gate: Gate = {
    isOpen: false,
    opened,
    open: () => {
      gate.isOpen = true
      resolve()
    },
  }
  return gate
}

/** Suspends while `isWaiting`, so the transition around it is rendered more than once. A thrown promise: React 18 has no `use`. */
function Suspends({ isWaiting, gate }: { isWaiting: boolean; gate: Gate }) {
  if (isWaiting && !gate.isOpen) throw gate.opened
  return null
}

const PlainWrapper = ({ children }: { children?: ReactNode }) => <>{children}</>

describe("a render React throws away", () => {
  it.each([
    ["plain", PlainWrapper],
    ["StrictMode", StrictMode],
  ])("still starts another id on its first page, with nothing selected or open (%s)", async (_name, Wrapper) => {
    const gate = createGate()
    let instance!: DataTableInstance<Row>
    let setId!: (id: string) => void
    function Screen() {
      const [id, set] = useState("a")
      setId = set
      instance = useDataTable<Row>({
        id: `stock-${id}`,
        data,
        columns,
        getRowId: (row) => row.id,
        pagination: { pageSize: 10 },
        features: { selection: true },
      })
      const shown = {
        id,
        page: instance.pagination.pageIndex,
        model: instance.selection.model,
        expanded: instance.expanded,
      }
      return (
        <>
          <output>{JSON.stringify(shown)}</output>
          <Suspends isWaiting={id !== "a"} gate={gate} />
        </>
      )
    }
    render(
      <Wrapper>
        <Suspense fallback="waiting">
          <Screen />
        </Suspense>
      </Wrapper>,
    )
    act(() => instance.pagination.setPageIndex(4))
    act(() => {
      instance.selection.toggleAll(true)
      instance.table.getRow("40").toggleExpanded()
    })

    await act(async () => startTransition(() => setId("b")))
    await act(async () => {
      gate.open()
      await gate.opened
    })

    expect(JSON.parse(screen.getByRole("status").textContent)).toEqual({
      id: "b",
      page: 0,
      model: { mode: "ids", ids: [] },
      expanded: {},
    })
  })

  it("still clears an all-matching selection when a filter changes what matches", async () => {
    const gate = createGate()
    let instance!: DataTableInstance<Row>
    function Screen() {
      instance = useDataTable<Row>({
        id: "filtered",
        data,
        columns,
        getRowId: (row) => row.id,
        features: { selection: true },
      })
      return (
        <>
          <output>{String(instance.selection.count)}</output>
          <Suspends isWaiting={instance.query.filters.length > 0} gate={gate} />
        </>
      )
    }
    render(
      <Suspense fallback="waiting">
        <Screen />
      </Suspense>,
    )
    act(() => {
      instance.selection.toggleAll(true)
      instance.selection.toggleRow("3", false)
    })

    await act(async () =>
      startTransition(() =>
        instance.filtering.setCondition({ kind: "text", field: "name", op: "equals", value: "n1" }),
      ),
    )
    await act(async () => {
      gate.open()
      await gate.opened
    })

    expect(screen.getByRole("status")).toHaveTextContent("0")
  })
})
