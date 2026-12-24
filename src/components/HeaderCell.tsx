import type { Column, Header, RowData } from "@tanstack/react-table"
import { flexRender } from "@tanstack/react-table"
import {
  useContext,
  type CSSProperties,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
  type TouchEvent,
} from "react"
import type { DataTableFeatures } from "../useDataTable"
import type { DataTableFeatureFlags, DataTableLabels } from "../types"
import { classNames } from "../core/classNames"
import { columnLabel } from "../core/columnLabel"
import { dropRegionOf, isMovableRegion } from "../core/dropRegion"
import { headerPinning, leafColumnsOf } from "../core/pinning"
import { PinsScrollContext } from "../core/pinsScroll"
import { isRowNumberColumn } from "../core/rowNumbers"
import { isSelectionColumn } from "../core/selection"
import type { SelectionApi } from "../core/useSelection"
import { dropSideAt, type DropSide } from "../core/reorder"
import type { DropSlot } from "../core/useDropSlot"
import { clampColumnWidth } from "../core/sizing"
import { selectAllLabel } from "../core/selectAllLabel"
import { isTimelineColumn, type TimelineState } from "../core/timeline"
import { SelectionCheckbox } from "./SelectionCheckbox"
import { TimelineHeader } from "./TimelineHeader"

/**
 * One header cell: the sort control, the drag target for reordering, and the
 * resize handle, on top of the sticky positioning a pinned column needs.
 *
 * These three interactions share an element and must not trigger each other.
 * The resize handle cancels the mousedown default so the browser never starts
 * a native drag of the header underneath it, `draggable` is switched off for
 * the duration of a resize, and a drag that does start from one of the
 * buttons is refused at `dragstart` — which fires on the draggable `<th>`,
 * never on the button itself.
 */

/** Keyboard resize: one arrow press, and one with Shift held. */
const KEY_STEP_PX = 10
const KEY_COARSE_STEP_PX = 50

/**
 * The narrowest column that still draws its ⋮ (the column-menu trigger).
 *
 * The trigger is 14px wide and sits 7px in from the column's end edge, beside
 * the resize handle, so the label ends 21px from that edge (see `.dt-kebab` in
 * styles.css). Below 50px that would leave the label too little room to be
 * read, so a narrower column draws no trigger and reserves no room for one;
 * its menu is still a right-click, or Shift+F10, away.
 * `HeaderTargetSize.test.ts` checks the bound against the sheet.
 */
export const MENU_TRIGGER_MIN_COLUMN_WIDTH = 50

export interface HeaderCellProps<TData extends RowData> {
  header: Header<DataTableFeatures, TData, unknown>
  flags: Required<DataTableFeatureFlags>
  labels: DataTableLabels
  /** Keep the header in view while the body scrolls. */
  sticky: boolean
  /**
   * Whether the rows are grouped by this column.
   *
   * A mark in the header rather than a control, like the filter and sort
   * indicators beside it: the column's values have left the body and the user
   * should be able to see which column they went to without opening a panel.
   */
  grouped?: boolean
  /**
   * Which column holds the group values, when the table is grouped.
   *
   * Needed for the drag, not for the paint: the group column leads its section
   * because the grouping put it there, so it is the one column a drag must
   * neither pick up nor drop onto. `dropRegionOf` is where that is decided,
   * once, for both surfaces.
   */
  groupColumnId?: string | undefined
  /** Open the per-column action menu at a viewport position. */
  onOpenMenu: (at: { x: number; y: number }) => void
  onReorder: (draggedId: string, targetId: string, side: DropSide) => void
  /**
   * The drag shared by every header cell.
   *
   * It cannot live in this component: the slot is drawn on the column that
   * stands at the DESTINATION, which is almost never the cell the pointer is
   * over, so no cell can decide on its own whether it is wearing the slot.
   */
  drop: DropSlot
  /** Fit a leaf column to its content. A group's handle fits each of its leaves. */
  onAutosize: (columnId: string) => void
  /**
   * The selection, for the one header that draws a checkbox.
   *
   * Optional so a shell that does not select rows — or one built before this
   * feature existed — goes on mounting this component unchanged. Without it
   * the selection column, if some other shell has one, draws an empty header
   * rather than a control that cannot work.
   */
  selection?: SelectionApi | undefined
  /**
   * The timeline pane, for the one header that draws its scale. Optional for
   * the selection's reason: a shell without a timeline mounts this unchanged.
   */
  timeline?: TimelineState<TData> | undefined
}

