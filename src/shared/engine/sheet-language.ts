export type SemanticToken = {
  from: number;
  to: number;
  kind:
    | "number"
    | "operator"
    | "label"
    | "prose"
    | "silenced"
    | "invalid"
    | "aggregate"
    | "paren"
    | "comma"
    | "colon"
    | "labelSeparator"
    | "operatorWord"
    | "percent"
    | "unknown"
    | "variableDefinition"
    | "variableReference"
    | "functionDefinition"
    | "functionCall"
    | "parameter"
    | "equalsBinding"
    | "equalsResult"
    | "islandProse"
    | "lineReference";
};

type TokenKind =
  | "number"
  | "operator"
  | "left-paren"
  | "right-paren"
  | "comma"
  | "identifier"
  | "percent"
  | "equals"
  | "colon"
  | "hash"
  | "line-reference"
  | "word-operator"
  | "unknown"
  | "end";
type Token = { kind: TokenKind; text: string; offset: number };
type TokenRange = { from: number; to: number };
type Label = { name: string; prefixLength: number; body: string | undefined };
type ParsedLine = {
  tree: LineTree;
  label: Label | undefined;
  operatorWords: TokenRange[];
  rewritten: boolean;
};

export type Expression =
  | { type: "number"; text: string }
  | WordSlot
  | LineReference
  | { type: "call"; callee: WordSlot; arguments: Expression[] }
  | { type: "percent"; operand: Expression }
  | { type: "unary"; operand: Expression }
  | { type: "binary"; operator: "+" | "-" | "*" | "/" | "^"; left: Expression; right: Expression };
export type WordSlot = { type: "word"; text: string; from: number; to: number };
export type LineReference = { type: "lineReference"; line: number; from: number; to: number };
export type Statement =
  | {
      type: "expression";
      expression: Expression;
      forceResult?: TokenRange;
      prose?: WordSlot[];
    }
  | { type: "binding"; name: WordSlot; equals: TokenRange; expression: Expression }
  | {
      type: "function";
      name: WordSlot;
      parameters: WordSlot[];
      equals: TokenRange;
      body: Expression;
    };
export type LineKind = "blank" | "silenced" | "label" | "aggregate" | "expression";

export type LineTree =
  | {
      name: "Line";
      kind: LineKind;
      statement: Statement | null;
      tokens: Token[];
      label?: string;
      aggregate?: AggregateWord;
    }
  | { name: "InvalidLine"; statement: null; tokens: Token[]; message: string };

const WHITESPACE = /\s/u;
const DIGIT = /\d/u;
const NUMBER_LITERAL = /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/iu;
const IDENTIFIER = /^[\p{L}_][\p{L}\d_]*/u;
const LABEL = /^(\p{L}[\p{L}\d_]*):(?:(\s+)(.+)$|(\s+))/u;
const HAS_LETTER_OR_COLON = /\p{L}|:/u;
const LINE_REFERENCE_DIGITS = /^\d+/u;

const SYMBOLS: Record<string, TokenKind> = {
  "%": "percent",
  "=": "equals",
  ":": "colon",
  "#": "hash",
  ",": "comma",
};

const WORD_OPERATOR_TABLE = [
  ["divided by", "/"],
  ["plus", "+"],
  ["minus", "-"],
  ["times", "*"],
  ["per", "/"],
  ["of", "*"],
  ["at", "*"],
] as const;
const WORD_OPERATORS = WORD_OPERATOR_TABLE.map(([word, operator]) => ({
  operator,
  scan: new RegExp(String.raw`(?<![\p{L}\d_])${word}(?![\p{L}\d_])`, "giu"),
}));
const AGGREGATE_WORDS = ["total", "sum", "average", "count"] as const;
export type AggregateWord = (typeof AGGREGATE_WORDS)[number];

function isAggregateWord(source: string): source is AggregateWord {
  return (AGGREGATE_WORDS as readonly string[]).includes(source);
}

function recognizeLabel(source: string): Label | undefined {
  const match = LABEL.exec(source);
  if (match?.[1] === undefined) return undefined;
  const body = match[3];
  const prefixLength = body?.trim() === "" ? source.length : match[0].length - (body?.length ?? 0);
  return { name: match[1], prefixLength, body };
}

