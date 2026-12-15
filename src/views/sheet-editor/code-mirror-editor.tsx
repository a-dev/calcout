import { useEffect, useRef } from "react";

import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { Annotation, EditorState, Prec } from "@codemirror/state";
import { keymap, EditorView, highlightActiveLine } from "@codemirror/view";

import { useLatestRef } from "@/shared/lib/react";

import { linesSource, sheetFontSize, type Line, type SheetDisplay } from "@/entities/sheet";

import {
  activeResult,
  evaluationExtension,
  refreshResults,
  type ActiveResult,
} from "./lib/evaluation-extension";
import { preserveLineIdentities } from "./lib/line-identity";
import { lineNumberExtension, setLineNumbers } from "./lib/line-number-extension";

import { cssVars } from "#styles";
import styles from "./code-mirror-editor.module.css";

type CodeMirrorEditorProps = {
  lines: readonly Line[];
  displaySettings: SheetDisplay;
  onLinesChange?: (lines: Line[]) => void;
  onFocusLibraryFilter?: () => void;
  onLeaveEditor?: () => void;
  onActiveResultChange?: (result: ActiveResult) => void;
  onExportSheet?: () => void;
};

const RESULT_ANNOUNCE_DELAY_MS = 150;

const externalChange = Annotation.define<true>();

export function CodeMirrorEditor({
  lines,
  displaySettings,
  onLinesChange,
  onFocusLibraryFilter,
  onLeaveEditor,
  onActiveResultChange,
  onExportSheet,
}: CodeMirrorEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onFocusLibraryFilterRef = useLatestRef(onFocusLibraryFilter);
  const onLeaveEditorRef = useLatestRef(onLeaveEditor);
  const linesRef = useLatestRef(lines);
  const onLinesChangeRef = useLatestRef(onLinesChange);
  const displaySettingsRef = useLatestRef(displaySettings);
  const onActiveResultChangeRef = useLatestRef(onActiveResultChange);
  const onExportSheetRef = useLatestRef(onExportSheet);
  const resultTimer = useRef<number | null>(null);
  const emittedLines = useRef<readonly Line[] | null>(null);
  const announced = useRef<ActiveResult>({ display: null, fullPrecision: null });

  function announceActiveResult(view: EditorView): void {
    const result = activeResult(view);
    if (
      result.display === announced.current.display &&
      result.fullPrecision === announced.current.fullPrecision
    )
      return;
    announced.current = result;
    onActiveResultChangeRef.current?.(result);
  }

  useEffect(() => {
    const parent = host.current;
    if (parent === null) return undefined;
    const view = new EditorView({
      state: EditorState.create({
        doc: linesSource(linesRef.current),
        extensions: [
          Prec.highest(
            keymap.of([
              {
                key: "Mod-k",
                preventDefault: true,
                run: () => {
                  onFocusLibraryFilterRef.current?.();
                  return true;
                },
              },
              {
                key: "Escape",
                preventDefault: true,
                run: (currentView) => {
                  onLeaveEditorRef.current?.();
                  currentView.contentDOM.blur();
                  return true;
                },
              },
              {
                key: "Mod-s",
                preventDefault: true,
                run: () => {
                  onExportSheetRef.current?.();
                  return true;
                },
              },
            ]),
          ),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          history(),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ "aria-label": "Sheet", tabindex: "0" }),
          highlightActiveLine(),
          evaluationExtension(displaySettingsRef.current),
          lineNumberExtension(displaySettingsRef.current.lineNumbers === true),
          EditorView.updateListener.of((update) => {
            const isExternal = update.transactions.some(
              (transaction) => transaction.annotation(externalChange) === true,
            );
            if (update.docChanged && !isExternal) {
              const next = preserveLineIdentities(
                linesRef.current,
                update.startState.doc,
                update.state.doc,
                update.changes,
              );
              emittedLines.current = next;
              onLinesChangeRef.current?.(next);
            }
            if (update.docChanged || update.selectionSet) {
              if (resultTimer.current !== null) window.clearTimeout(resultTimer.current);
              resultTimer.current = window.setTimeout(
                () => announceActiveResult(update.view),
                RESULT_ANNOUNCE_DELAY_MS,
              );
            }
          }),
        ],
      }),
      parent,
    });
    viewRef.current = view;
    emittedLines.current = linesRef.current;
    announceActiveResult(view);
    view.focus();
    return () => {
      viewRef.current = null;
      if (resultTimer.current !== null) window.clearTimeout(resultTimer.current);
      view.destroy();
    };
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (view === null || lines === emittedLines.current) return;
    const source = linesSource(lines);
    emittedLines.current = lines;
    if (view.state.doc.toString() === source) return;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: source },
      annotations: externalChange.of(true),
    });
  }, [lines]);

  useEffect(() => {
    const view = viewRef.current;
    if (view === null) return;
    refreshResults(view, displaySettings);
    announceActiveResult(view);
  }, [displaySettings]);

  const showLineNumbers = displaySettings.lineNumbers === true;
  useEffect(() => {
    const view = viewRef.current;
    if (view !== null) setLineNumbers(view, showLineNumbers);
  }, [showLineNumbers]);

  const fontSize = sheetFontSize(displaySettings);
  useEffect(() => {
    viewRef.current?.requestMeasure();
  }, [fontSize]);

  return (
    <div className={styles.root} style={cssVars({ "--fs-sheet": `${fontSize}px` })} ref={host} />
  );
}