export function HeaderCell<TData extends RowData>({
  header,
  flags,
  labels,
  sticky,
  grouped = false,
  groupColumnId,
  onReorder,
  onOpenMenu,
  onAutosize,
  drop,
  selection,
  timeline,
}: HeaderCellProps<TData>) {
  const { column } = header
  // Pinned columns that scroll with the rest hide none of the timeline's start: its month names stick to the edge.
  const pinsScroll = useContext(PinsScrollContext)

  /*
   * The timeline's header is its scale and nothing else: no sort, no menu, no
   * resize handle, no drag — the column's width is the range's, and it comes
   * after every host column but one pinned to the end, which stays over its
   * right edge. It keeps the sticky `top` every header has, and no inner
   * padding, so its days line up with the rows' to the pixel.
   */
  if (isTimelineColumn(column.id)) {
    return (
      <th
        colSpan={header.colSpan}
        rowSpan={header.rowSpan > 1 ? header.rowSpan : undefined}
        className="dt-th dt-timeline-th"
        style={sticky ? { top: `calc(var(--dt-header-height) * ${header.depth - 1})` } : undefined}
        data-column-id={column.id}
      >
        {timeline === undefined ? null : (
          <TimelineHeader timeline={timeline} labels={labels} pinnedStartWidth={pinsScroll ? 0 : column.table.getStartTotalSize()} />
        )}
      </th>
    )
  }

  const isDragging = drop.draggedId === column.id
  const isDropSlot = drop.slotId === column.id

  /**
   * A group header spans several leaf columns. Sorting acts on a single
   * column, so it does not apply here. Resizing does: TanStack's handler
   * snapshots every leaf under the header and scales each by the same
   * percentage, which is how AG Grid treats a group's edge too. So does
   * reordering, which moves the group's whole run of leaves — see `moveRun`.
   *
   * The test is on the COLUMN, not on `header.subHeaders`: a leaf column that
   * sits above its natural depth is rendered by a spanning placeholder header,
   * and that header reports a sub-header while still standing for one ordinary
   * sortable column.
   */
  const isGroup = column.columns.length > 0

  /**
   * The row-number column's header: empty to the eye, named for a screen
   * reader, and offering nothing but its resize handle.
   *
   * No kebab, because every item a column menu holds is either impossible
   * here (sort, filter, pin, hide — all refused by the column itself) or a
   * second route to the width the handle beside it already sets. A menu whose
   * only content is a duplicate is not a menu, and the spec asks for a header
   * that is empty to look at.
   */
  const isRowNumber = isRowNumberColumn(column.id)

  /**
   * The selection column's header: the all-matching checkbox, and nothing
   * else.
   *
   * No kebab and no resize handle, for the row-number column's reasons plus
   * one: this column's width is fixed at a checkbox, so a handle would offer
   * to pad it. The checkbox itself IS the header's accessible name, so unlike
   * the row-number column there is no sr-only span — a screen reader reaching
   * the cell finds a named control rather than a label and a control saying
   * the same thing twice.
   */
  const isSelection = isSelectionColumn(column.id)
  /*
   * What the header checkbox says it will take: the rows the QUERY matches —
   * or, in `"page"` header scope, the rows of this page, which is a different
   * sentence rather than the same one with a smaller number in it.
   * Pre-formatted the way every other count this
   * table speaks is, and `undefined` — not "…" — while a server has not
   * answered, because the label's job in that window is to leave the number
   * out rather than to print a placeholder into a spoken sentence.
   */
  const selectAllName = selectAllLabel(selection, labels)

  const pinning = headerPinning(header)
  const pinned = pinning.side
  const canSort = flags.sorting && !isGroup && column.getCanSort()
  const canResize = flags.resizing && column.getCanResize()
  /*
   * A group is picked up exactly as a leaf is, and refused for exactly the
   * same reasons: `dropRegionOf` says which columns it could ever swap with,
   * and a column alone in its region — the group column, a group split across
   * a pinning boundary — is not offered at all. Saying it with the region
   * rather than with a list of exceptions is what keeps the affordance and the
   * drop from disagreeing.
   */
  const region = dropRegionOf(column, groupColumnId)
  const canDrag = flags.reordering && !pinned && isMovableRegion(region)
  const isResizing = column.getIsResizing()
  const sorted = column.getIsSorted()

  const ariaSort: "ascending" | "descending" | "none" =
    sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : "none"

  const handleDragStart = (event: DragEvent<HTMLTableCellElement>) => {
    // `dragstart` is dispatched at the draggable ancestor, so this is the only
    // place a drag that began on the kebab or the resize handle can be refused.
    if ((event.target as HTMLElement).closest(".dt-resizer, .dt-kebab")) {
      event.preventDefault()
      return
    }
    event.dataTransfer.effectAllowed = "move"
    event.dataTransfer.setData("text/plain", column.id)
    // `getData` is unreadable during `dragover` in every browser's protected
    // drag mode, so who is moving has to be remembered here or the slot could
    // never be resolved until the drop.
    drop.start(column.id)
  }

  /**
   * Whether a drop on this cell would really be carried out.
   *
   * A pinned column and the filler are not drop targets at all — that is
   * `canDrag`. But a header that IS one can still be out of the dragged
   * column's reach: the shell refuses a move across a group or a pinning
   * boundary, and a group and the leaves inside it are never in one region, so
   * the two have to share a region as well. Both questions belong here,
   * because a cell that refuses draws no slot, and a slot on a cell the drop
   * would ignore promises a move that never happens.
   */
  /** Which way the columns run, as `useDataTable`'s `direction` says. */
  const isRtl = column.table.options.columnResizeDirection === "rtl"

  const canDropHere = (): boolean => {
    if (!canDrag || drop.draggedId === null) return false
    const dragged = column.table.getColumn(drop.draggedId)
    return dragged !== undefined && dropRegionOf(dragged, groupColumnId) === region
  }

  const handleDragOver = (event: DragEvent<HTMLTableCellElement>) => {
    /*
     * Refusing here is what keeps the slot honest: with no `preventDefault`
     * the browser will not drop, and with no `over` the slot does not appear
     * somewhere the drop would ignore. The cell just left has already cleared
     * it, so the slot simply goes away over these.
     */
    if (!canDropHere()) return
    event.preventDefault()
    event.dataTransfer.dropEffect = "move"
    // State here drives the slot only; the drop reads the event again.
    drop.over(column.id, dropSideAt(event.clientX, event.currentTarget.getBoundingClientRect(), isRtl))
  }

  const handleDrop = (event: DragEvent<HTMLTableCellElement>) => {
    event.preventDefault()
    const draggedId = event.dataTransfer.getData("text/plain")
    const side = dropSideAt(event.clientX, event.currentTarget.getBoundingClientRect(), isRtl)
    drop.end()
    // The same (target, side) the slot was resolved from, so the column lands
    // in the slot the user was looking at — see `dropSlotId`.
    if (draggedId && draggedId !== column.id) onReorder(draggedId, column.id, side)
  }

  const handleDragLeave = (event: DragEvent<HTMLTableCellElement>) => {
    /*
     * `dragleave` bubbles from descendants, so crossing from the label to the
     * resize handle fires one without the pointer having left the cell at all.
     * Acting on those would blink the slot — and replay its opening animation
     * — several times per column. `relatedTarget` is the element being
     * entered; when it is inside this cell, nothing has been left.
     */
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
    drop.leave(column.id)
  }

  const startResize = (event: MouseEvent<HTMLButtonElement> | TouchEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    // The owning document, so a table in a popped-out window resizes there.
    header.getResizeHandler(event.currentTarget.ownerDocument)(event)
  }

  const handleResizerMouseDown = (event: MouseEvent<HTMLButtonElement>) => {
    // Only the primary button resizes. Its default action — focusing the
    // button, starting a text selection or a native drag of the header — is
    // unwanted in every case.
    if (event.button !== 0) return
    event.preventDefault()
    startResize(event)
  }

  /** Fit this column, or every leaf of this group, to its content. */
  const fit = () => leafColumnsOf(header).forEach((leaf) => onAutosize(leaf.id))

  const handleResizerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      fit()
      return
    }
    // "Outward" is the direction the handle sits on: right in LTR, left in RTL.
    const outward = isRtl ? "ArrowLeft" : "ArrowRight"
    const inward = isRtl ? "ArrowRight" : "ArrowLeft"
    const step = event.shiftKey ? KEY_COARSE_STEP_PX : KEY_STEP_PX
    const delta = event.key === outward ? step : event.key === inward ? -step : 0
    if (delta === 0) return
    event.preventDefault()
    // A group's step is shared by its columns in proportion, as dragging its edge shares it.
    const leaves = leafColumnsOf(header)
    const total = leaves.reduce((sum, leaf) => sum + leaf.getSize(), 0)
    const widths = Object.fromEntries(
      leaves.map((leaf) => [leaf.id, clampColumnWidth(leaf, leaf.getSize() + (delta * leaf.getSize()) / total)]),
    )
    column.table.setColumnSizing((previous) => ({ ...previous, ...widths }))
  }

  /*
   * Whether the column offers a menu at all — never over a group or on the
   * selection and row-number columns, and not where the host's column says
   * `meta.menu: false` (its own utility column) — and whether the header draws
   * its ⋮: a column narrower than the trigger can stand in draws none, its menu
   * still a right-click away. The class keys the label's reserved room on the
   * ⋮ alone, so no header gives 42px to a button that is not there (0.12.1).
   */
  /** The host's mark before the name (`meta.icon`); decoration, so the name alone is announced. */
  const icon = column.columnDef.meta?.icon
  const headerIcon = icon ? (
    <span className="dt-th-icon" aria-hidden="true">
      {icon}
    </span>
  ) : null

  const offersMenu = !isGroup && !isRowNumber && !isSelection && column.columnDef.meta?.menu !== false
  const hasMenu = offersMenu && column.getSize() >= MENU_TRIGGER_MIN_COLUMN_WIDTH

  const className = classNames(
    "dt-th",
    isGroup && "dt-th-group",
    hasMenu && "dt-th-has-menu",
    pinned && "dt-pinned",
    pinning.isInnerEdge && (pinned === "start" ? "dt-pinned-start-last" : "dt-pinned-end-first"),
    isResizing && "dt-resizing",
    canDrag && "dt-draggable",
    isDragging && "dt-dragging",
    isDropSlot && "dt-drop-slot",
  )

  /**
   * No width here: column widths come from the <colgroup>, which is the only
   * thing `table-layout: fixed` consults. Setting a width on a spanning header
   * would be ignored at best and fight the colgroup at worst.
   */
  const style: CSSProperties = {
    ...(sticky
      ? { top: `calc(var(--dt-header-height) * ${header.depth - 1})` }
      : {}),
    ...pinning.style,
  }

  const label = flexRender(column.columnDef.header, header.getContext())
  /*
   * The row-number column has no header text to fall back on and no id worth
   * reading out, so its name is the `rowNumber` label — which is also what
   * the sr-only span below puts in the header cell itself, so the column is
   * announced when a screen reader reaches it rather than only when it
   * reaches one of its controls.
   */
  const columnName = isRowNumber
    ? labels.rowNumber
    : isSelection
      ? selectAllName
      : columnLabel(column.id, column.columnDef.header, column.columnDef.meta?.label)

  return (
    <th
      colSpan={header.colSpan}
      rowSpan={header.rowSpan > 1 ? header.rowSpan : undefined}
      className={className}
      style={style}
      data-column-id={column.id}
      aria-sort={canSort ? ariaSort : undefined}
      draggable={canDrag && !isResizing}
      onDragStart={canDrag ? handleDragStart : undefined}
      /*
       * Every way a drag can end arrives here: a drop, Escape, and the pointer
       * released outside the window all fire `dragend` on the source. The slot
       * must not survive any of them.
       */
      onDragEnd={drop.end}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onContextMenu={
        !offersMenu
          ? undefined
          : (event) => {
              event.preventDefault()
              onOpenMenu({ x: event.clientX, y: event.clientY })
            }
      }
    >
      {/* The tooltip lives on the label area so the buttons keep their own. */}
      <div
        className={classNames("dt-th-inner", isSelection && "dt-selection-cell")}
        title={canDrag ? labels.dragHint : undefined}
      >
        {isRowNumber ? <span className="dt-sr-only">{columnName}</span> : null}
        {/*
          The all-matching checkbox. Drawn only where a selection was actually
          handed over: a selection column with no API behind it is a control
          that cannot work, and an empty header is the honest rendering of it.
        */}
        {isSelection && selection !== undefined ? (
          <SelectionCheckbox
            checked={selection.headerChecked}
            indeterminate={selection.headerIndeterminate}
            label={selectAllName}
            onChange={selection.toggleAll}
          />
        ) : null}
        {isSelection ? null : canSort ? (
          <button
            type="button"
            className="dt-sortable"
            onClick={column.getToggleSortingHandler()}
            aria-label={`${columnName}: ${sortActionLabel(column, labels)}`}
          >
            {headerIcon}
            <span className="dt-th-label">{label}</span>
            <SortIcon direction={sorted} />
            {column.getSortIndex() > -1 ? (
              <span className="dt-sort-index">{column.getSortIndex() + 1}</span>
            ) : null}
          </button>
        ) : (
          <>
            {headerIcon}
            <span className="dt-th-label">{label}</span>
          </>
        )}

        {/*
          The same vocabulary as the sort indicator: a mark in the header, not
          a second control. A filtered column that is hidden has no header to
          carry this, which is why the Filters tab lists hidden columns too.
        */}
        {column.getIsFiltered() ? (
          <span
            className="dt-filtered"
            role="img"
            aria-label={labels.filteredBadge}
            title={labels.filteredBadge}
          >
            <FilterIcon />
          </span>
        ) : null}

        {grouped ? (
          <span
            className="dt-grouped"
            role="img"
            aria-label={labels.groupedBadge}
            title={labels.groupedBadge}
          >
            <GroupIcon />
          </span>
        ) : null}
      </div>

      {!hasMenu ? null : (
        <button
          type="button"
          className="dt-kebab"
          title={labels.columnActions}
          aria-label={`${columnName}: ${labels.columnActions}`}
          aria-haspopup="menu"
          onClick={(event) => {
            event.stopPropagation()
            const rect = event.currentTarget.getBoundingClientRect()
            onOpenMenu({ x: rect.left, y: rect.bottom + 2 })
          }}
        >
          <svg width="3" height="13" viewBox="0 0 3 13" aria-hidden="true" fill="currentColor">
            <circle cx="1.5" cy="2" r="1.3" />
            <circle cx="1.5" cy="6.5" r="1.3" />
            <circle cx="1.5" cy="11" r="1.3" />
          </svg>
        </button>
      )}

      {canResize ? (
        <button
          type="button"
          className="dt-resizer"
          title={labels.resizeColumn}
          aria-label={`${columnName}: ${labels.resizeColumn}`}
          onMouseDown={handleResizerMouseDown}
          onTouchStart={startResize}
          onDoubleClick={fit}
          onKeyDown={handleResizerKeyDown}
        />
      ) : null}
    </th>
  )
}