function projectOperators(source: string): {
  text: string;
  words: TokenRange[];
  rewritten: boolean;
} {
  const words: TokenRange[] = [];
  const firstMaterial = source.search(/\S/u);
  const endOfMaterial = source.trimEnd().length;
  let text = source;
  let rewritten = false;
  for (const { operator, scan } of WORD_OPERATORS)
    text = text.replace(scan, (word: string, from: number) => {
      const to = from + word.length;
      words.push({ from, to });
      if (from <= firstMaterial || to >= endOfMaterial) return word;
      rewritten = true;
      return ` ${operator}`.padEnd(word.length, " ");
    });
  return { text, words, rewritten };
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;
  while (index < source.length) {
    const character = source[index];
    if (character === undefined) break;
    if (WHITESPACE.test(character)) index += 1;
    else if (DIGIT.test(character) || (character === "." && DIGIT.test(source[index + 1] ?? ""))) {
      const text = NUMBER_LITERAL.exec(source.slice(index))?.[0];
      if (text === undefined) throw new Error("Tokenizer lost a numeric literal");
      tokens.push({ kind: "number", text, offset: index });
      index += text.length;
    } else if ("+-*/^".includes(character)) {
      tokens.push({ kind: "operator", text: character, offset: index++ });
    } else if (character === "@") {
      const digits = LINE_REFERENCE_DIGITS.exec(source.slice(index + 1))?.[0] ?? "";
      tokens.push({ kind: "line-reference", text: `@${digits}`, offset: index });
      index += 1 + digits.length;
    } else if (character === "(")
      tokens.push({ kind: "left-paren", text: character, offset: index++ });
    else if (character === ")")
      tokens.push({ kind: "right-paren", text: character, offset: index++ });
    else if (SYMBOLS[character] !== undefined)
      tokens.push({ kind: SYMBOLS[character], text: character, offset: index++ });
    else {
      const text = IDENTIFIER.exec(source.slice(index))?.[0];
      if (text === undefined) {
        tokens.push({ kind: "unknown", text: character, offset: index++ });
        continue;
      }
      tokens.push({ kind: text === "mod" ? "word-operator" : "identifier", text, offset: index });
      index += text.length;
    }
  }
  tokens.push({ kind: "end", text: "", offset: source.length });
  return tokens;
}

function rangeOf(token: Token): TokenRange {
  return { from: token.offset, to: token.offset + token.text.length };
}

function slotOf(token: Token): WordSlot {
  return { type: "word", text: token.text, ...rangeOf(token) };
}

class Parser {
  #position = 0;
  readonly tokens: Token[];
  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  parseStatement(): Statement {
    const assignment = this.tokens.findIndex((token) => token.kind === "equals");
    if (assignment > 0) {
      const left = this.tokens.slice(0, assignment);
      const equals = rangeOf(this.tokens[assignment]!);
      this.#position = assignment + 1;
      const expression = this.parseExpression(0);
      this.expect("end");
      if (left.length === 1 && left[0]?.kind === "identifier" && !isAggregateWord(left[0].text))
        return { type: "binding", name: slotOf(left[0]), equals, expression };
      if (
        left.length >= 3 &&
        left[0]?.kind === "identifier" &&
        left[1]?.kind === "left-paren" &&
        left.at(-1)?.kind === "right-paren"
      ) {
        const parameters = left
          .slice(2, -1)
          .filter((token) => token.kind === "identifier")
          .map(slotOf);
        if (parameters.length === 0 || parameters.length * 2 - 1 !== left.slice(2, -1).length)
          throw new Error("Invalid function parameters");
        return { type: "function", name: slotOf(left[0]), parameters, equals, body: expression };
      }
      return { type: "expression", expression, forceResult: equals };
    }
    this.#position = 0;
    const expression = this.parseExpression(0);
    this.expect("end");
    return { type: "expression", expression };
  }

