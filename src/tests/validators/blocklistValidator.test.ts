// nist-password-validator\src\tests\validators\blocklistValidator.test.ts
import { describe, it, expect, vi } from "vitest";
import { blocklistValidator } from "../../validators/blocklistValidator";
import * as levenshteinModule from "../../utils/levenshteinDistance";

describe("blocklistValidator", () => {
  // Test setup
  const standardBlocklist = ["password", "123456", "qwerty"];

  describe("Happy Path", () => {
    it("should accept valid passwords not in blocklist", () => {
      const validPasswords = [
        "secureP@ssphrase123!",
        "ComplexP@ss2024",
        "UniqueStr0ng",
      ];

      validPasswords.forEach((password) => {
        const result = blocklistValidator(password, standardBlocklist);
        expect(result).toEqual({ isValid: true, errors: [] });
      });
    });

    it("should handle empty inputs gracefully", () => {
      const cases = [
        { password: "", blocklist: standardBlocklist },
        { password: "securepass", blocklist: [] },
        { password: "securepass", blocklist: [""] },
        { password: "securepass", blocklist: null },
        { password: "securepass", blocklist: undefined },
        { password: "securepass", blocklist: ["b"] },
      ];

      cases.forEach(({ password, blocklist }) => {
        const result = blocklistValidator(password, blocklist);
        expect(result).toEqual({ isValid: true, errors: [] });
      });
    });

    it("should respect custom distance calculator", () => {
      const customDistanceCalculator = (term: string) =>
        Math.floor(term.length / 6);
      const result = blocklistValidator("ComplexPass", ["Complete"], {
        customDistanceCalculator,
      });
      expect(result.isValid).toBe(true);
    });
  });

  describe("Sad Path", () => {
    describe("Basic Validation", () => {
      it("should reject passwords containing exact blocklist terms", () => {
        const cases = [
          {
            password: "mypassword123",
            blocklist: ["password"],
            expectedError: "password",
          },
          {
            password: "secure_pass",
            blocklist: ["secure_pass"],
            expectedError: "secure_pass",
          },
          {
            password: "mypassword😊",
            blocklist: ["password😊"],
            expectedError: "password😊",
          },
        ];

        cases.forEach(({ password, blocklist, expectedError }) => {
          const result = blocklistValidator(password, blocklist);
          expect(result.isValid).toBe(false);
          expect(result.errors).toContain(
            `Password contains a substring too similar to: "${expectedError}".`
          );
        });
      });

      it("should detect multiple violations with proper error limit", () => {
        const password = "mypassword123";
        const blocklist = ["password", "123", "myp"];

        // Test with default error limit (Infinity)
        const fullResult = blocklistValidator(password, blocklist);
        expect(fullResult.isValid).toBe(false);
        expect(fullResult.errors.length).toBe(3);

        // Test with custom error limit
        const limitedResult = blocklistValidator(password, blocklist, {
          errorLimit: 2,
        });
        expect(limitedResult.isValid).toBe(false);
        expect(limitedResult.errors.length).toBe(2);
      });
    });

    describe("Fuzzy Matching", () => {
      it("should detect similar passwords using fuzzy matching", () => {
        const cases = [
          { password: "password123", blocklist: ["password"] },
          { password: "mypassword", blocklist: ["password"] },
          { password: "p@ssword", blocklist: ["password"] },
        ];

        cases.forEach(({ password, blocklist }) => {
          const result = blocklistValidator(password, blocklist, {
            matchingSensitivity: 0.5, // Increase sensitivity for fuzzy matching
          });
          expect(result.isValid).toBe(false);
          expect(result.errors[0]).toContain("password");
        });
      });
    });

    describe("Whitespace Handling", () => {
      it("should handle whitespace according to options", () => {
        const password = "mypassword";
        const blocklistTerm = "   password   ";

        // With trimWhitespace enabled (default)
        const trimmedResult = blocklistValidator(password, [blocklistTerm], {
          trimWhitespace: true,
        });
        expect(trimmedResult.isValid).toBe(false);

        // With trimWhitespace disabled
        const untrimmedResult = blocklistValidator(password, [blocklistTerm], {
          trimWhitespace: false,
        });
        expect(untrimmedResult.isValid).toBe(true);
      });
    });
  });

  describe("Edge Cases", () => {
    it("should bypass fuzzy matching for short terms", () => {
      const levenshteinSpy = vi.spyOn(levenshteinModule, "containsWithinDistance");

      const password = "testab";
      const shortTerm = "ab";

      blocklistValidator(password, [shortTerm], {
        matchingSensitivity: 1,
      });

      expect(levenshteinSpy).not.toHaveBeenCalled();
    });

    it("should use fuzzy matching for longer terms", () => {
      const levenshteinSpy = vi.spyOn(levenshteinModule, "containsWithinDistance");

      const password = "testlongerterm";
      const longTerm = "longerterm";

      blocklistValidator(password, [longTerm], {
        matchingSensitivity: 0.25,
      });

      expect(levenshteinSpy).toHaveBeenCalled();
    });

    it("should handle UTF-8 characters properly", () => {
      const cases = [
        { password: "パスワード123", blocklist: ["パスワード"] },
        { password: "пароль123", blocklist: ["пароль"] },
        { password: "password🔑", blocklist: ["password🔑"] },
      ];

      cases.forEach(({ password, blocklist }) => {
        const result = blocklistValidator(password, blocklist);
        expect(result.isValid).toBe(false);
        expect(result.errors.length).toBe(1);
      });
    });

    it("should handle extremely long passwords and blocklist terms", () => {
      const longPassword = "a".repeat(1000);
      const longBlocklistTerm = "a".repeat(500);

      const result = blocklistValidator(longPassword, [longBlocklistTerm]);
      expect(result.isValid).toBe(false);
    });

    it("should handle special characters in blocklist terms", () => {
      const specialCharsBlocklist = ["pass!@#$%", "pass^&*()", "pass<>?{}"];

      specialCharsBlocklist.forEach((term) => {
        const result = blocklistValidator(term, [term]);
        expect(result.isValid).toBe(false);
        expect(result.errors[0]).toContain(term);
      });
    });
  });

  describe("Unicode offsets and normalization", () => {
    it("should detect a blocked term that follows characters outside the BMP", () => {
      // Each emoji is 1 code point but 2 UTF-16 units; the term must still be scanned
      const emojiPrefixed = "😀".repeat(12) + "password";
      expect(blocklistValidator(emojiPrefixed, ["password"])).toEqual({
        isValid: false,
        errors: ['Password contains a substring too similar to: "password".'],
      });
    });

    it("should detect a blocked term surrounded by emoji", () => {
      const result = blocklistValidator("🔑🔑🔑qwerty🔑🔑🔑", ["qwerty"]);
      expect(result.isValid).toBe(false);
    });

    it("should detect a blocked term made of astral characters", () => {
      const result = blocklistValidator("abc😀😀😀😀def", ["😀😀😀😀"]);
      expect(result.isValid).toBe(false);
    });

    it("should not report a term that only an emoji-shifted window would match", () => {
      const result = blocklistValidator("😀".repeat(12) + "correcthorse", ["password"]);
      expect(result).toEqual({ isValid: true, errors: [] });
    });

    it("should match regardless of Unicode normalization form", () => {
      const nfd = "cafe\u0301 society"; // "e" + combining acute accent
      const nfc = "caf\u00e9 society"; // precomposed "é"
      const options = { matchingSensitivity: 0 };
      expect(blocklistValidator(nfd, [nfc], options).isValid).toBe(false);
      expect(blocklistValidator(nfc, [nfd], options).isValid).toBe(false);
    });
  });

  describe("Case folding", () => {
    // "ΟΔΟΣ" lowercases to "οδος" (final sigma) on its own, but to "οδοσ..."
    // (medial sigma) when more letters follow it inside a password.
    const exact = { matchingSensitivity: 0 };

    it("should match a term ending in sigma that is followed by more letters", () => {
      const result = blocklistValidator("ΟΔΟΣΑΒΓ123", ["ΟΔΟΣ"], exact);
      expect(result.isValid).toBe(false);
    });

    it("should match final and medial sigma in either direction", () => {
      expect(blocklistValidator("οδοσαβγ123", ["οδος"], exact).isValid).toBe(false);
      expect(blocklistValidator("xxοδοςxx", ["ΟΔΟΣ"], exact).isValid).toBe(false);
      expect(blocklistValidator("xxΟΔΟΣ", ["οδοσ"], exact).isValid).toBe(false);
    });

    it("should match sigma terms with fuzzy matching enabled", () => {
      const result = blocklistValidator("ΚΩΔΙΚΟΣΜΟΥ2024", ["κωδικος"]);
      expect(result.isValid).toBe(false);
    });

    it("should match case-insensitively where one letter folds to several", () => {
      expect(blocklistValidator("meineSTRASSE12", ["straße"], exact).isValid).toBe(false);
      expect(blocklistValidator("meinestraße12", ["STRASSE"], exact).isValid).toBe(false);
    });

    it("should match every case variant of sharp S", () => {
      // "ß" (U+00DF), capital "ẞ" (U+1E9E) and "SS" are case variants of each other
      const variants = ["straße", "STRAẞE", "STRASSE", "strasse", "Straße"];
      for (const term of variants) {
        for (const typed of variants) {
          const result = blocklistValidator(`meine${typed}12`, [term], exact);
          expect(result.isValid, `${typed} vs ${term}`).toBe(false);
        }
      }
    });

    it("should keep dotless i and i distinct in exact matching", () => {
      // "ı" (U+0131) is a different letter from "i", not a case variant of it
      expect(blocklistValidator("xxkızılxx", ["kizil"], exact)).toEqual({ isValid: true, errors: [] });
      expect(blocklistValidator("xxkizilxx", ["kızıl"], exact)).toEqual({ isValid: true, errors: [] });
      expect(blocklistValidator("xxKIZILxx", ["kızıl"], exact)).toEqual({ isValid: true, errors: [] });
      // Each still matches itself, in any case
      expect(blocklistValidator("xxkızılxx", ["kızıl"], exact).isValid).toBe(false);
      expect(blocklistValidator("xxKIZILxx", ["kizil"], exact).isValid).toBe(false);
    });

    it("should keep reporting the term as configured, in lower case", () => {
      const result = blocklistValidator("xxPASSWORDxx", ["  PassWord "], exact);
      expect(result.errors).toEqual([
        'Password contains a substring too similar to: "password".',
      ]);
    });

    it("should not match unrelated Greek text", () => {
      const result = blocklistValidator("καλημερακοσμε", ["οδος"], exact);
      expect(result).toEqual({ isValid: true, errors: [] });
    });
  });

  describe("Tolerance covering the whole term", () => {
    // With matchingSensitivity 1 (or a generous custom calculator) the tolerance
    // reaches the term length. That must mean exact matching, not "always blocked".
    it("should not reject a password unrelated to the term", () => {
      const result = blocklistValidator("Tr0ub4dor&3xyzzy", ["zebra"], {
        matchingSensitivity: 1,
        maxEditDistance: 100,
      });
      expect(result).toEqual({ isValid: true, errors: [] });
    });

    it("should still reject a password that contains the term", () => {
      const result = blocklistValidator("my-ZEBRA-crossing", ["zebra"], {
        matchingSensitivity: 1,
        maxEditDistance: 100,
      });
      expect(result.errors).toEqual([
        'Password contains a substring too similar to: "zebra".',
      ]);
    });

    it("should apply the same rule to a custom distance calculator", () => {
      const options = { customDistanceCalculator: () => 1000 };
      expect(blocklistValidator("Tr0ub4dor&3xyzzy", ["zebra", "ab"], options)).toEqual({
        isValid: true,
        errors: [],
      });
      expect(blocklistValidator("xxabxx", ["zebra", "ab"], options).errors).toEqual([
        'Password contains a substring too similar to: "ab".',
      ]);
    });
  });

  describe("Exact matching (tolerance 0)", () => {
    it("should find the term with a substring search, without edit distance", () => {
      const spy = vi.spyOn(levenshteinModule, "containsWithinDistance");
      spy.mockClear(); // earlier tests spy on the same function
      const result = blocklistValidator("xx-hunter2-xx", ["hunter2"], { matchingSensitivity: 0 });
      expect(result.isValid).toBe(false);
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    });

    it("should not match a near miss", () => {
      const result = blocklistValidator("xx-hunter3-xx", ["hunter2"], { matchingSensitivity: 0 });
      expect(result).toEqual({ isValid: true, errors: [] });
    });
  });

  describe("Performance", () => {
    it("should scan a maximum-length password in linear time", () => {
      const password = "a".repeat(100_000);
      const start = performance.now();
      const result = blocklistValidator(password, ["password", "qwertyuiop"]);
      const elapsed = performance.now() - start;

      expect(result.isValid).toBe(true);
      // The previous quadratic scan needed about a minute per term here
      expect(elapsed).toBeLessThan(5000);
    });

    it("should bound the work for long blocklist terms", { timeout: 20_000 }, () => {
      // Every second window matches the first 598 symbols of the term and then
      // exceeds the tolerance (5) in the tail, so no window can stop early.
      const term = "ab".repeat(299) + "cdefghi";
      const password = "ab".repeat(10_000);
      const start = performance.now();
      const result = blocklistValidator(password, [term]);
      const elapsed = performance.now() - start;

      expect(result.isValid).toBe(true);
      // A full edit-distance matrix per window is ~3.6 billion cell updates
      // here (over a minute); the bounded scan takes about a second.
      expect(elapsed).toBeLessThan(10_000);
    });
  });

  describe("Duplicate terms", () => {
    it("should report a term once when the blocklist repeats it", () => {
      const result = blocklistValidator("my-password-1", ["password", "password"], {
        matchingSensitivity: 0,
      });

      expect(result.isValid).toBe(false);
      expect(result.errors).toHaveLength(1);
    });

    it("should treat case and whitespace variants of a term as one term", () => {
      const result = blocklistValidator(
        "my-password-1",
        ["Password", "PASSWORD", "  password  "],
        { matchingSensitivity: 0 }
      );

      expect(result.isValid).toBe(false);
      // The first spelling is the one reported
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toContain("password");
    });
  });
});
