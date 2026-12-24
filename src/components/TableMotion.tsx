import { Component, type RefObject } from "react"
import { play } from "../core/motion"

export interface TableMotionProps {
  tableRef: RefObject<HTMLTableElement | null>
  viewportRef: RefObject<HTMLElement | null>
  /** The rows as they are drawn. Another array is another set of rows, or another order of them. */
  rows: unknown
  /** The columns drawn, their order, their pins and their widths, as one string. */
  columns: string
  /** The table's id: another table is not this one rearranged. */
  scope: string
}

/** Where rows (from the top) and columns (from the left) stood; null for what did not change. */
interface Places {
  rows: Map<string, number> | null
  columns: Map<string, number> | null
}

const ROWS = ":scope > tbody > tr[data-dt-row]"
const HEADERS = ":scope > thead > tr > th[data-column-id]"
const CELLS = ":scope > * > tr > td[data-column-id]"

/** Beyond this many cells a table is moved at once: a script starting each one would itself be the delay. */
const MOST_CELLS = 1500

function placesBy(elements: Iterable<Element>, name: string, edge: "top" | "left"): Map<string, number> {
  return new Map(Array.from(elements, (element) => [element.getAttribute(name) ?? "", element.getBoundingClientRect()[edge]]))
}

/**
 * Rows and columns that go to their new place rather than blinking into it:
 * sorting, filtering, opening a branch or a detail, dragging a column, pinning,
 * hiding. What is new fades in; the eye keeps hold of what it was reading.
 *
 * It draws nothing and re-renders nothing: only the rendered window is
 * measured, once before a change and once after, and only when the rows or the
 * columns are not the ones they were — never while the table scrolls.
 *
 * A class for `getSnapshotBeforeUpdate`: the old places have to be read after
 * React has decided on the change and before it touches the page, which no hook
 * runs between.
 *
 * @example
 * <TableMotion tableRef={tableRef} viewportRef={viewportRef} rows={rows} columns={columnsKey} scope={instance.id} />
 */
export class TableMotion extends Component<TableMotionProps> {
  /** Nothing moves before the table has been seen once: fitting its columns is not a rearrangement. */
  private isSeen = false
  private frame = 0

  override componentDidMount(): void {
    this.frame = requestAnimationFrame(() => {
      this.isSeen = true
    })
  }

  override componentWillUnmount(): void {
    cancelAnimationFrame(this.frame)
  }

  override getSnapshotBeforeUpdate(previous: TableMotionProps): Places | null {
    const { rows, columns, scope, tableRef } = this.props
    const table = tableRef.current
    if (!this.isSeen || !table || previous.scope !== scope) return null
    const isRowsChanged = previous.rows !== rows
    const isColumnsChanged = previous.columns !== columns
    if (!isRowsChanged && !isColumnsChanged) return null
    return {
      rows: isRowsChanged ? placesBy(table.querySelectorAll(ROWS), "data-dt-row", "top") : null,
      columns: isColumnsChanged ? placesBy(table.querySelectorAll(HEADERS), "data-column-id", "left") : null,
    }
  }

  override componentDidUpdate(_props: TableMotionProps, _state: unknown, before: Places | null): void {
    const table = this.props.tableRef.current
    if (!before || !table) return
    if (before.rows) this.moveRows(table, before.rows)
    if (before.columns) this.moveColumns(table, before.columns)
  }

  private moveRows(table: HTMLTableElement, before: Map<string, number>): void {
    const view = this.props.viewportRef.current?.getBoundingClientRect()
    if (!view) return
    const rows = Array.from(table.querySelectorAll<HTMLElement>(ROWS))
    const after = placesBy(rows, "data-dt-row", "top")
    for (const row of rows) {
      const key = row.getAttribute("data-dt-row") ?? ""
      const [from, to] = [before.get(key), after.get(key) ?? 0]
      if (Math.min(from ?? to, to) > view.bottom || Math.max(from ?? to, to) < view.top - view.height) continue
      if (from === undefined) {
        play(row, { opacity: 0 }, "base")
        continue
      }
      // From no further than a screen away: a row from the far end arrives as quickly as its neighbour.
      const move = Math.max(-view.height, Math.min(view.height, from - to))
      if (Math.abs(move) >= 1) play(row, { transform: `translateY(${move}px)` }, "base")
    }
  }

  private moveColumns(table: HTMLTableElement, before: Map<string, number>): void {
    const headers = Array.from(table.querySelectorAll<HTMLElement>(HEADERS))
    const after = placesBy(headers, "data-column-id", "left")
    const frames = new Map<string, Keyframe>()
    for (const [id, left] of after) {
      const from = before.get(id)
      if (from === undefined) frames.set(id, { opacity: 0 })
      else if (Math.abs(from - left) >= 1) frames.set(id, { transform: `translateX(${from - left}px)` })
    }
    if (frames.size === 0) return
    const cells = Array.from(table.querySelectorAll<HTMLElement>(CELLS))
    for (const element of cells.length > MOST_CELLS ? headers : [...headers, ...cells]) {
      const frame = frames.get(element.getAttribute("data-column-id") ?? "")
      if (frame) play(element, frame, "base")
    }
  }

  override render(): null {
    return null
  }
}