  private get current(): Token {
    return this.tokens[this.#position] ?? { kind: "end", text: "", offset: 0 };
  }
  private advance(): Token {
    const token = this.current;
    this.#position += 1;
    return token;
  }
  private expect(kind: TokenKind): Token {
    if (this.current.kind !== kind) throw new Error(`Expected ${kind}`);
    return this.advance();
  }

  private parseExpression(minimumBindingPower: number): Expression {
    const token = this.advance();
    let left: Expression;
    if (token.kind === "number") left = { type: "number", text: token.text };
    else if (isLineReferenceValue(token))
      left = { type: "lineReference", line: Number(token.text.slice(1)), ...rangeOf(token) };
    else if (token.kind === "identifier" || token.kind === "word-operator") {
      const word = slotOf(token);
      if (this.current.kind === "left-paren") {
        this.advance();
        const args: Expression[] = [];
        while (this.tokens[this.#position]?.kind !== "right-paren") {
          args.push(this.parseExpression(0));
          if (this.tokens[this.#position]?.kind !== "comma") break;
          this.advance();
        }
        this.expect("right-paren");
        left = { type: "call", callee: word, arguments: args };
      } else left = word;
    } else if (token.kind === "operator" && token.text === "-")
      left = { type: "unary", operand: this.parseExpression(30) };
    else if (token.kind === "left-paren") {
      left = this.parseExpression(0);
      this.expect("right-paren");
    } else throw new Error(`Expected a value, got ${token.text || "end"}`);
    while (true) {
      if (this.current.kind === "percent") {
        this.advance();
        left = { type: "percent", operand: left };
        continue;
      }
      if (this.current.kind !== "operator") break;
      const operator = this.current.text as "+" | "-" | "*" | "/" | "^";
      const bindingPower =
        operator === "+" || operator === "-" ? 10 : operator === "*" || operator === "/" ? 20 : 40;
      if (bindingPower < minimumBindingPower) break;
      this.advance();
      left = {
        type: "binary",
        operator,
        left,
        right: this.parseExpression(bindingPower + (operator === "^" ? 0 : 1)),
      };
    }
    return left;
  }
}

function parseCandidate(tokens: Token[]): Statement | null {
  if (tokens.length === 0) return null;
  try {
    return new Parser([
      ...tokens,
      { kind: "end", text: "", offset: tokens.at(-1)!.offset },
    ]).parseStatement();
  } catch {
    return null;
  }
}

function parseProseTolerantStatement(tokens: Token[], hasWordOperator: boolean): Statement | null {
  const prose = tokens.flatMap((token, index) => {
    const isCall = token.kind === "identifier" && tokens[index + 1]?.kind === "left-paren";
    return token.kind === "identifier" && !isCall ? [slotOf(token)] : [];
  });
  if (prose.length === 0) return null;

  const projected = tokens.filter((token, index) => {
    const isCall = token.kind === "identifier" && tokens[index + 1]?.kind === "left-paren";
    return token.kind !== "identifier" || isCall;
  });
  if (hasWordOperator) {
    const statement = parseCandidate(projected.filter((token) => token.kind !== "end"));
    if (statement !== null)
      return statement.type === "expression" ? { ...statement, prose } : statement;
  }

  const candidates: Token[][] = [];
  let current: Token[] = [];
  for (const [index, token] of tokens.entries()) {
    if (token.kind === "end") break;
    const next = tokens[index + 1];
    const previous = current.at(-1);
    const followsValue =
      previous?.kind === "number" ||
      previous?.kind === "identifier" ||
      previous?.kind === "right-paren" ||
      previous?.kind === "percent" ||
      isLineReferenceValue(previous);
    const startsProse =
      token.kind === "identifier" &&
      current.length === 0 &&
      (next?.kind === "identifier" || next?.kind === "number");
    if (
      token.kind === "unknown" ||
      token.kind === "colon" ||
      startsProse ||
      (token.kind === "identifier" && followsValue)
    ) {
      if (current.length > 0) candidates.push(current);
      candidates.push([token]);
      current = [];
      continue;
    }
    current.push(token);
  }
  if (current.length > 0) candidates.push(current);
  for (const candidate of candidates.toReversed()) {
    const statement = parseCandidate(candidate);
    if (
      statement !== null &&
      !(statement.type === "expression" && statement.expression.type === "word")
    )
      return statement.type === "expression" ? { ...statement, prose } : statement;
  }
  return null;
}

function parseExpressionLine(source: string, tokens: Token[], hasWordOperator: boolean): LineTree {
  if (tokens.length === 1) return { name: "Line", kind: "expression", statement: null, tokens };
  try {
    return {
      name: "Line",
      kind: "expression",
      statement: new Parser(tokens).parseStatement(),
      tokens,
    };
  } catch (error) {
    const recovered = parseProseTolerantStatement(tokens, hasWordOperator);
    if (recovered !== null)
      return { name: "Line", kind: "expression", statement: recovered, tokens };
    if (HAS_LETTER_OR_COLON.test(source))
      return { name: "Line", kind: "expression", statement: null, tokens };
    return {
      name: "InvalidLine",
      statement: null,
      tokens,
      message: error instanceof Error ? error.message : "Could not parse line",
    };
  }
}

function parseLineData(source: string): ParsedLine {
  if (source.trim() === "")
    return withoutOperatorWords({
      name: "Line",
      kind: "blank",
      statement: null,
      tokens: tokenize(source),
    });
  if (source.startsWith("#"))
    return withoutOperatorWords({
      name: "Line",
      kind: "silenced",
      statement: null,
      tokens: tokenize(source),
    });
  const label = recognizeLabel(source);
  if (label?.body !== undefined) {
    const parsed = parseLine(label.body);
    const tree =
      parsed.name === "InvalidLine"
        ? parsed
        : ({ ...parsed, kind: "label", label: label.name } satisfies LineTree);
    return withoutOperatorWords(tree, label);
  }
  if (isAggregateWord(source))
    return withoutOperatorWords({
      name: "Line",
      kind: "aggregate",
      aggregate: source,
      statement: null,
      tokens: tokenize(source),
    });
  const projection = projectOperators(source);
  const tree = withAggregateDefinition(
    parseExpressionLine(source, tokenize(projection.text), projection.words.length > 0),
  );
  return { tree, label, operatorWords: projection.words, rewritten: projection.rewritten };
}

function withAggregateDefinition(tree: LineTree): LineTree {
  if (tree.name !== "Line" || tree.statement?.type !== "binding") return tree;
  const expression = tree.statement.expression;
  if (expression.type !== "word" || !isAggregateWord(expression.text)) return tree;
  return { ...tree, aggregate: expression.text };
}

function withoutOperatorWords(tree: LineTree, label?: Label): ParsedLine {
  return { tree, label, operatorWords: [], rewritten: false };
}

function isLineReferenceValue(token: Token | undefined): boolean {
  return token?.kind === "line-reference" && token.text.length > 1;
}

function endsValue(token: Token | undefined): boolean {
  return (
    token?.kind === "number" ||
    token?.kind === "right-paren" ||
    token?.kind === "percent" ||
    isLineReferenceValue(token)
  );
}

function startsValue(token: Token | undefined): boolean {
  return token?.kind === "number" || token?.kind === "left-paren" || isLineReferenceValue(token);
}

function displayedOperatorWords(words: TokenRange[], tokens: Token[]): TokenRange[] {
  if (words.length === 0) return words;
  const firstValueEnd = tokens.find(endsValue);
  const lastValueStart = tokens.findLast(startsValue);
  if (firstValueEnd === undefined || lastValueStart === undefined) return [];
  return words
    .filter(({ from, to }) => firstValueEnd.offset < from && lastValueStart.offset >= to)
    .sort((left, right) => left.from - right.from);
}

const EMPTY_TOKENS: readonly SemanticToken[] = Object.freeze([]);

function wholeLine(source: string, kind: "silenced"): readonly SemanticToken[] {
  return [{ from: 0, to: source.length, kind }];
}

function invalidLineKeepingLayoutMarks(source: string): readonly SemanticToken[] {
  const tokens = tokenize(source).slice(0, -1);
  const roles = definitionRoles(tokens);
  return tokens.map((token) => {
    const { from, to } = rangeOf(token);
    return { from, to, kind: roles.get(token.offset) ?? invalidTokenKind(token) };
  });
}

function invalidTokenKind(token: Token): SemanticToken["kind"] {
  if (token.kind === "operator") return "operator";
  if (token.kind === "line-reference") return "lineReference";
  if (token.kind === "equals") return "equalsResult";
  return "invalid";
}

function withDefinitionHead(
  roles: LineRoles,
  statement: Statement | null,
  tokens: Token[],
): LineRoles {
  if (statement !== null && statement.type !== "expression") return roles;
  const head = definitionRoles(tokens);
  return head.size === 0 ? roles : new Map([...roles, ...head]);
}

function definitionRoles(tokens: Token[]): LineRoles {
  const roles: MutableRoles = new Map();
  const [name, next] = tokens;
  if (name?.kind !== "identifier" || isAggregateWord(name.text)) return roles;
  if (next?.kind === "equals") {
    roles.set(name.offset, "variableDefinition");
    roles.set(next.offset, "equalsBinding");
    return roles;
  }
  if (next?.kind !== "left-paren") return roles;
  const parameters = new Set<string>();
  let index = 2;
  while (tokens[index]?.kind === "identifier") {
    parameters.add(tokens[index]!.text);
    index += tokens[index + 1]?.kind === "comma" ? 2 : 1;
    if (tokens[index - 1]?.kind !== "comma") break;
  }
  const close = tokens[index];
  const equals = tokens[index + 1];
  if (close?.kind !== "right-paren" || equals?.kind !== "equals") return roles;
  roles.set(name.offset, "functionDefinition");
  roles.set(equals.offset, "equalsBinding");
  for (const token of tokens)
    if (token.kind === "identifier" && token !== name && parameters.has(token.text))
      roles.set(token.offset, "parameter");
  return roles;
}

type LineRoles = ReadonlyMap<number, SemanticToken["kind"]>;
const NO_ROLES: LineRoles = new Map();

function statementComputes(statement: Statement): boolean {
  if (statement.type !== "expression") return true;
  if (statement.forceResult !== undefined) return true;
  return statement.expression.type !== "number" && statement.expression.type !== "word";
}

function isReservedOperand(slot: WordSlot): boolean {
  return isAggregateWord(slot.text);
}

type MutableRoles = Map<number, SemanticToken["kind"]>;
const NO_PARAMETERS: ReadonlySet<string> = new Set();

function collectExpressionRoles(
  expression: Expression,
  parameters: ReadonlySet<string>,
  roles: MutableRoles,
): void {
  if (expression.type === "word") {
    if (parameters.has(expression.text)) roles.set(expression.from, "parameter");
    else if (!isReservedOperand(expression)) roles.set(expression.from, "variableReference");
    return;
  }
  if (expression.type === "call") {
    roles.set(expression.callee.from, "functionCall");
    for (const argument of expression.arguments)
      collectExpressionRoles(argument, parameters, roles);
    return;
  }
  if (expression.type === "percent" || expression.type === "unary")
    collectExpressionRoles(expression.operand, parameters, roles);
  else if (expression.type === "binary") {
    collectExpressionRoles(expression.left, parameters, roles);
    collectExpressionRoles(expression.right, parameters, roles);
  }
}

function lineRoles(statement: Statement | null): LineRoles {
  if (statement === null || !statementComputes(statement)) return NO_ROLES;
  const roles: MutableRoles = new Map();
  if (statement.type === "expression") {
    for (const word of statement.prose ?? [])
      if (!isReservedOperand(word)) roles.set(word.from, "islandProse");
    if (statement.forceResult !== undefined) roles.set(statement.forceResult.from, "equalsResult");
    collectExpressionRoles(statement.expression, NO_PARAMETERS, roles);
    return roles;
  }
  roles.set(statement.equals.from, "equalsBinding");
  if (statement.type === "binding") {
    roles.set(statement.name.from, "variableDefinition");
    collectExpressionRoles(statement.expression, NO_PARAMETERS, roles);
    return roles;
  }
  roles.set(statement.name.from, "functionDefinition");
  const parameters = new Set(statement.parameters.map((parameter) => parameter.text));
  for (const parameter of statement.parameters) roles.set(parameter.from, "parameter");
  collectExpressionRoles(statement.body, parameters, roles);
  return roles;
}

function classifyToken(
  token: Token,
  tokens: Token[],
  index: number,
  isOperatorWord: boolean,
  roles: LineRoles,
): SemanticToken["kind"] {
  const previous = tokens[index - 1];
  const next = tokens[index + 1];
  if (token.kind === "number") return "number";
  if (token.kind === "line-reference") return "lineReference";
  const role = roles.get(token.offset);
  if (role !== undefined) return role;
  if (token.kind === "equals") return "equalsResult";
  if (token.kind === "operator") return "operator";
  if (token.kind === "percent") return "percent";
  if (isOperatorWord) return "operatorWord";
  if (token.kind === "left-paren" || token.kind === "right-paren") return "paren";
  if (token.kind === "comma") return "comma";
  if (token.kind === "colon") return "colon";
  if (token.kind === "unknown") return "unknown";
  if (
    (token.kind === "identifier" || token.kind === "word-operator") &&
    next?.kind === "left-paren"
  )
    return "functionCall";
  if (token.kind === "identifier" && isAggregateWord(token.text)) return "aggregate";
  const variablePosition =
    previous?.kind === "operator" ||
    previous?.kind === "equals" ||
    previous?.kind === "left-paren" ||
    previous?.kind === "comma" ||
    next?.kind === "operator" ||
    next?.kind === "equals" ||
    next?.kind === "percent";
  if (token.kind === "identifier" && variablePosition) return "variableReference";
  return "prose";
}

function semanticTokensFor(source: string): readonly SemanticToken[] {
  const { tree, label, operatorWords, rewritten } = parseLineCached(source);
  if (tree.name === "Line" && tree.kind === "blank") return EMPTY_TOKENS;
  if (tree.name === "Line" && tree.kind === "silenced") return wholeLine(source, "silenced");
  if (label !== undefined) {
    const { name, prefixLength } = label;
    return [
      { from: 0, to: name.length, kind: "label" },
      { from: name.length, to: name.length + 1, kind: "labelSeparator" },
      ...semanticTokensFor(source.slice(prefixLength)).map((token) => ({
        ...token,
        from: token.from + prefixLength,
        to: token.to + prefixLength,
      })),
    ];
  }
  if (tree.name === "InvalidLine") return invalidLineKeepingLayoutMarks(source);
  const tokens = (rewritten ? tokenize(source) : tree.tokens).slice(0, -1);
  const operatorRanges = displayedOperatorWords(operatorWords, tokens);
  const roles = withDefinitionHead(lineRoles(tree.statement), tree.statement, tokens);
  let wordIndex = 0;
  return tokens.map((token, index) => {
    const { from, to } = rangeOf(token);
    while ((operatorRanges[wordIndex]?.to ?? Infinity) <= from) wordIndex += 1;
    const word = operatorRanges[wordIndex];
    const isOperatorWord = word !== undefined && word.from <= from && to <= word.to;
    return { from, to, kind: classifyToken(token, tokens, index, isOperatorWord, roles) };
  });
}

const CACHE_LIMIT = 4096;

type Memoized<T> = ((source: string) => T) & { clear(): void };

function memoizeBySource<T>(compute: (source: string) => T): Memoized<T> {
  const cache = new Map<string, T>();
  const memoized = (source: string): T => {
    const hit = cache.get(source);
    if (hit !== undefined) return hit;
    const value = compute(source);
    if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
    cache.set(source, value);
    return value;
  };
  return Object.assign(memoized, { clear: () => cache.clear() });
}

const parseLineCached = memoizeBySource(parseLineData);
const semanticTokensCached = memoizeBySource(semanticTokensFor);

export function parseLine(source: string): LineTree {
  return parseLineCached(source).tree;
}

/** Ranges stay inside the Line, come in offset order, and are never empty. CodeMirror rejects an empty mark decoration. Callers share the result. Do not change it. */
export function semanticTokens(source: string): readonly SemanticToken[] {
  return semanticTokensCached(source);
}

export function clearLineCaches(): void {
  parseLineCached.clear();
  semanticTokensCached.clear();
}
