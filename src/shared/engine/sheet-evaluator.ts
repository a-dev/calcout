import { aggregateDecimal } from "./aggregate-decimal";
import {
  callsIn,
  decimal,
  diagnosticFor,
  evaluateExpression,
  namesValue,
  numeric,
  resolvesName,
  type Binding,
  type BindingLookup,
  type Diagnostic,
  type LineValueLookup,
  type Value,
} from "./expression-runtime";
import { math, PRECISION, type Decimal } from "./math";
import {
  clearLineCaches,
  parseLine,
  semanticTokens,
  type AggregateWord,
  type Expression,
  type LineKind,
  type Statement,
} from "./sheet-language";

export { parseLine, semanticTokens };

export type EvaluationFixture = {
  name: string;
  source: string;
  displaySettings?: DisplaySettings;
  expected: {
    results: Array<string | null>;
    diagnostics?: Diagnostic[];
  };
};
export type { Diagnostic } from "./expression-runtime";
export type { LineTree, SemanticToken } from "./sheet-language";

export type UnresolvedName = { from: number; to: number };

export type Evaluation = {
  results: Array<string | null>;
  fullPrecisionResults: Array<string | null>;
  diagnostics: Diagnostic[];
  unresolvedNames: Array<readonly UnresolvedName[]>;
};
export type DisplaySettings = { moneyMode?: boolean };

type BindingEvent = { line: number; name: string; binding: Binding };
type EvaluationState = {
  sourceLines: string[];
  moneyMode: boolean;
  values: Array<Value | null>;
  kinds: LineKind[];
  bindingEvents: BindingEvent[];
};

const prefixState = Symbol("evaluation prefix state");

export type EvaluationCache = {
  evaluation: Evaluation;
  evaluatedFrom: number;
  readonly [prefixState]: EvaluationState;
};

const DISPLAY_SIG = 15;
const MAX_INT_DIGITS = 21;
const MAX_FIXED_EXP = 1000;
const SNAP_EXP = -(PRECISION - 2);

function formatValue(value: Value, settings: DisplaySettings): string {
  if (value.kind === "percent") return `${formatDecimal(value.value, settings)}%`;
  return formatDecimal(value.value, settings);
}

function fullPrecision(value: Value): string {
  const number = value.value;
  const text = Math.abs(number.e) > MAX_FIXED_EXP ? number.toExponential() : number.toFixed();
  return value.kind === "percent" ? `${text}%` : text;
}

function formatDecimal(value: Decimal, settings: DisplaySettings): string {
  if (!value.isFinite())
    return value.isNaN() ? "NaN" : value.isNegative() ? "-Infinity" : "Infinity";
  if (settings.moneyMode) {
    if (value.e > MAX_FIXED_EXP) return value.toExponential();
    return value.toDP(2).toFixed(2);
  }
  if (!value.isZero() && value.e < SNAP_EXP) return "0";
  if (value.isInteger() && value.abs().sd(true) <= MAX_INT_DIGITS) return value.toFixed();
  return math.format(value.toSignificantDigits(DISPLAY_SIG), {
    notation: "auto",
    precision: DISPLAY_SIG,
    lowerExp: -9,
    upperExp: 21,
  });
}

function computes(expression: Expression, scope: Map<string, Binding>): boolean {
  if (expression.type === "number") return false;
  if (expression.type === "word") return namesValue(expression, scope);
  return true;
}

const NO_UNRESOLVED: readonly UnresolvedName[] = Object.freeze([]);

function unresolvedNamesIn(source: string, scope: BindingLookup): readonly UnresolvedName[] {
  let unresolved: UnresolvedName[] | null = null;
  for (const token of semanticTokens(source)) {
    const position =
      token.kind === "variableReference" ? "value" : token.kind === "functionCall" ? "call" : null;
    if (position === null) continue;
    if (resolvesName(source.slice(token.from, token.to), position, scope)) continue;
    (unresolved ??= []).push({ from: token.from, to: token.to });
  }
  return unresolved ?? NO_UNRESOLVED;
}

function hasResult(statement: Statement, scope: Map<string, Binding>): boolean {
  return (
    statement.type !== "expression" ||
    statement.forceResult !== undefined ||
    computes(statement.expression, scope)
  );
}

function reusableState(
  previous: EvaluationCache | undefined,
  sourceLines: string[],
  dirtyLine: number,
  settings: DisplaySettings,
): EvaluationCache | undefined {
  if (previous === undefined) return undefined;
  const state = previous[prefixState];
  if (state.moneyMode !== (settings.moneyMode === true)) return undefined;
  for (let index = 0; index < dirtyLine; index += 1)
    if (state.sourceLines[index] !== sourceLines[index]) return undefined;
  return previous;
}

function scopeFromBindings(events: BindingEvent[]): Map<string, Binding> {
  const scope = new Map<string, Binding>();
  for (const event of events) scope.set(event.name, event.binding);
  return scope;
}

function aggregateValue(
  lineNumber: number,
  kinds: LineKind[],
  values: Array<Value | null>,
  aggregate: AggregateWord,
): Value | null {
  let index = lineNumber - 1;
  while (kinds[index] === "blank") index -= 1;
  const numbers: Decimal[] = [];
  while (
    index >= 0 &&
    kinds[index] !== "blank" &&
    kinds[index] !== "silenced" &&
    kinds[index] !== "aggregate"
  ) {
    const value = values[index];
    if (value !== null && value !== undefined) numbers.push(numeric(value));
    index -= 1;
  }
  if (numbers.length === 0) return null;
  if (aggregate === "count") return { kind: "number", value: decimal(String(numbers.length)) };
  const divisor = aggregate === "average" ? numbers.length : 1;
  return { kind: "number", value: aggregateDecimal(numbers, divisor) };
}

