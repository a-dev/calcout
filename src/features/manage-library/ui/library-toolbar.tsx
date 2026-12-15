import { useState, type ReactElement, type RefObject } from "react";

import {
  ArrowDownIcon,
  ArrowUpIcon,
  MagnifyingGlassIcon,
  TrashIcon,
  XIcon,
} from "@phosphor-icons/react";

import { useEffectTask } from "@/shared/lib/effect";
import { Button, Dialog, Menu } from "@/shared/ui";

import { libraryStore, SORT_ORDERS, type SortOrder } from "@/entities/library";

import { cx, borders } from "#styles";
import styles from "./library-toolbar.module.css";

const ICON_SIZE = 12;

const SORT_LABELS: Record<SortOrder, { text: string; arrow: "up" | "down" | null }> = {
  "updated-desc": { text: "Updated", arrow: "down" },
  "updated-asc": { text: "Updated", arrow: "up" },
  "title-asc": { text: "A–Z", arrow: null },
  "title-desc": { text: "Z–A", arrow: null },
};

const SORT_DESCRIPTIONS: Record<SortOrder, string> = {
  "updated-desc": "Updated, newest first",
  "updated-asc": "Updated, oldest first",
  "title-asc": "Title, A to Z",
  "title-desc": "Title, Z to A",
};

function SortLabel({ order }: { order: SortOrder }): ReactElement {
  const { text, arrow } = SORT_LABELS[order];
  return (
    <>
      {text}
      {arrow === "down" ? (
        <ArrowDownIcon
          weight="bold"
          size={ICON_SIZE}
          aria-hidden="true"
          className={styles.sortArrow}
        />
      ) : null}
      {arrow === "up" ? (
        <ArrowUpIcon
          weight="bold"
          size={ICON_SIZE}
          aria-hidden="true"
          className={styles.sortArrow}
        />
      ) : null}
    </>
  );
}

type LibraryToolbarProps = {
  sortOrder: SortOrder;
  onSortOrderChange: (order: SortOrder) => void;
  query: string;
  onQueryChange: (query: string) => void;
  searchRef: RefObject<HTMLInputElement | null>;
  disabled?: boolean;
};

export function LibraryToolbar({
  sortOrder,
  onSortOrderChange,
  query,
  onQueryChange,
  searchRef,
  disabled = false,
}: LibraryToolbarProps): ReactElement {
  const [confirming, setConfirming] = useState(false);
  const clean = useEffectTask(libraryStore.clean, {
    onExit(result) {
      if (result._tag === "Success") {
        setConfirming(false);
        onQueryChange("");
      }
    },
  });
  const cancel = () => {
    if (clean.isRunning()) return;
    clean.reset();
    setConfirming(false);
  };
  const [focused, setFocused] = useState(false);
  const open = focused || query !== "";

  const close = () => {
    onQueryChange("");
    searchRef.current?.blur();
  };

  return (
    <div className={styles.toolbar}>
      {open ? null : (
        <Menu
          label={`Sort: ${SORT_DESCRIPTIONS[sortOrder]}`}
          align="start"
          trigger={
            <Button variant="ghost" size="s" className={styles.sortTrigger} disabled={disabled}>
              <SortLabel order={sortOrder} />
            </Button>
          }
        >
          {SORT_ORDERS.map((order) => (
            <Menu.CheckboxItem
              key={order}
              label={SORT_DESCRIPTIONS[order]}
              checked={order === sortOrder}
              onCheckedChange={() => onSortOrderChange(order)}
            >
              <span className={styles.sortItem} aria-hidden="true">
                <SortLabel order={order} />
              </span>
            </Menu.CheckboxItem>
          ))}
        </Menu>
      )}

      <div
        className={cx(styles.search, borders.roundedS)}
        data-open={open ? "" : undefined}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
        }}
      >
        <button
          type="button"
          className={styles.searchButton}
          aria-label="Search titles"
          aria-hidden={open || undefined}
          tabIndex={open ? -1 : 0}
          disabled={disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => searchRef.current?.focus()}
        >
          <MagnifyingGlassIcon weight="bold" size={16} aria-hidden="true" />
        </button>
        <input
          ref={searchRef}
          type="search"
          className={styles.searchInput}
          value={query}
          placeholder="Search titles"
          aria-label="Search titles"
          aria-hidden={!open || undefined}
          tabIndex={open ? 0 : -1}
          onFocus={() => setFocused(true)}
          onChange={(event) => onQueryChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              close();
            }
          }}
        />
        {query === "" ? null : (
          <button
            type="button"
            className={cx(styles.clearButton, borders.roundedS)}
            aria-label="Clear search"
            onFocus={() => setFocused(true)}
            onClick={close}
          >
            <XIcon size={ICON_SIZE} aria-hidden="true" />
          </button>
        )}
      </div>
      {!open && (
        <Button
          variant="ghost"
          size="icon-s"
          className={styles.clean}
          aria-label="Clean library"
          title="Clean library"
          aria-haspopup="dialog"
          disabled={disabled}
          onClick={() => setConfirming(true)}
        >
          <TrashIcon size={16} aria-hidden="true" />
        </Button>
      )}
      {confirming && (
        <Dialog
          open
          dismissible={false}
          showCloseButton={false}
          title="Clean library?"
          description="Remove all Sheets from this browser’s Library and start with one blank Sheet? This cannot be undone. Export a backup first if you want to keep your Sheets."
          onClose={cancel}
          footer={
            <>
              <Button variant="secondary" disabled={clean.running} onClick={cancel}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={clean.running}
                onClick={() => {
                  if (!clean.isRunning()) clean.run();
                }}
              >
                Remove all Sheets
              </Button>
            </>
          }
        >
          {clean.result && clean.result._tag !== "Success" && (
            <p className={styles.cleanError} role="alert">
              Couldn’t clean the Library. Check for changes in other tabs or storage errors and try
              again.
            </p>
          )}
        </Dialog>
      )}
    </div>
  );
}
