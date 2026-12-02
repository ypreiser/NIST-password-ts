// src/utils/caseFold.ts

// Upper-case then lower-case every code point on its own (no context rules)
const foldOnce = (value: string): string => {
  let folded = "";
  for (const symbol of value) {
    for (const upper of symbol.toUpperCase()) {
      folded += upper.toLowerCase();
    }
  }
  return folded;
};

// Dotless "ı" (U+0131). Its upper case is "I", but Unicode default case folding
// keeps "ı" distinct from "i": it is a different letter, not a case variant.
const DOTLESS_I = "\u0131";

// Repeat until stable: "ẞ" needs two rounds ("ẞ" -> "ß" -> "ss")
const foldSymbol = (symbol: string): string => {
  if (symbol === DOTLESS_I) return symbol;
  let current = symbol;
  for (let round = 0; round < 4; round++) {
    const next = foldOnce(current);
    if (next === current) break;
    current = next;
  }
  return current;
};

const ASCII_ONLY = /^[\x00-\x7f]*$/;

/**
 * Unicode default case folding for caseless comparison (not for display).
 *
 * `String.prototype.toLowerCase` is not suitable on its own: it is
 * context-sensitive (Greek capital sigma becomes "ς" at the end of a word and
 * "σ" elsewhere) and it keeps apart symbols that are case variants of each
 * other ("ß", "ẞ" and "SS"). JavaScript has no built-in case folding and this
 * package has no dependencies, so the fold is derived from the built-in full
 * case mappings: each code point is mapped on its own until the result is
 * stable, with dotless "ı" kept distinct from "i", then NFC-normalized.
 *
 * The test suite checks the result against the runtime's own Unicode
 * case-folding data (the `iu` regular expression flags) for every cased code
 * point: two code points fold alike here exactly when Unicode simple case
 * folding equates them. Full foldings that expand ("ß" -> "ss") go beyond that.
 */
export function caseFold(value: string): string {
  if (ASCII_ONLY.test(value)) return value.toLowerCase();
  let folded = "";
  for (const symbol of value.normalize("NFC")) {
    folded += symbol <= "\x7f" ? symbol.toLowerCase() : foldSymbol(symbol);
  }
  return folded.normalize("NFC");
}
