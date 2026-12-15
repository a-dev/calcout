import { decimal } from "./expression-runtime";
import { PRECISION, type Decimal } from "./math";

const CHUNK_DIGITS = 7;
const BASE = 10_000_000n;

type Chunk = { index: number; value: bigint };
type ChunkRange = { first: number; last: number; value: bigint };

function coefficients(values: Decimal[]): Chunk[] {
  const chunks = new Map<number, bigint>();
  for (const value of values) {
    if (value.isZero()) continue;
    const text = value.abs().toExponential();
    const separator = text.indexOf("e");
    const digits = text.slice(0, separator).replace(".", "");
    const exponent = Number(text.slice(separator + 1)) - digits.length + 1;
    const index = Math.floor(exponent / CHUNK_DIGITS);
    const coefficient = BigInt(digits) * 10n ** BigInt(exponent - index * CHUNK_DIGITS);
    const signed = value.isNegative() ? -coefficient : coefficient;
    chunks.set(index, (chunks.get(index) ?? 0n) + signed);
  }
  return [...chunks].sort(([a], [b]) => a - b).map(([index, value]) => ({ index, value }));
}

function signedDigits(chunks: Chunk[]): Chunk[] {
  const digits: Chunk[] = [];
  let carry = 0n;
  let index = 0;

  function append(value: bigint) {
    const digit = value % BASE;
    if (digit !== 0n) digits.push({ index, value: digit });
    carry = value / BASE;
    index++;
  }

  for (const chunk of chunks) {
    while (carry !== 0n && index < chunk.index) append(carry);
    index = chunk.index;
    append(chunk.value + carry);
  }
  while (carry !== 0n) append(carry);
  return digits;
}

function magnitude(digits: Chunk[], sign: bigint): ChunkRange[] {
  const ranges: ChunkRange[] = [];
  let borrow = 0n;
  let next = digits[0]?.index ?? 0;

  for (const { index, value } of digits) {
    if (borrow < 0n && index > next)
      ranges.push({ first: next, last: index - 1, value: BASE - 1n });
    const adjusted = value * sign + borrow;
    const digit = (adjusted + BASE) % BASE;
    if (digit !== 0n) ranges.push({ first: index, last: index, value: digit });
    borrow = adjusted < 0n ? -1n : 0n;
    next = index + 1;
  }
  return ranges;
}

export function aggregateDecimal(values: Decimal[], divisor: number): Decimal {
  const special = values.filter((value) => !value.isFinite());
  if (special.length > 0) {
    const first = special[0]!;
    return special.every((value) => value.eq(first)) ? first : decimal("NaN");
  }

  const digits = signedDigits(coefficients(values));
  const highest = digits.at(-1);
  if (highest === undefined) return decimal("0");

  const negative = highest.value < 0n;
  const ranges = magnitude(digits, negative ? -1n : 1n);
  const top = ranges.at(-1)!.last;
  const width = Math.ceil((PRECISION + String(divisor).length + 2) / CHUNK_DIGITS) + 1;
  const bottom = top - width + 1;
  const window = Array<string>(width).fill("0000000");
  for (const { first, last, value } of ranges) {
    for (let index = Math.max(first, bottom); index <= last; index++) {
      window[top - index] = value.toString().padStart(CHUNK_DIGITS, "0");
    }
  }
  const sticky = ranges[0]!.first < bottom;
  const prefix = negative ? "-" : "";
  const normalized = decimal(
    `${prefix}${window[0]}.${window.slice(1).join("")}${sticky ? "1" : ""}`,
  );
  const rounded = normalized.div(divisor).toExponential();
  const separator = rounded.indexOf("e");
  const exponent = Number(rounded.slice(separator + 1)) + top * CHUNK_DIGITS;
  return decimal(`${rounded.slice(0, separator)}e${exponent}`);
}
