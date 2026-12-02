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

  it("should give a code point, its upper case and its lower case the same fold", () => {
    // Every Unicode scalar value; this is the property the blocklist relies on
    const inconsistent: string[] = [];
    for (let codePoint = 0; codePoint <= 0x10ffff; codePoint++) {
      if (codePoint >= 0xd800 && codePoint <= 0xdfff) continue; // surrogates
      const symbol = String.fromCodePoint(codePoint);
      const folded = caseFold(symbol);
      if (
        caseFold(symbol.toUpperCase()) !== folded ||
        caseFold(symbol.toLowerCase()) !== folded ||
        caseFold(folded) !== folded
      ) {
        inconsistent.push(`U+${codePoint.toString(16).toUpperCase()}`);
      }
    }
    expect(inconsistent).toEqual([]);
  });
});
