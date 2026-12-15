import { Compartment, Facet, StateField, type Range, type Transaction } from "@codemirror/state";
import { Decoration, EditorView, WidgetType, type DecorationSet } from "@codemirror/view";

import {
  evaluateSheetIncrementally,
  semanticTokenClass,
  semanticTokens,
  type DisplaySettings,
  type EvaluationCache,
  type SemanticToken,
} from "@/shared/engine";

import { confirmResultCopied, copyResultToClipboard } from "./copy-result";

type Doc = EditorView["state"]["doc"];

const moneyMode = Facet.define<boolean, boolean>({ combine: (values) => values[0] ?? false });
const displaySettingsConfig = new Compartment();
const evaluation = StateField.define<EvaluationCache>({
  create(state) {
    return evaluateSheetIncrementally(state.doc.toString(), undefined, 0, {
      moneyMode: state.facet(moneyMode),
    });
  },
  update(previous, transaction) {
    const enabled = transaction.state.facet(moneyMode);
    if (!transaction.docChanged && enabled === transaction.startState.facet(moneyMode))
      return previous;
    return evaluateSheetIncrementally(
      transaction.newDoc.toString(),
      previous,
      transaction.docChanged ? dirtyLine(transaction) : 0,
      { moneyMode: enabled },
    );
  },
});

const semanticMarks = new Map<SemanticToken["kind"], Decoration>();

function semanticMark(kind: SemanticToken["kind"]): Decoration {
  const existing = semanticMarks.get(kind);
  if (existing !== undefined) return existing;
  const mark = Decoration.mark({ class: semanticTokenClass(kind) });
  semanticMarks.set(kind, mark);
  return mark;
}

function semanticRanges(doc: Doc, fromLine: number, toLine: number): Range<Decoration>[] {
  const ranges = [];
  for (let lineNumber = fromLine; lineNumber <= toLine; lineNumber += 1) {
    const line = doc.line(lineNumber);
    for (const token of semanticTokens(line.text))
      ranges.push(semanticMark(token.kind).range(line.from + token.from, line.from + token.to));
  }
  return ranges;
}

const semanticDecorations = StateField.define<DecorationSet>({
  create: (state) => Decoration.set(semanticRanges(state.doc, 1, state.doc.lines), true),
  update(decorations, transaction) {
    if (!transaction.docChanged) return decorations;
    const doc = transaction.state.doc;
    let updated = decorations.map(transaction.changes);
    transaction.changes.iterChanges((_fromA, _toA, fromB, toB) => {
      const fromLine = doc.lineAt(fromB).number;
      const toLine = doc.lineAt(toB).number;
      updated = updated.update({
        filter: () => false,
        filterFrom: doc.line(fromLine).from,
        filterTo: doc.line(toLine).to,
        add: semanticRanges(doc, fromLine, toLine),
        sort: true,
      });
    });
    return updated;
  },
  provide: (field) => EditorView.decorations.from(field),
});

const unresolvedMark = Decoration.mark({ class: "cm-calcout-unresolved" });

const unresolvedDecorations = StateField.define({
  create: (state) => unresolvedFor(state.doc, state.field(evaluation), Decoration.none),
  update(decorations, transaction) {
    const cache = transaction.state.field(evaluation);
    if (cache === transaction.startState.field(evaluation)) return decorations;
    const mapped = transaction.docChanged ? decorations.map(transaction.changes) : decorations;
    return unresolvedFor(transaction.newDoc, cache, mapped);
  },
  provide: (field) => EditorView.decorations.from(field),
});

function unresolvedFor(doc: Doc, cache: EvaluationCache, existing: DecorationSet): DecorationSet {
  const ranges: Range<Decoration>[] = [];
  const fromLine = Math.min(cache.evaluatedFrom + 1, doc.lines);
  const suffixFrom = doc.line(fromLine).from;
  existing.between(0, suffixFrom, (from, to) => {
    if (from < suffixFrom) ranges.push(unresolvedMark.range(from, to));
  });
  for (let index = fromLine; index <= doc.lines; index += 1) {
    const line = doc.line(index);
    for (const name of cache.evaluation.unresolvedNames[index - 1] ?? [])
      ranges.push(unresolvedMark.range(line.from + name.from, line.from + name.to));
  }
  return Decoration.set(ranges, true);
}

class ResultWidget extends WidgetType {
  readonly result: string;

  constructor(result: string) {
    super();
    this.result = result;
  }

  eq(other: ResultWidget): boolean {
    return other.result === this.result;
  }

