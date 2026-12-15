import { derivedTitle, type Sheet } from "../sheet";

export const SORT_ORDERS = ["updated-desc", "updated-asc", "title-asc", "title-desc"] as const;

export type SortOrder = (typeof SORT_ORDERS)[number];

export const DEFAULT_SORT_ORDER: SortOrder = "updated-desc";

export function isSortOrder(value: unknown): value is SortOrder {
  return SORT_ORDERS.includes(value as SortOrder);
}

const titleCollator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

const newestFirst = (left: Sheet, right: Sheet) => right.updatedAt.localeCompare(left.updatedAt);

const comparators: Record<SortOrder, (left: Sheet, right: Sheet) => number> = {
  "updated-desc": newestFirst,
  "updated-asc": (left, right) => -newestFirst(left, right),
  "title-asc": (left, right) =>
    titleCollator.compare(derivedTitle(left), derivedTitle(right)) || newestFirst(left, right),
  "title-desc": (left, right) =>
    titleCollator.compare(derivedTitle(right), derivedTitle(left)) || newestFirst(left, right),
};

export function orderSheets(sheets: readonly Sheet[], order: SortOrder): Sheet[] {
  return [...sheets].sort(comparators[order]);
}
