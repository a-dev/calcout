import { math, type Decimal } from "./math";
import type { Expression, WordSlot } from "./sheet-language";

type NumberValue = { kind: "number"; value: Decimal };
type PercentValue = { kind: "percent"; value: Decimal };
export type Value = NumberValue | PercentValue;
export type Binding = Value | UserFunction;
export type UserFunction = {
  kind: "function";
  parameters: string[];
  body: Expression;
  dependencies: Set<string>;
  closure: Map<string, Binding>;
};

export function decimal(source: string): Decimal {
  return math.bignumber(source) as Decimal;
}

const ONE = decimal("1");
const HUNDRED = decimal("100");

export function numeric(value: Value): Decimal {
  return value.kind === "percent" ? (math.divide(value.value, HUNDRED) as Decimal) : value.value;
}

export function callsIn(expression: Expression): Set<string> {
  const names = new Set<string>();
  collectCalls(expression, names);
  return names;
}

function collectCalls(expression: Expression, names: Set<string>): void {
  if (expression.type === "call") {
    names.add(expression.callee.text);
    for (const argument of expression.arguments) collectCalls(argument, names);
  } else if (expression.type === "binary") {
    collectCalls(expression.left, names);
    collectCalls(expression.right, names);
  } else if (expression.type === "unary" || expression.type === "percent")
    collectCalls(expression.operand, names);
}

function asDecimal(value: unknown): Decimal {
  return value as Decimal;
}
const constants: Record<string, () => Decimal> = {
  pi: () => asDecimal(math.pi),
  e: () => asDecimal(math.e),
  tau: () => asDecimal(math.tau),
  phi: () => asDecimal(math.phi),
};
export type BindingLookup = { get(name: string): Binding | undefined };

export type LineValueLookup = { at(line: number): Value | null };
const NO_LINE_VALUES: LineValueLookup = { at: () => null };

type WordPosition = "value" | "call";
type WordResolution =
  | { kind: "value"; value: Value }
  | { kind: "function"; value: UserFunction }
  | { kind: "builtin"; name: string }
  | { kind: "inert" };

function resolveWord(
  text: string,
  position: WordPosition,
  bindings: BindingLookup,
): WordResolution {
  const binding = bindings.get(text);
  if (binding?.kind === "function") return { kind: "function", value: binding };
  if (binding !== undefined) return { kind: "value", value: binding };

  if (position === "call" && BUILTIN_NAMES.has(text)) return { kind: "builtin", name: text };
  const constant =
    position === "value" && Object.hasOwn(constants, text) ? constants[text] : undefined;
  if (constant !== undefined)
    return { kind: "value", value: { kind: "number", value: constant() } };
  return { kind: "inert" };
}

type DiagnosticKind = "unknown-name" | "unknown-line";

export type Diagnostic = {
  message: string;
  line: number;
  kind?: DiagnosticKind;
};

class EvaluationError extends Error {
  readonly kind: DiagnosticKind;

