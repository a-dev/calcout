import { Compartment, StateField, type EditorState } from "@codemirror/state";
import { Decoration, EditorView, WidgetType, type DecorationSet } from "@codemirror/view";

const LINE_NUMBER_CLASS = "cm-calcout-line-number";

class LineNumberWidget extends WidgetType {
  readonly lineNumber: number;

  constructor(lineNumber: number) {
    super();
    this.lineNumber = lineNumber;
  }

  eq(other: LineNumberWidget): boolean {
    return other.lineNumber === this.lineNumber;
  }

  toDOM(): HTMLElement {
    const element = document.createElement("button");
    element.type = "button";
    element.tabIndex = -1;
    element.className = LINE_NUMBER_CLASS;
    element.textContent = String(this.lineNumber);
    element.title = `Insert @${this.lineNumber}`;
    element.setAttribute("aria-label", `Insert reference to Line ${this.lineNumber}`);
    return element;
  }

  ignoreEvent(): boolean {
    return false;
  }
}

function lineNumberDecorations(state: EditorState): DecorationSet {
  const ranges = [];
  for (let index = 1; index <= state.doc.lines; index += 1) {
    ranges.push(
      Decoration.widget({ widget: new LineNumberWidget(index), side: -1 }).range(
        state.doc.line(index).from,
      ),
    );
  }
  return Decoration.set(ranges);
}

const lineNumbers = StateField.define<DecorationSet>({
  create: lineNumberDecorations,
  update: (decorations, transaction) =>
    transaction.docChanged ? lineNumberDecorations(transaction.state) : decorations,
  provide: (field) => EditorView.decorations.from(field),
});

function lineNumberAt(event: Event): number | null {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return null;
  const button = target.closest<HTMLElement>(`.${LINE_NUMBER_CLASS}`);
  return button === null ? null : Number(button.textContent);
}

const insertReferenceOnClick = EditorView.domEventHandlers({
  mousedown(event) {
    if (lineNumberAt(event) === null) return false;
    event.preventDefault();
    return true;
  },
  click(event, view) {
    const lineNumber = lineNumberAt(event);
    if (lineNumber === null) return false;
    view.dispatch(view.state.replaceSelection(`@${lineNumber}`), { scrollIntoView: true });
    view.focus();
    return true;
  },
});

const lineNumbersConfig = new Compartment();

function lineNumbersFor(enabled: boolean) {
  return enabled
    ? [
        lineNumbers,
        insertReferenceOnClick,
        EditorView.editorAttributes.of({ class: "cm-calcout-numbered" }),
      ]
    : [];
}

export function lineNumberExtension(enabled: boolean) {
  return lineNumbersConfig.of(lineNumbersFor(enabled));
}

export function setLineNumbers(view: EditorView, enabled: boolean): void {
  view.dispatch({ effects: lineNumbersConfig.reconfigure(lineNumbersFor(enabled)) });
}
