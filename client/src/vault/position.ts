/**
 * Fractional positions: strings that sort between any two others. Moving an item only changes
 * that item's position, so a move can never disturb its neighbours (the old drag-and-drop bug).
 * Positions never end in "0", which keeps a gap available between any two of them.
 */

const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const BASE = DIGITS.length;

const at = (s: string, i: number): number => DIGITS.indexOf(s[i] ?? "0");

function midpoint(a: string, b: string | null): string {
  if (b !== null) {
    let n = 0;
    while (n < b.length && (a[n] ?? "0") === b[n]) {
      n++;
    }
    if (n > 0) {
      return b.slice(0, n) + midpoint(a.slice(n), b.slice(n));
    }
  }
  const lo = a ? at(a, 0) : 0;
  const hi = b !== null ? at(b, 0) : BASE;
  if (hi - lo > 1) {
    return DIGITS[(lo + hi) >> 1]!;
  }
  if (b !== null && b.length > 1) {
    return b.slice(0, 1);
  }
  return DIGITS[lo]! + midpoint(a.slice(1), null);
}

/** A position strictly between a and b. Either may be null for "start" or "end". */
export function positionBetween(a: string | null, b: string | null): string {
  if (a !== null && b !== null && a >= b) {
    throw new Error(`positionBetween: ${a} is not before ${b}`);
  }
  return midpoint(a ?? "", b);
}

/** Positions for n items appended after `after`, evenly spread so they stay short. */
export function positionsAfter(after: string | null, n: number): string[] {
  if (n === 0) {
    return [];
  }
  const prefix = positionBetween(after, null);
  if (n === 1) {
    return [prefix];
  }
  // prefix itself is the first; the rest are prefix + an evenly spaced fixed-width suffix.
  let width = 1;
  while (BASE ** width < n * 2) {
    width++;
  }
  const out = [prefix];
  const span = BASE ** width;
  for (let i = 1; i < n; i++) {
    let value = Math.floor((i * span) / n);
    let suffix = "";
    for (let d = 0; d < width; d++) {
      suffix = DIGITS[value % BASE]! + suffix;
      value = Math.floor(value / BASE);
    }
    out.push(prefix + suffix.replace(/0+$/, ""));
  }
  return out;
}