  constructor(kind: DiagnosticKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

export function diagnosticFor(error: unknown, line: number, fallback: string): Diagnostic {
  if (error instanceof EvaluationError) return { message: error.message, line, kind: error.kind };
  return { message: error instanceof Error ? error.message : fallback, line };
}

function integerArgument(name: "factorial" | "gamma", value: Decimal): Decimal {
  if (!value.isInteger()) throw new Error(`${name} requires an integer argument`);
  return value;
}

const BUILTINS: Record<string, (...values: Decimal[]) => Decimal> = {
  sqrt: (a) => asDecimal(math.sqrt(a!)),
  cbrt: (a) => asDecimal(math.cbrt(a!)),
  nthRoot: (a, b) => asDecimal(math.nthRoot(a!, b!)),
  abs: (a) => math.abs(a!) as Decimal,
  sign: (a) => math.sign(a!) as Decimal,
  round: (a) => math.round(a!) as Decimal,
  ceil: (a) => math.ceil(a!) as Decimal,
  floor: (a) => math.floor(a!) as Decimal,
  fix: (a) => math.fix(a!) as Decimal,
  min: (...values) => math.min(...values) as Decimal,
  max: (...values) => math.max(...values) as Decimal,
  sum: (...values) => math.sum(...values) as Decimal,
  mean: (...values) => math.mean(...values) as Decimal,
  median: (...values) => math.median(...values) as Decimal,
  hypot: (...values) => math.hypot(...values) as Decimal,
  gcd: (a, b) => math.gcd(a!, b!) as Decimal,
  lcm: (a, b) => math.lcm(a!, b!) as Decimal,
  exp: (a) => math.exp(a!) as Decimal,
  log: (a, b) => (b === undefined ? math.log(a!) : math.log(a!, b)) as Decimal,
  log10: (a) => math.log10(a!) as Decimal,
  log2: (a) => math.log2(a!) as Decimal,
  sin: (a) => asDecimal(math.sin(a!)),
  cos: (a) => asDecimal(math.cos(a!)),
  tan: (a) => asDecimal(math.tan(a!)),
  asin: (a) => asDecimal(math.asin(a!)),
  acos: (a) => asDecimal(math.acos(a!)),
  atan: (a) => asDecimal(math.atan(a!)),
  atan2: (a, b) => asDecimal((math.atan2 as unknown as (...inputs: Decimal[]) => unknown)(a!, b!)),
  sinh: (a) => math.sinh(a!) as Decimal,
  cosh: (a) => math.cosh(a!) as Decimal,
  tanh: (a) => math.tanh(a!) as Decimal,
  sec: (a) => math.sec(a!) as Decimal,
  csc: (a) => math.csc(a!) as Decimal,
  cot: (a) => math.cot(a!) as Decimal,
  factorial: (a) => math.factorial(integerArgument("factorial", a!)) as Decimal,
  gamma: (a) => math.gamma(integerArgument("gamma", a!)) as Decimal,
  mod: (a, b) => math.mod(a!, b!) as Decimal,
};

export const BUILTIN_NAMES: ReadonlySet<string> = new Set(Object.keys(BUILTINS));

function callBuiltin(name: string, args: Decimal[]): Decimal {
  const call = BUILTINS[name];
  if (call === undefined) throw new Error(`Unknown built-in ${name}`);
  return call(...args);
}

class CallScope implements BindingLookup {
  readonly #parameters = new Map<string, Binding>();
  readonly #closure: BindingLookup;
  constructor(closure: BindingLookup) {
    this.#closure = closure;
  }
  set(name: string, binding: Binding): void {
    this.#parameters.set(name, binding);
  }
  get(name: string): Binding | undefined {
    return this.#parameters.get(name) ?? this.#closure.get(name);
  }
}

const OPERATIONS = {
  "+": (left: Decimal, right: Decimal) => math.add(left, right) as Decimal,
  "-": (left: Decimal, right: Decimal) => math.subtract(left, right) as Decimal,
  "*": (left: Decimal, right: Decimal) => math.multiply(left, right) as Decimal,
  "/": (left: Decimal, right: Decimal) => math.divide(left, right) as Decimal,
  "^": (left: Decimal, right: Decimal) => math.pow(left, right) as Decimal,
} as const;

export function namesValue(word: WordSlot, bindings: BindingLookup): boolean {
  return resolveWord(word.text, "value", bindings).kind === "value";
}

export function resolvesName(
  text: string,
  position: WordPosition,
  bindings: BindingLookup,
): boolean {
  return resolveWord(text, position, bindings).kind !== "inert";
}

export function evaluateExpression(
  expression: Expression,
  bindings: BindingLookup,
  lineValues: LineValueLookup = NO_LINE_VALUES,
): Value {
  if (expression.type === "number") return { kind: "number", value: decimal(expression.text) };
  if (expression.type === "word") {
    const resolution = resolveWord(expression.text, "value", bindings);
    if (resolution.kind === "value") return resolution.value;
    throw new EvaluationError("unknown-name", `Unknown name: ${expression.text}`);
  }
  if (expression.type === "lineReference") {
    const value = lineValues.at(expression.line);
    if (value === null)
      throw new EvaluationError("unknown-line", `Unknown line: @${expression.line}`);
    return value;
  }
  if (expression.type === "percent")
    return {
      kind: "percent",
      value: numeric(evaluateExpression(expression.operand, bindings, lineValues)),
    };
  if (expression.type === "unary")
    return {
      kind: "number",
      value: math.unaryMinus(
        numeric(evaluateExpression(expression.operand, bindings, lineValues)),
      ) as Decimal,
    };
  if (expression.type === "call") {
    const args = expression.arguments.map((argument) =>
      numeric(evaluateExpression(argument, bindings, lineValues)),
    );
    const resolution = resolveWord(expression.callee.text, "call", bindings);
    if (resolution.kind === "function") {
      if (resolution.value.parameters.length !== args.length)
        throw new Error(`Expected ${resolution.value.parameters.length} arguments`);
      const local = new CallScope(resolution.value.closure);
      resolution.value.parameters.forEach((parameter, index) =>
        local.set(parameter, { kind: "number", value: args[index]! }),
      );
      return evaluateExpression(resolution.value.body, local, lineValues);
    }
    if (resolution.kind !== "builtin")
      throw new Error(`Unknown function: ${expression.callee.text}`);
    return { kind: "number", value: callBuiltin(resolution.name, args) };
  }
  const left = evaluateExpression(expression.left, bindings, lineValues);
  const right = evaluateExpression(expression.right, bindings, lineValues);
  const l = numeric(left);
  const r = numeric(right);
  if (right.kind === "percent" && (expression.operator === "+" || expression.operator === "-")) {
    const scale = math.divide(right.value, HUNDRED);
    return {
      kind: "number",
      value: math.multiply(
        l,
        expression.operator === "+" ? math.add(ONE, scale) : math.subtract(ONE, scale),
      ) as Decimal,
    };
  }
  return { kind: "number", value: OPERATIONS[expression.operator](l, r) as Decimal };
}
