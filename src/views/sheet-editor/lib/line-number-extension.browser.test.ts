import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { afterEach, expect, test } from "vitest";

import { lineNumberExtension, setLineNumbers } from "./line-number-extension";

let view: EditorView | null = null;

afterEach(() => {
  view?.destroy();
  view = null;
});

function editor(doc: string, enabled: boolean): EditorView {
  const mounted = new EditorView({
    state: EditorState.create({ doc, extensions: [lineNumberExtension(enabled)] }),
    parent: document.body,
  });
  view = mounted;
  return mounted;
}

function buttons(target: EditorView): HTMLButtonElement[] {
  return [...target.dom.querySelectorAll<HTMLButtonElement>("button.cm-calcout-line-number")];
}

function labels(target: EditorView): string[] {
  return buttons(target).map((button) => button.textContent ?? "");
}

test("disabled line numbers render no buttons", () => {
  expect(labels(editor("1\n2\n3", false))).toEqual([]);
});

test("enabled line numbers render one button per Line and can be turned off", () => {
  const target = editor("1\n2\n3", true);
  expect(labels(target)).toEqual(["1", "2", "3"]);
  setLineNumbers(target, false);
  expect(labels(target)).toEqual([]);
});

test("clicking a line number inserts its reference at the selection", () => {
  const target = editor("1\n2\n3", true);
  target.dispatch({ selection: { anchor: target.state.doc.length } });
  buttons(target)[1]?.click();
  expect(target.state.doc.toString().endsWith("@2")).toBe(true);
});
