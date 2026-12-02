// src/tests/utils/caseFold.test.ts
import { describe, it, expect } from "vitest";
import { caseFold } from "../../utils/caseFold";

describe("caseFold", () => {
  it("should lower-case ASCII", () => {
    expect(caseFold("PassWord123!")).toBe("password123!");
    expect(caseFold("")).toBe("");
  });

  it("should fold Greek sigma the same in every position", () => {
    expect(caseFold("ΟΔΟΣ")).toBe(caseFold("οδος"));
    expect(caseFold("ΟΔΟΣ")).toBe(caseFold("οδοσ"));
    expect(caseFold("ΟΔΟΣΑΒΓ").startsWith(caseFold("ΟΔΟΣ"))).toBe(true);
  });

  it("should fold every form of sharp S alike", () => {
    expect(caseFold("ß")).toBe("ss");
    expect(caseFold("ẞ")).toBe("ss"); // U+1E9E needs more than one mapping round
    expect(caseFold("SS")).toBe("ss");
    expect(caseFold("STRAẞE")).toBe(caseFold("straße"));
  });

  it("should treat canonically equivalent strings alike", () => {
    expect(caseFold("CAFÉ")).toBe(caseFold("café"));
  });

  it("should keep dotless i distinct from i, as Unicode default case folding does", () => {
    expect(caseFold("ı")).toBe("ı");
    expect(caseFold("ı")).not.toBe(caseFold("i"));
    expect(caseFold("ı")).not.toBe(caseFold("I"));
    expect(caseFold("I")).toBe("i");
    // Dotted capital I folds to "i" + combining dot above, also distinct from "i"
    expect(caseFold("İ")).toBe("i\u0307");
    expect(caseFold("kızıl")).not.toBe(caseFold("kizil"));
  });

  // Every Unicode scalar value that has a case variant, with its variants
  const casedCodePoints = (): Array<[string, string[]]> => {
    const cased: Array<[string, string[]]> = [];
    for (let codePoint = 0; codePoint <= 0x10ffff; codePoint++) {
      if (codePoint >= 0xd800 && codePoint <= 0xdfff) continue; // surrogates
      const symbol = String.fromCodePoint(codePoint);
      const variants = new Set([symbol.toUpperCase(), symbol.toLowerCase()]);
      variants.delete(symbol);
      if (variants.size > 0) cased.push([symbol, [...variants]]);
    }
    return cased;
  };

  it("should agree with the runtime's Unicode simple case folding for every cased code point", () => {
    // The "iu" regular expression flags compare using Unicode's CaseFolding
    // data (simple foldings), which makes the runtime an independent reference.
    const unicodeEquates = (a: string, b: string) =>
      new RegExp(`^\\u{${a.codePointAt(0)!.toString(16)}}$`, "iu").test(b);
    const label = (value: string) =>
      [...value].map((c) => `U+${c.codePointAt(0)!.toString(16).toUpperCase()}`).join(" ");

    const cased = casedCodePoints();
    expect(cased.length).toBeGreaterThan(2500);

    const disagreements: string[] = [];
    for (const [symbol, variants] of cased) {
      for (const variant of variants) {
        if ([...variant].length !== 1) continue; // simple folding is 1:1 only
        const foldsAlike = caseFold(symbol) === caseFold(variant);
        if (foldsAlike !== unicodeEquates(symbol, variant)) {
          disagreements.push(`${label(symbol)} vs ${label(variant)}`);
        }
      }
    }
    expect(disagreements).toEqual([]);
  });

  it("should be idempotent for every code point", () => {
    const unstable: number[] = [];
    for (let codePoint = 0; codePoint <= 0x10ffff; codePoint++) {
      if (codePoint >= 0xd800 && codePoint <= 0xdfff) continue;
      const folded = caseFold(String.fromCodePoint(codePoint));
      if (caseFold(folded) !== folded) unstable.push(codePoint);
    }
    expect(unstable).toEqual([]);
  });
});
