import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { afterEach, expect, test } from "vitest";

import { activeResult, evaluationExtension, refreshResults } from "./evaluation-extension";

let view: EditorView | null = null;

afterEach(() => {
  view?.destroy();
  view = null;
});

function editor(doc: string): EditorView {
  const mounted = new EditorView({
    state: EditorState.create({ doc, extensions: [evaluationExtension()] }),
    parent: document.body,
  });
  // The CodeMirror copy handler ignores an event when the DOM selection is outside the editor.
  mounted.focus();
  view = mounted;
  return mounted;
}

function copy(target: EditorView): string {
  const clipboardData = new DataTransfer();
  target.contentDOM.dispatchEvent(
    new ClipboardEvent("copy", { clipboardData, bubbles: true, cancelable: true }),
  );
  return clipboardData.getData("text/plain");
}

function caretAtEndOfLine(target: EditorView, line: number): void {
  target.dispatch({ selection: { anchor: target.state.doc.line(line).to } });
}

test("an empty selection copies the caret Line's Result, at full precision", () => {
  const target = editor("2 + 2\n1 / 3");
  caretAtEndOfLine(target, 1);
  expect(copy(target)).toBe("4");
  caretAtEndOfLine(target, 2);
  const fullPrecision = "0.3333333333333333333333333333333333333333333333333333333333333333";
  expect(activeResult(target)).toEqual({ display: "0.333333333333333", fullPrecision });
  expect(copy(target)).toBe(fullPrecision);

  refreshResults(target, { moneyMode: true });
  expect(activeResult(target)).toEqual({ display: "0.33", fullPrecision });
  expect(copy(target)).toBe(fullPrecision);
  expect(target.state.selection.main.head).toBe(target.state.doc.line(2).to);
  expect(target.hasFocus).toBe(true);
});

test("a Line with no Result keeps CodeMirror's whole-Line copy", () => {
  const target = editor("trip planning\n2 + 2");
  caretAtEndOfLine(target, 1);
  expect(copy(target)).toBe("trip planning");
});

test("a real selection copies the document, not the Result", () => {
  const target = editor("2 + 2");
  target.dispatch({ selection: { anchor: 0, head: 5 } });
  expect(copy(target)).toBe("2 + 2");
});

function marked(target: EditorView, className: string): string[] {
  return [...target.contentDOM.querySelectorAll(`.${className}`)].map(
    (span) => span.textContent ?? "",
  );
}

test("an unresolved name is marked, and marked over the reference beneath it", () => {
  const target = editor("x = 5\nx + missing");
  expect(marked(target, "cm-calcout-unresolved")).toEqual(["missing"]);
  expect(marked(target, "cm-calcout-variable-reference")).toEqual(["x", "missing"]);
});

test("binding a name clears its mark without either Line's text moving", () => {
  const target = editor("later + 1\n");
  expect(marked(target, "cm-calcout-unresolved")).toEqual(["later"]);
  target.dispatch({ changes: { from: target.state.doc.length, insert: "later = 2" } });
  expect(marked(target, "cm-calcout-unresolved")).toEqual(["later"]);
  target.dispatch({ changes: { from: 0, insert: "later = 2\n" } });
  expect(marked(target, "cm-calcout-unresolved")).toEqual([]);
});

test("a line reference is marked as its own kind rather than going dark", () => {
  const target = editor("Rent: 1200\n@1 + 100");
  expect(marked(target, "cm-calcout-line-reference")).toEqual(["@1"]);
  expect(marked(target, "cm-calcout-number")).toEqual(["1200", "100"]);
});