/**
 * What clicking the sort button will do next, in words.
 *
 * Asks TanStack's own `column.getNextSortingOrder()` rather than predicting a
 * none → asc → desc → none cycle by hand: nothing in this library sets
 * `sortDescFirst`, so TanStack decides a column's first direction by sniffing
 * up to ten sampled values (`column_getAutoSortDir`), and in a grouped,
 * server-paged table that sniff can answer "descending" for one column and
 * "ascending" for another — or flip for the SAME column between two pages,
 * since a page beginning with a group row samples no value at all for the
 * grouped column. A hard-coded cycle would promise a direction the click does
 * not deliver. `getNextSortingOrder()` is asked with no `multi` argument,
 * which matches a plain click: `column.getToggleSortingHandler()` only
 * escalates to a multi-sort toggle when the configured `isMultiSortEvent`
 * recognises the triggering event (a modifier key held), and the label is for
 * the plain click every user sees first.
 *
 * This also keeps the label truthful for a column that overrides
 * `sortDescFirst` on its own definition, or turns off `enableSortingRemoval`
 * — both change what the next click actually does, and a label that predicted
 * the cycle instead of asking would silently go stale for such a column.
 */
function sortActionLabel<TData extends RowData>(
  column: Column<DataTableFeatures, TData, unknown>,
  labels: DataTableLabels,
): string {
  const next = column.getNextSortingOrder()
  if (next === "asc") return labels.sortAscending
  if (next === "desc") return labels.sortDescending
  return labels.clearSort
}

function SortIcon({ direction }: { direction: false | "asc" | "desc" }) {
  return (
    <svg
      className="dt-sort-icon"
      width="12"
      height="12"
      viewBox="0 0 12 12"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 5 L6 2 L9 5" data-off={direction === "desc" ? "" : undefined} />
      <path d="M3 7 L6 10 L9 7" data-off={direction === "asc" ? "" : undefined} />
    </svg>
  )
}

/** Three stacked bars, indented: rows gathered under a heading. */
function GroupIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    >
      <path d="M1.5 2.5 h9" />
      <path d="M4 6 h6.5" />
      <path d="M4 9.5 h6.5" />
    </svg>
  )
}

function FilterIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M1.5 2.5 h9 l-3.4 4 v3.2 l-2.2 1.3 v-4.5 z" />
    </svg>
  )
}
