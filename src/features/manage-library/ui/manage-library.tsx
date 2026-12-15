import { useEffect, useRef, useState, type ReactElement, type RefObject } from "react";

import { PlusIcon } from "@phosphor-icons/react";

import { readStorageValue, writeStorageValue } from "@/shared/storage";
import { Button } from "@/shared/ui/button";
import { DeleteConfirmation } from "@/shared/ui/delete-confirmation";
import { Logo } from "@/shared/ui/logo";

import {
  DEFAULT_SORT_ORDER,
  filterSheets,
  isSortOrder,
  libraryStore,
  orderSheets,
  type SortOrder,
} from "@/entities/library";
import { derivedTitle, type Sheet } from "@/entities/sheet";

import { LibraryToolbar } from "./library-toolbar";
import { SheetRow } from "./sheet-row";

import { cx, utils } from "#styles";
import styles from "./manage-library.module.css";

type ManageLibraryProps = {
  sheets: readonly Sheet[];
  selected: Sheet | null;
  filterRef: RefObject<HTMLInputElement | null>;
  onOpenSheet: () => void;
  loading?: boolean;
};

const PLACEHOLDER_ROWS = [0, 1, 2, 3];

const SORT_ORDER_KEY = "calcout.library-sort";

function storedSortOrder(): SortOrder {
  const stored = readStorageValue(SORT_ORDER_KEY);
  return isSortOrder(stored) ? stored : DEFAULT_SORT_ORDER;
}

export function ManageLibrary({
  sheets,
  selected,
  filterRef,
  onOpenSheet,
  loading = false,
}: ManageLibraryProps): ReactElement {
  const [query, setQuery] = useState("");
  const [deleteSheetId, setDeleteSheetId] = useState<Sheet["id"] | null>(null);
  const [sortOrder, setSortOrder] = useState(storedSortOrder);
  const [listFocused, setListFocused] = useState(false);
  const lastOrder = useRef<{ sortOrder: SortOrder; ids: readonly Sheet["id"][] }>({
    sortOrder,
    ids: [],
  });
  const listRef = useRef<HTMLUListElement>(null);

  const pendingDelete = sheets.find((sheet) => sheet.id === deleteSheetId) ?? null;

  const changeSortOrder = (order: SortOrder) => {
    setSortOrder(order);
    writeStorageValue(SORT_ORDER_KEY, order);
  };

  let ordered = orderSheets(filterSheets(sheets, query), sortOrder);
  if (listFocused && lastOrder.current.sortOrder === sortOrder) {
    const place = new Map(lastOrder.current.ids.map((id, index) => [id, index]));
    ordered = ordered.toSorted(
      (left, right) => (place.get(left.id) ?? -1) - (place.get(right.id) ?? -1),
    );
  }
  useEffect(() => {
    lastOrder.current = { sortOrder, ids: ordered.map((sheet) => sheet.id) };
  });

  const selectedId = selected?.id;
  useEffect(() => {
    if (selectedId === undefined) return;
    listRef.current
      ?.querySelector(`[data-sheet-id="${CSS.escape(selectedId)}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [selectedId, sortOrder]);

  return (
    <aside className={styles.root} aria-label="Library">
      <div className={styles.actions}>
        <Logo variant="wordmark" className={styles.wordmark} />
        <Logo variant="mark" className={styles.mark} />
        {selected === null ? null : (
          <Button variant="ghost" size="s" className={styles.backToSheet} onClick={onOpenSheet}>
            Back to Sheet
          </Button>
        )}
      </div>

      <Button
        onClick={libraryStore.createNew}
        disabled={loading}
        variant="outline"
        size="m"
        className={styles.newSheet}
      >
        <PlusIcon size={16} aria-hidden="true" />
        New Sheet
      </Button>

      <LibraryToolbar
        sortOrder={sortOrder}
        onSortOrderChange={changeSortOrder}
        query={query}
        onQueryChange={setQuery}
        searchRef={filterRef}
        disabled={loading}
      />

      {loading ? (
        <ul className={styles.list} aria-hidden="true">
          {PLACEHOLDER_ROWS.map((row) => (
            <li key={row} className={styles.placeholderRow}>
              <span className={cx(utils.placeholder, styles.placeholderTitle)} />
            </li>
          ))}
        </ul>
      ) : ordered.length === 0 ? (
        <p className={styles.empty}>
          {sheets.length === 0 ? "No Sheets yet." : `No Sheets match “${query}”.`}
        </p>
      ) : (
        <ul
          ref={listRef}
          className={styles.list}
          onFocus={() => setListFocused(true)}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setListFocused(false);
          }}
        >
          {ordered.map((sheet) => (
            <li
              key={sheet.id}
              className={styles.item}
              data-sheet-id={sheet.id}
              aria-current={sheet.id === selected?.id ? "page" : undefined}
            >
              <SheetRow
                sheet={sheet}
                active={sheet.id === selected?.id}
                onRequestDelete={() => setDeleteSheetId(sheet.id)}
              />
            </li>
          ))}
        </ul>
      )}

      {pendingDelete === null ? null : (
        <DeleteConfirmation
          title={derivedTitle(pendingDelete)}
          onCancel={() => setDeleteSheetId(null)}
          onConfirm={() => {
            setDeleteSheetId(null);
            libraryStore.delete(pendingDelete.id);
          }}
        />
      )}
    </aside>
  );
}
