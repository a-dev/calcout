import { useEffect, useRef, useState, type ReactElement } from "react";

import { flushSync } from "react-dom";

import { EffectRuntimeProvider } from "@/shared/lib/effect";
import { Button, closeToast, showToast, ToastRegion } from "@/shared/ui";

import { libraryStore, useLibrary } from "@/entities/library";
import type { Sheet } from "@/entities/sheet";

import { AboutApp } from "@/features/about-app";
import { ManageLibrary } from "@/features/manage-library";

import { appRuntime } from "./app-runtime";
import { downloadExportFile } from "./export-file";
import { ImportSharedSheet } from "./import-shared-sheet";
import { SheetControls } from "./sheet-controls";
import { SheetSkeleton } from "./sheet-skeleton";
import { AppUpdatePrompt } from "./use-app-update";

import { utils } from "#styles";
import styles from "./sheet-editor-route.module.css";

type Layout = "library" | "sheet";

export function SheetEditorRoute(): ReactElement {
  const library = useLibrary();
  const [layout, setLayout] = useState<Layout>("sheet");
  const [aboutOpen, setAboutOpen] = useState(false);
  const filterRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    libraryStore.start();
  }, []);

  useEffect(() => setLayout("sheet"), [library.opens]);

  useEffect(() => {
    const outcomes = libraryStore.takeOutcomes();
    for (const outcome of outcomes) {
      switch (outcome.kind) {
        case "boot-failed":
          showToast("Calcout cannot persist in this browser. Your work remains in this tab.", {
            placement: "inline",
            timeout: 0,
            priority: "high",
          });
          break;
        case "malformed-records":
          if (outcome.present) {
            showToast("Calcout could not open some Sheets. They are still in browser storage.", {
              id: "malformed-stored-sheets",
              timeout: 0,
              priority: "high",
            });
          } else closeToast("malformed-stored-sheets");
          break;
        case "refresh-failed":
          showToast(
            "Calcout could not refresh the Library from storage. This tab keeps its current Sheets.",
            { placement: "inline", timeout: 0, priority: "high" },
          );
          break;
        case "storage-nearly-full":
          showToast("Browser storage is nearly full. New changes may not persist.", {
            placement: "inline",
            timeout: 0,
            priority: "high",
            action: {
              label: "Export Library",
              run: () => {
                const sheets = libraryStore.snapshot().sheets;
                if (sheets.length > 0) downloadExportFile(sheets, "library");
              },
            },
          });
          break;
        case "save-failed":
          showToast("Calcout could not save this Sheet. It remains in memory in this tab.", {
            id: `sheet-save-${outcome.sheet.id}`,
            placement: "inline",
            timeout: 0,
            priority: "high",
            action: { label: "Retry", run: () => libraryStore.retrySave(outcome.sheet.id) },
            secondaryAction: {
              label: "Export Sheet",
              run: () => {
                const latest =
                  libraryStore.snapshot().sheets.find((sheet) => sheet.id === outcome.sheet.id) ??
                  outcome.sheet;
                downloadExportFile([latest]);
              },
            },
          });
          break;
        case "save-succeeded":
          closeToast(`sheet-save-${outcome.sheetId}`);
          break;
        case "conflict-copy-saved":
          showToast("Another tab changed this Sheet. Your work was saved as a conflict copy.", {
            placement: "inline",
            timeout: 0,
            priority: "high",
          });
          break;
        case "delete-failed":
          showToast(
            "Calcout could not delete this Sheet from storage. It may return after a reload.",
            {
              placement: "inline",
              timeout: 0,
              priority: "high",
            },
          );
          break;
      }
    }
  }, [library.outcomes]);

  const exportSheet = (sheet: Sheet) => {
    downloadExportFile([sheet]);
    showToast("Exported Sheet.");
  };

  const exportLibrary = () => downloadExportFile(library.sheets, "library");

  const focusLibraryFilter = () => {
    flushSync(() => setLayout("library"));
    filterRef.current?.focus();
  };

  const selected = library.selected;
  const loading = !library.ready;

  return (
    <EffectRuntimeProvider runtime={appRuntime}>
      <AppUpdatePrompt hasUnreadableSchema={library.hasUnreadableSchema} />
      <ImportSharedSheet libraryReady={library.ready} />
      <div className={styles.shell}>
        <ToastRegion placement="inline" />
        <section
          className={styles.root}
          data-layout={loading || selected !== null ? layout : "library"}
          aria-busy={loading || undefined}
        >
          {loading ? (
            <p className={utils.visuallyHidden} role="status">
              Loading Library…
            </p>
          ) : null}
          <div className={styles.libraryPane} data-pane="library">
            <ManageLibrary
              sheets={library.sheets}
              selected={selected}
              filterRef={filterRef}
              onOpenSheet={() => setLayout("sheet")}
              loading={loading}
            />
            <footer className={styles.libraryFooter}>
              <Button
                variant="ghost"
                size="s"
                className={styles.demoButton}
                disabled={loading}
                onClick={() => {
                  libraryStore.loadDemo();
                  setLayout("sheet");
                }}
              >
                Load demo sheet
              </Button>
              <AboutApp
                open={aboutOpen}
                onOpenChange={setAboutOpen}
                onExportLibrary={library.sheets.length > 0 ? exportLibrary : undefined}
                storageStatus={library.storageStatus}
                storageNearlyFull={library.storageNearlyFull}
                onRequestPersistence={libraryStore.requestPersistence}
              />
            </footer>
          </div>
          <div className={styles.sheetPane} data-pane="sheet">
            {loading ? (
              <SheetSkeleton />
            ) : selected === null ? null : (
              <SheetControls
                key={selected.id}
                sheet={selected}
                onLeave={() => setLayout("library")}
                onFocusLibraryFilter={focusLibraryFilter}
                onExportSheet={() => exportSheet(selected)}
              />
            )}
            {!loading && selected !== null ? (
              <Button
                className={styles.sheetAbout}
                variant="secondary"
                size="icon-s"
                aria-label="About"
                onClick={() => setAboutOpen(true)}
              >
                ?
              </Button>
            ) : null}
          </div>
        </section>
      </div>
      <ToastRegion placement="fixed" />
    </EffectRuntimeProvider>
  );
}
