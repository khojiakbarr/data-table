import { sortFns, type Row, type RowData, type TableFeatures } from "@tanstack/react-table"

/** Nothing to compare: no value, or an empty one. */
const isBlank = (value: unknown): boolean => value === null || value === undefined || value === ""

/**
 * The table's default sort: by what the two values are, with blanks after
 * every value (first when descending).
 *
 * TanStack's own default picks one function for a whole column from its first
 * ten rows. A column that starts with ten blanks is given `basic`, which
 * compares `null` with a string by neither rule and leaves the column in no
 * order at all. Deciding per pair costs a type check and needs no guess.
 *
 * @param rowA - One row.
 * @param rowB - The other.
 * @param columnId - The column being sorted.
 * @returns Negative, zero or positive, as `Array.prototype.sort` reads it.
 */
export function sortFn_dt<TFeatures extends TableFeatures, TData extends RowData>(
  rowA: Row<TFeatures, TData>,
  rowB: Row<TFeatures, TData>,
  columnId: string,
): number {
  const a: unknown = rowA.getValue(columnId)
  const b: unknown = rowB.getValue(columnId)
  if (isBlank(a) || isBlank(b)) return Number(isBlank(a)) - Number(isBlank(b))
  if (a instanceof Date || b instanceof Date) return sortFns.datetime(rowA, rowB, columnId)
  if (typeof a === "string" || typeof b === "string") return sortFns.alphanumeric(rowA, rowB, columnId)
  return sortFns.basic(rowA, rowB, columnId)
}