export function evaluateSheetIncrementally(
  source: string,
  previous?: EvaluationCache,
  dirtyLine = 0,
  settings: DisplaySettings = {},
): EvaluationCache {
  const sourceLines = source === "" ? [] : source.split("\n");
  const from = Math.min(Math.max(dirtyLine, 0), sourceLines.length);
  const reused = reusableState(previous, sourceLines, from, settings);
  const startLine = reused === undefined ? 0 : from;
  const state = reused?.[prefixState];
  const diagnostics =
    reused?.evaluation.diagnostics.filter((diagnostic) => diagnostic.line < startLine) ?? [];
  const results = reused?.evaluation.results.slice(0, startLine) ?? [];
  const fullPrecisionResults = reused?.evaluation.fullPrecisionResults.slice(0, startLine) ?? [];
  const unresolvedNames = reused?.evaluation.unresolvedNames.slice(0, startLine) ?? [];
  const values = state?.values.slice(0, startLine) ?? [];
  const kinds = state?.kinds.slice(0, startLine) ?? [];
  const bindingEvents = state?.bindingEvents.filter((event) => event.line < startLine) ?? [];
  const scope = scopeFromBindings(bindingEvents);

  const bind = (lineNumber: number, name: string, binding: Binding): void => {
    scope.set(name, binding);
    bindingEvents.push({ line: lineNumber, name, binding });
  };
  const pushNoResult = (): void => {
    values.push(null);
    fullPrecisionResults.push(null);
    results.push(null);
  };
  const pushResult = (value: Value): void => {
    const full = fullPrecision(value);
    const display = formatValue(value, settings);
    values.push(value);
    fullPrecisionResults.push(full);
    results.push(display);
  };
  const pushValueOnly = (value: Value): void => {
    values.push(value);
    fullPrecisionResults.push(null);
    results.push(null);
  };
  const lineValues: LineValueLookup = { at: (line) => values[line - 1] ?? null };

  for (let lineNumber = startLine; lineNumber < sourceLines.length; lineNumber += 1) {
    const source = sourceLines[lineNumber]!;
    const tree = parseLine(source);
    unresolvedNames.push(unresolvedNamesIn(source, scope));

    if (tree.name === "InvalidLine") {
      diagnostics.push({ message: tree.message, line: lineNumber });
      kinds.push("expression");
      pushNoResult();
      continue;
    }

    kinds.push(tree.aggregate === undefined ? tree.kind : "aggregate");
    if (tree.kind === "blank" || tree.kind === "silenced") {
      pushNoResult();
      continue;
    }

    if (tree.aggregate !== undefined) {
      try {
        const value = aggregateValue(lineNumber, kinds, values, tree.aggregate);
        if (value === null) {
          pushNoResult();
          continue;
        }
        const name =
          tree.label ?? (tree.statement?.type === "binding" ? tree.statement.name.text : undefined);
        if (name !== undefined) bind(lineNumber, name, value);
        pushResult(value);
      } catch (error) {
        diagnostics.push(diagnosticFor(error, lineNumber, "Could not evaluate aggregate"));
        pushNoResult();
      }
      continue;
    }

    const statement = tree.statement;
    const defines =
      statement !== null &&
      (statement.type === "binding" || (tree.kind === "label" && tree.label !== undefined));
    const bareNumber =
      statement?.type === "expression" &&
      statement.forceResult === undefined &&
      statement.expression.type === "number";
    if (bareNumber && !defines) {
      pushValueOnly(evaluateExpression(statement.expression, scope, lineValues));
      continue;
    }
    if (statement === null || (!defines && !hasResult(statement, scope))) {
      pushNoResult();
      continue;
    }

    try {
      if (statement.type === "function") {
        const dependencies = callsIn(statement.body);
        const name = statement.name.text;
        const direct = dependencies.has(name);
        const mutual = [...dependencies].some((dependency) => {
          const existing = scope.get(dependency);
          return existing?.kind === "function" && existing.dependencies.has(name);
        });
        if (direct || mutual) throw new Error("Recursive function definitions are not supported");
        bind(lineNumber, name, {
          kind: "function",
          parameters: statement.parameters.map((parameter) => parameter.text),
          body: statement.body,
          dependencies,
          closure: new Map(scope),
        });
        pushNoResult();
        continue;
      }

      const restatesItsSource = defines && !computes(statement.expression, scope);
      const value = evaluateExpression(statement.expression, scope, lineValues);
      if (statement.type === "binding") bind(lineNumber, statement.name.text, value);
      if (tree.kind === "label" && tree.label !== undefined) bind(lineNumber, tree.label, value);
      if (restatesItsSource) pushValueOnly(value);
      else pushResult(value);
    } catch (error) {
      diagnostics.push(diagnosticFor(error, lineNumber, "Could not evaluate line"));
      pushNoResult();
    }
  }

  return {
    evaluation: { results, fullPrecisionResults, diagnostics, unresolvedNames },
    evaluatedFrom: startLine,
    [prefixState]: {
      sourceLines,
      moneyMode: settings.moneyMode === true,
      values,
      kinds,
      bindingEvents,
    },
  };
}

export function evaluateSheet(source: string, settings: DisplaySettings = {}): Evaluation {
  return evaluateSheetIncrementally(source, undefined, 0, settings).evaluation;
}

export function clearCompiledLineCache(): void {
  clearLineCaches();
}
