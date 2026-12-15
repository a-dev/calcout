import type { EvaluationFixture } from "@/shared/engine";

export const HELP_EXAMPLES = {
  lunch: {
    name: "Split lunch with a tip",
    source: "Lunch: 40\nTip: 15% of Lunch\n(Lunch + Tip) / 2",
    expected: { results: [null, "6", "23"] },
  },
  arithmetic: {
    name: "A Line with math shows a Result",
    source: "2 + 2",
    expected: { results: ["4"] },
  },
  quietDefinitions: {
    name: "Quiet Lines hold values without repeating them as Results",
    source: "x = 5\nRent: 1200\nx = 2 + 3\nx\napples\ntotal",
    expected: { results: [null, null, "5", "5", null, "1215"] },
  },
  numberInput: {
    name: "Numbers use a decimal point and no commas",
    source: "1234.56 + 0\n1,234.56",
    expected: {
      results: ["1234.56", null],
      diagnostics: [{ message: "Expected end", line: 1 }],
    },
  },
  forcedResult: {
    name: "A trailing equals sign shows the value after it",
    source: "2 + 2 = 4\n2 + 2 = 9",
    expected: { results: ["4", "9"] },
  },
  variables: {
    name: "How a new definition changes later Results",
    source: "before\nbefore = 2\nbefore + 1\nbefore = 10\nbefore + 1",
    expected: { results: [null, null, "3", null, "11"] },
  },
  labelHazards: {
    name: "Which colons define Variables?",
    source:
      "Rent: 1200\nMeeting at 14:45\n14:45\n3:2 ratio\nhttps://example.com\nTODO: buy milk\nNote: 5\nRent + Note",
    expected: { results: [null, null, null, null, null, null, null, "1205"] },
  },
  aggregateRun: {
    name: "An Aggregate Line skips prose and trailing blanks, and stops at a blank Line between values",
    source: "One: 1\na note between values\nTwo: 2\n\n\ntotal\n\n3 + 0\n\n4 + 0\ntotal",
    expected: { results: [null, null, null, null, null, "3", null, "3", null, "4", "4"] },
  },
  aggregateKinds: {
    name: "The four Aggregate Lines, including two that define Variables",
    source:
      "One: 1\nTwo: 2\nSubtotal: total\n\n4 + 0\n6 + 0\nmean = average\n\n4 + 0\n6 + 0\ncount\n\n4 + 0\n6 + 0\nsum",
    expected: {
      results: [null, null, "3", null, "4", "6", "5", null, "4", "6", "2", null, "4", "6", "10"],
    },
  },
  aggregateOrder: {
    name: "Large values cancel in any order",
    source: "1 + 0\n-1e80 + 0\n1e80 + 0\ntotal",
    expected: { results: ["1", "-1e+80", "1e+80", "1"] },
  },
  sumTwoWays: {
    name: "sum as a built-in function and as an Aggregate Line",
    source: "sum(1, 2)\n3 + 0\n4 + 0\nsum",
    expected: { results: ["3", "3", "4", "10"] },
  },
  silencing: {
    name: "A Silenced Line shows no Result and ends an Aggregate run",
    source: "1 + 0\n# old estimate 999\n2 + 0\ntotal",
    expected: { results: ["1", null, "2", "2"] },
  },
  lineReference: {
    name: "A Line reference reads a Quiet Line's value",
    source: "Rent: 1200\n@1 + 100\n@1",
    expected: { results: [null, "1300", "1200"] },
  },
  invalidReference: {
    name: "References to a later or missing Line produce no Result",
    source: "@2\n5 + 0\n@99",
    expected: {
      results: [null, "5", null],
      diagnostics: [
        { message: "Unknown line: @2", line: 0, kind: "unknown-line" },
        { message: "Unknown line: @99", line: 2, kind: "unknown-line" },
      ],
    },
  },
  operatorWords: {
    name: "Operator words evaluate inside prose in any letter case",
    source:
      "3 coffees at 4.50\n20% of 80\n100 divided by 4\n9 per 3\n1 plus 2\n5 minus 2\n3 times 4\n6 TIMES 7",
    expected: { results: ["13.5", "16", "25", "3", "3", "3", "12", "42"] },
  },
  percentages: {
    name: "Percentages and remainders",
    source: "100 + 3%\n100 - 3%\n20% of 80\n50 * 20%\n8%\nmod(8, 3)",
    expected: { results: ["103", "97", "16", "10", "8%", "2"] },
  },
  percentIsNotRemainder: {
    name: "The percent sign does not compute a remainder",
    source: "8 % 3",
    expected: {
      results: [null],
      diagnostics: [{ message: "Expected end", line: 0 }],
    },
  },
  userFunction: {
    name: "Defining and calling a User function",
    source: "priceWithTax(price, rate) = price + rate%\npriceWithTax(100, 8)",
    expected: { results: [null, "108"] },
  },
  recursiveFunction: {
    name: "Calcout refuses a recursive User function",
    source: "f(x) = f(x)",
    expected: {
      results: [null],
      diagnostics: [{ message: "Recursive function definitions are not supported", line: 0 }],
    },
  },
  precision: {
    name: "Fifteen-digit display precision and a 20-digit integer",
    source: "1 / 3\n2^64",
    expected: { results: ["0.333333333333333", "18446744073709551616"] },
  },
  invalidLine: {
    name: "An unfinished Line shows no Result",
    source: "2 +",
    expected: {
      results: [null],
      diagnostics: [{ message: "Expected a value, got end", line: 0 }],
    },
  },
  moneyMode: {
    name: "Money Mode rounds displayed Results while totals use full-precision values",
    source: "1.005 + 0\n1.005 + 0\ntotal",
    displaySettings: { moneyMode: true },
    expected: { results: ["1.01", "1.01", "2.01"] },
  },
  acceptedAt: {
    name: "Silencing prose that contains the operator word at",
    source: "flight 447 at gate 12\n# flight 447 at gate 12",
    expected: { results: ["5364", null] },
  },
  acceptedLabel: {
    name: "When TODO defines a Variable",
    source: "TODO: 3\nTODO + 1\nTODO: buy milk\n# TODO: 3",
    expected: { results: [null, "4", null, null] },
  },
  unsupportedRandom: {
    name: "Calls to random and randomInt produce no Result",
    source: "random()\nrandomInt(1, 2)",
    expected: {
      results: [null, null],
      diagnostics: [
        { message: "Unknown function: random", line: 0 },
        { message: "Unknown function: randomInt", line: 1 },
      ],
    },
  },
  infinityAndNan: {
    name: "Division by zero produces Infinity or NaN",
    source: "1 / 0\n0 / 0",
    expected: { results: ["Infinity", "NaN"] },
  },

  builtinSqrt: builtin("square root", "sqrt(9)", "3"),
  builtinCbrt: builtin("cube root", "cbrt(27)", "3"),
  builtinNthRoot: builtin("nth root", "nthRoot(16, 4)", "2"),
  builtinAbs: builtin("absolute value", "abs(-5)", "5"),
  builtinSign: builtin("number sign", "sign(-8)", "-1"),
  builtinRound: builtin("nearest integer", "round(2.6)", "3"),
  builtinCeil: builtin("round upward", "ceil(2.1)", "3"),
  builtinFloor: builtin("round downward", "floor(2.9)", "2"),
  builtinFix: builtin("round toward zero", "fix(-2.9)", "-2"),
  builtinMin: builtin("minimum", "min(3, 1, 2)", "1"),
  builtinMax: builtin("maximum", "max(3, 1, 2)", "3"),
  builtinSum: builtin("sum", "sum(1, 2, 3)", "6"),
  builtinMean: builtin("mean", "mean(2, 4, 6)", "4"),
  builtinMedian: builtin("median", "median(9, 1, 5)", "5"),
  builtinHypot: builtin("hypotenuse", "hypot(3, 4)", "5"),
  builtinGcd: builtin("greatest common divisor", "gcd(18, 24)", "6"),
  builtinLcm: builtin("least common multiple", "lcm(6, 8)", "24"),
  builtinExp: builtin("natural exponential", "exp(1)", "2.71828182845905"),
  builtinLog: builtin("logarithm", "log(100, 10)", "2"),
  builtinLog10: builtin("base-10 logarithm", "log10(1000)", "3"),
  builtinLog2: builtin("base-2 logarithm", "log2(8)", "3"),
  builtinSin: builtin("sine", "sin(0)", "0"),
  builtinCos: builtin("cosine", "cos(0)", "1"),
  builtinTan: builtin("tangent", "tan(0)", "0"),
  builtinAsin: builtin("inverse sine", "asin(0)", "0"),
  builtinAcos: builtin("inverse cosine", "acos(1)", "0"),
  builtinAtan: builtin("inverse tangent", "atan(1)", "0.785398163397448"),
  builtinAtan2: builtin("two-argument inverse tangent", "atan2(1, 1)", "0.785398163397448"),
  builtinSinh: builtin("hyperbolic sine", "sinh(0)", "0"),
  builtinCosh: builtin("hyperbolic cosine", "cosh(0)", "1"),
  builtinTanh: builtin("hyperbolic tangent", "tanh(0)", "0"),
  builtinSec: builtin("secant", "sec(0)", "1"),
  builtinCsc: builtin("cosecant", "csc(1)", "1.18839510577812"),
  builtinCot: builtin("cotangent", "cot(1)", "0.642092615934331"),
  builtinFactorial: builtin("factorial", "factorial(5)", "120"),
  builtinGamma: builtin("gamma", "gamma(5)", "24"),
  builtinMod: builtin("remainder", "mod(8, 3)", "2"),
} satisfies Record<string, EvaluationFixture>;