  toDOM(): HTMLElement {
    const element = document.createElement("span");
    element.className = "cm-calcout-result";
    element.textContent = this.result;
    return element;
  }

  updateDOM(element: HTMLElement): boolean {
    element.textContent = this.result;
    return true;
  }

  /** CodeMirror sends no widget events to its handlers by default. The copy-on-click handler needs them. */
  ignoreEvent(): boolean {
    return false;
  }
}

const resultDecorations = StateField.define({
  create: (state) => decorationsFor(state.doc, state.field(evaluation), Decoration.none),
  update(decorations, transaction) {
    const cache = transaction.state.field(evaluation);
    if (cache === transaction.startState.field(evaluation)) return decorations;
    const mapped = transaction.docChanged ? decorations.map(transaction.changes) : decorations;
    return decorationsFor(transaction.newDoc, cache, mapped);
  },
  provide: (field) => EditorView.decorations.from(field),
});

function decorationsFor(doc: Doc, cache: EvaluationCache, existing: DecorationSet): DecorationSet {
  const ranges = [];
  const fromLine = Math.min(cache.evaluatedFrom + 1, doc.lines);
  const suffixFrom = doc.line(fromLine).from;
  existing.between(0, suffixFrom, (from, _to, decoration) => {
    if (from < suffixFrom) ranges.push(decoration.range(from));
  });
  for (let index = fromLine; index <= doc.lines; index += 1) {
    const result = cache.evaluation.results[index - 1];
    if (result !== null && result !== undefined) {
      ranges.push(
        Decoration.widget({ widget: new ResultWidget(result), side: 1 }).range(doc.line(index).to),
      );
    }
  }
  return Decoration.set(ranges, true);
}

const copyResultOnEmptySelection = EditorView.domEventHandlers({
  copy(event, view) {
    const selection = view.state.selection;
    if (selection.ranges.length !== 1 || !selection.main.empty) return false;
    const result = activeResult(view);
    if (result.fullPrecision === null) return false;
    if (event.clipboardData === null) return false;
    event.clipboardData.clearData();
    event.clipboardData.setData("text/plain", result.fullPrecision);
    confirmResultCopied(result);
    return true;
  },
});

function resultWidgetAt(event: Event): HTMLElement | null {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return null;
  return target.closest<HTMLElement>(".cm-calcout-result");
}

const copyResultOnClick = EditorView.domEventHandlers({
  mousedown(event) {
    return resultWidgetAt(event) !== null;
  },
  click(event, view) {
    const widget = resultWidgetAt(event);
    if (widget === null) return false;
    const line = view.state.doc.lineAt(view.posAtDOM(widget)).number;
    copyResultToClipboard(resultAtLine(view, line));
    return true;
  },
});

function dirtyLine(transaction: Transaction): number {
  const previousDoc = transaction.startState.doc;
  let earliest = previousDoc.lines;
  transaction.changes.iterChanges((from) => {
    earliest = Math.min(earliest, previousDoc.lineAt(from).number - 1);
  });
  return earliest;
}

export function evaluationExtension(displaySettings: DisplaySettings = {}) {
  return [
    displaySettingsConfig.of(moneyMode.of(displaySettings.moneyMode === true)),
    evaluation,
    resultDecorations,
    // CodeMirror puts a mark from a later extension outside an earlier mark. Keep this before `semanticDecorations` so that its color wins.
    unresolvedDecorations,
    semanticDecorations,
    copyResultOnEmptySelection,
    copyResultOnClick,
  ];
}

export type ActiveResult = { display: string | null; fullPrecision: string | null };

const NO_RESULT: ActiveResult = { display: null, fullPrecision: null };

function resultAtLine(view: EditorView, lineNumber: number): ActiveResult {
  const cache = view.state.field(evaluation, false);
  if (cache === undefined) return NO_RESULT;
  const index = lineNumber - 1;
  return {
    display: cache.evaluation.results[index] ?? null,
    fullPrecision: cache.evaluation.fullPrecisionResults[index] ?? null,
  };
}

export function activeResult(view: EditorView): ActiveResult {
  return resultAtLine(view, view.state.doc.lineAt(view.state.selection.main.head).number);
}

export function refreshResults(view: EditorView, displaySettings: DisplaySettings = {}): void {
  const enabled = displaySettings.moneyMode === true;
  if (enabled === view.state.facet(moneyMode)) return;
  view.dispatch({ effects: displaySettingsConfig.reconfigure(moneyMode.of(enabled)) });
}
