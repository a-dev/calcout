import type { EvaluationFixture } from "./types";

export const bindingsAndFunctionsFixtures: EvaluationFixture[] = [
  {
    name: "inherited object names are prose until defined as Variables",
    source:
      "hasOwnProperty\n__proto__\n2 + 2\nhasOwnProperty = 3\n__proto__ = 5\nhasOwnProperty + __proto__",
    expected: { results: [null, null, "4", null, null, "8"] },
  },
  {
    name: "bindings and functions resolve in one top-down pass",
    source: "x = 0.1\ny = 0.2\nx + y\nf(a, b) = a * b + 0.1\nf(x, y)\npi = 3\npi + 1",
    expected: { results: [null, null, "0.3", null, "0.12", null, "4"] },
  },
  {
    name: "assignment is only a binding for a single identifier",
    source: "2 + 2 = 4\nmin\nmin(3, 5)",
    expected: { results: ["4", null, "3"] },
  },
  {
    name: "a definition shows a Result only when it worked something out",
    source: "x = 5\ny = x * 2\nRent: 1200\nTax: Rent * 8.25%\ny\napples",
    expected: { results: [null, "10", null, "99", "10", null] },
  },
];
