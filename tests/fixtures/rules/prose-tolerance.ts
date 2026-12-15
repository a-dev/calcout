import type { EvaluationFixture } from "./types";

export const proseToleranceFixtures: EvaluationFixture[] = [
  {
    name: "the last complete mathematical island wins after prose breaks a span",
    source: "First 2 + 3 then 4 * 5\nBought 3 apples\n2 apples + 3",
    expected: { results: ["20", null, null] },
  },
  {
    name: "operator words resolve only as operators and include the accepted cost",
    source:
      "3 coffees at 4.50\n20% of 80\n100 divided by 4\n9 per 3\n1 plus 2\n5 minus 2\n3 times 4\nat\nflight 447 at gate 12",
    expected: { results: ["13.5", "16", "25", "3", "3", "3", "12", null, "5364"] },
  },
  {
    name: "Label Lines implement the complete colon-hazard table",
    source:
      "Rent: 1200\nMeeting at 14:45\n14:45\n3:2 ratio\nhttps://example.com\nTODO: buy milk\nNote: 5\nRent + Note\nMeeting + 0",
    expected: {
      results: [null, null, null, null, null, null, null, "1205", null],
      diagnostics: [{ message: "Unknown name: Meeting", line: 8, kind: "unknown-name" }],
    },
  },
  {
    name: "Aggregate Lines skip directly-adjacent blanks, cross prose, and stop at a real gap",
    source: "One: 1\na note between values\nTwo: 2\n\n\ntotal\n\n3 + 0\n\n4 + 0\ntotal",
    expected: { results: [null, null, null, null, null, "3", null, "3", null, "4", "4"] },
  },
  {
    name: "Aggregate Lines support every operation, labels, and display-independent values",
    source:
      "One: 1\nTwo: 2\nSubtotal: total\nSubtotal + 1\n\n4 + 0\n6 + 0\naverage\n\n4 + 0\n6 + 0\ncount",
    displaySettings: { moneyMode: true },
    expected: {
      results: [
        null,
        null,
        "3.00",
        "4.00",
        null,
        "4.00",
        "6.00",
        "5.00",
        null,
        "4.00",
        "6.00",
        "2.00",
      ],
    },
  },
  {
    name: "Aggregate words are reserved and silencing is the escape hatch",
    source: "total = 5\n1 + 0\ntotal\n# flight 447 at gate 12\n# TODO: 3\n1 + 0\n# ignored\ntotal",
    expected: { results: ["5", "1", "6", null, null, "1", null, null] },
  },
  {
    name: "the V2 unit slot stays empty and a sigil with no position is not a reference",
    source: "min\n30 min\n@line-a\nx = 1\nx + 1",
    expected: { results: [null, null, null, null, "2"] },
  },
  {
    name: "a line reference reads the Line's value, not its displayed Result",
    source: "Rent: 1200\n@1 + 100\nx = 5\n@3\n@2 / 2",
    expected: { results: [null, "1300", null, "5", "650"] },
  },
  {
    name: "a reference the single top-down pass cannot reach yields no Result",
    source: "@2\n5 + 5\n@4\n@0\n@99",
    expected: {
      results: [null, "10", null, null, null],
      diagnostics: [
        { message: "Unknown line: @2", line: 0, kind: "unknown-line" },
        { message: "Unknown line: @4", line: 2, kind: "unknown-line" },
        { message: "Unknown line: @0", line: 3, kind: "unknown-line" },
        { message: "Unknown line: @99", line: 4, kind: "unknown-line" },
      ],
    },
  },
  {
    name: "a reference is a value, so it joins a run and an operator word takes it",
    source: "Coffee: 4.50\n@1 * 3\ntotal\n\nbase: 4.50\n3 coffees at @5",
    expected: { results: [null, "13.5", "18", null, null, "13.5"] },
  },
];