function builtin(name: string, source: string, result: string): EvaluationFixture {
  return { name: `built-in ${name}`, source, expected: { results: [result] } };
}

export const HELP_FIXTURES: EvaluationFixture[] = Object.values(HELP_EXAMPLES);

export type BuiltinDocumentation = {
  group: string;
  name: string;
  signature: string;
  description: string;
  example: EvaluationFixture;
};

export const BUILTIN_DOCUMENTATION: BuiltinDocumentation[] = [
  entry("Roots and powers", "sqrt", "sqrt(value)", "Square root.", "builtinSqrt"),
  entry("Roots and powers", "cbrt", "cbrt(value)", "Cube root.", "builtinCbrt"),
  entry(
    "Roots and powers",
    "nthRoot",
    "nthRoot(value, root)",
    "Nth root of value.",
    "builtinNthRoot",
  ),
  entry("Roots and powers", "abs", "abs(value)", "Absolute value.", "builtinAbs"),
  entry(
    "Roots and powers",
    "sign",
    "sign(value)",
    "-1, 0, or 1 based on the sign of value.",
    "builtinSign",
  ),
  entry("Rounding", "round", "round(value)", "Nearest integer.", "builtinRound"),
  entry(
    "Rounding",
    "ceil",
    "ceil(value)",
    "Smallest integer greater than or equal to value.",
    "builtinCeil",
  ),
  entry(
    "Rounding",
    "floor",
    "floor(value)",
    "Largest integer less than or equal to value.",
    "builtinFloor",
  ),
  entry("Rounding", "fix", "fix(value)", "Integer part, rounded toward zero.", "builtinFix"),
  entry("Comparison and statistics", "min", "min(values…)", "Smallest argument.", "builtinMin"),
  entry("Comparison and statistics", "max", "max(values…)", "Largest argument.", "builtinMax"),
  entry("Comparison and statistics", "sum", "sum(values…)", "Sum of all arguments.", "builtinSum"),
  entry("Comparison and statistics", "mean", "mean(values…)", "Arithmetic mean.", "builtinMean"),
  entry(
    "Comparison and statistics",
    "median",
    "median(values…)",
    "Middle value after sorting, or the mean of the two middle values.",
    "builtinMedian",
  ),
  entry(
    "Comparison and statistics",
    "hypot",
    "hypot(values…)",
    "Square root of the sum of squares.",
    "builtinHypot",
  ),
  entry("Number theory", "gcd", "gcd(a, b)", "Greatest common divisor.", "builtinGcd"),
  entry("Number theory", "lcm", "lcm(a, b)", "Least common multiple.", "builtinLcm"),
  entry(
    "Number theory",
    "factorial",
    "factorial(integer)",
    "Factorial of a non-negative integer.",
    "builtinFactorial",
  ),
  entry("Number theory", "gamma", "gamma(integer)", "Gamma function for integers.", "builtinGamma"),
  entry("Logarithms", "exp", "exp(value)", "e raised to value.", "builtinExp"),
  entry(
    "Logarithms",
    "log",
    "log(value[, base])",
    "Natural logarithm, or logarithm in the given base.",
    "builtinLog",
  ),
  entry("Logarithms", "log10", "log10(value)", "Base-10 logarithm.", "builtinLog10"),
  entry("Logarithms", "log2", "log2(value)", "Base-2 logarithm.", "builtinLog2"),
  entry("Trigonometry", "sin", "sin(radians)", "Sine.", "builtinSin"),
  entry("Trigonometry", "cos", "cos(radians)", "Cosine.", "builtinCos"),
  entry("Trigonometry", "tan", "tan(radians)", "Tangent.", "builtinTan"),
  entry("Trigonometry", "asin", "asin(value)", "Inverse sine in radians.", "builtinAsin"),
  entry("Trigonometry", "acos", "acos(value)", "Inverse cosine in radians.", "builtinAcos"),
  entry("Trigonometry", "atan", "atan(value)", "Inverse tangent in radians.", "builtinAtan"),
  entry(
    "Trigonometry",
    "atan2",
    "atan2(y, x)",
    "Two-argument inverse tangent in radians.",
    "builtinAtan2",
  ),
  entry("Trigonometry", "sec", "sec(radians)", "Secant.", "builtinSec"),
  entry("Trigonometry", "csc", "csc(radians)", "Cosecant.", "builtinCsc"),
  entry("Trigonometry", "cot", "cot(radians)", "Cotangent.", "builtinCot"),
  entry("Hyperbolic functions", "sinh", "sinh(value)", "Hyperbolic sine.", "builtinSinh"),
  entry("Hyperbolic functions", "cosh", "cosh(value)", "Hyperbolic cosine.", "builtinCosh"),
  entry("Hyperbolic functions", "tanh", "tanh(value)", "Hyperbolic tangent.", "builtinTanh"),
  entry("Remainder", "mod", "mod(a, b)", "Remainder after dividing a by b.", "builtinMod"),
];

type ExampleKey = keyof typeof HELP_EXAMPLES;

function entry(
  group: string,
  name: string,
  signature: string,
  description: string,
  example: ExampleKey,
): BuiltinDocumentation {
  return { group, name, signature, description, example: HELP_EXAMPLES[example] };
}
