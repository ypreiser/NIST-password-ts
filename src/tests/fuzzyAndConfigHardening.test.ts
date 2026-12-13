// src/tests/fuzzyAndConfigHardening.test.ts
// Regression tests: invalid configuration must never make a configured check
// pass silently, and fuzzy matching must cover insertions and deletions.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { validatePassword } from "../validatePassword";
import { PasswordValidator } from "../utils/createPasswordValidator";
import {
  blocklistValidator,
  matchBlocklist,
} from "../validators/blocklistValidator";
import { lengthValidator } from "../validators/lengthValidator";
import { validateOptions } from "../validators/inputValidator";
import {
  debouncedHibpValidator,
  createDebouncerCache,
} from "../validators/debouncedHibpValidator";
import levenshteinDistance, {
  containsWithinDistance,
} from "../utils/levenshteinDistance";
import { getCodePointLength, getUtf8Length } from "../utils/utf8Length";
import type { ValidationOptions } from "../types";

const PADDING = "0000000000000000000000000000000000A:0";
const BLOCKED = 'Password contains a substring too similar to: "example".';

describe("fuzzy blocklist matching", () => {
  // "example" (7 code points) with the default sensitivity has a tolerance of 1
  it.each([
    ["exact", "zzexamplezz"],
    ["substitution", "zzexamXlezz"],
    ["insertion", "zzexamXplezz"],
    ["deletion", "zzexmplezz"],
    ["insertion at the end of the term", "zzexampleXz"],
    ["deletion of the first character", "zzxamplezz"],
  ])("should reject a single-edit %s match", (_label, password) => {
    expect(blocklistValidator(password, ["example"])).toEqual({
      isValid: false,
      errors: [BLOCKED],
    });
  });

  it.each([
    ["two insertions", "zzexXamXplezz"],
    ["two deletions", "zzexmplzz"],
    ["unrelated", "correct horse battery staple"],
  ])("should accept %s beyond the tolerance", (_label, password) => {
    expect(blocklistValidator(password, ["example"]).isValid).toBe(true);
  });

  it("should treat a character outside the BMP as one edit", () => {
    expect(blocklistValidator("zzexam👍plezz", ["example"]).isValid).toBe(false);
  });

  it("should apply through validatePassword", async () => {
    const result = await validatePassword("long enough exmple password", {
      blocklist: ["example"],
      hibpCheck: false,
    });
    expect(result.errors).toContain(BLOCKED);
  });
});

describe("containsWithinDistance", () => {
  // Reference: minimum distance of term to any substring of text, brute force
  const bruteForce = (text: string, term: string): number => {
    let best = term.length;
    const symbols = [...text];
    for (let i = 0; i <= symbols.length; i++) {
      for (let j = i; j <= symbols.length; j++) {
        best = Math.min(best, levenshteinDistance(symbols.slice(i, j).join(""), term));
      }
    }
    return best;
  };

  it("should agree with a brute-force search", () => {
    // Deterministic pseudo-random strings over a small alphabet, so near
    // matches are common
    let seed = 42;
    const next = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31);
    const word = (length: number) =>
      Array.from({ length }, () => "abc"[next() % 3]).join("");

    for (let n = 0; n < 400; n++) {
      const text = word(next() % 12);
      const term = word(1 + (next() % 6));
      const best = bruteForce(text, term);
      for (let k = 0; k <= 3; k++) {
        expect(containsWithinDistance([...text], [...term], k), `${text} ${term} ${k}`).toBe(
          best <= k
        );
      }
    }
  });

  it("should match nothing for a negative or NaN threshold", () => {
    expect(containsWithinDistance([..."abc"], [..."abc"], -1)).toBe(false);
    expect(containsWithinDistance([..."abc"], [..."abc"], NaN)).toBe(false);
  });

  it("should match when the threshold covers the whole term", () => {
    expect(containsWithinDistance([..."xyz"], [..."ab"], 2)).toBe(true);
    expect(containsWithinDistance([], [..."ab"], Infinity)).toBe(true);
  });
});

describe("invalid fuzzy options never disable exact matching", () => {
  const options = (overrides: ValidationOptions): ValidationOptions => ({
    blocklist: ["example"],
    hibpCheck: false,
    ...overrides,
  });

  it.each<[string, ValidationOptions, string]>([
    ["matchingSensitivity: NaN", { matchingSensitivity: NaN }, "Matching sensitivity must be a number."],
    ["maxEditDistance: NaN", { maxEditDistance: NaN }, "Max tolerance must be a number."],
    ["matchingSensitivity: -1", { matchingSensitivity: -1 }, "Matching sensitivity must be between 0 and 1."],
  ])("should report %s and still reject the blocked term", async (_label, overrides, message) => {
    const result = await validatePassword("this contains example here", options(overrides));
    expect(result.isValid).toBe(false);
    expect(result.errors).toContain(message);
    expect(result.errors).toContain(BLOCKED);

    const viaClass = await new PasswordValidator(options(overrides)).validate(
      "this contains example here"
    );
    expect(viaClass).toEqual(result);
  });

  it.each([NaN, -1, -Infinity, "2" as unknown as number, undefined as unknown as number])(
    "should fall back to exact matching when a custom calculator returns %s",
    (value) => {
      const result = blocklistValidator("this contains example here", ["example"], {
        customDistanceCalculator: () => value,
      });
      expect(result).toEqual({ isValid: false, errors: [BLOCKED] });
    }
  );

  it("should reject a non-function customDistanceCalculator", () => {
    expect(
      validateOptions({ customDistanceCalculator: 3 as unknown as () => number })
    ).toEqual(["Custom distance calculator must be a function."]);
  });

  it("should still accept matchingSensitivity 0 and maxEditDistance Infinity", () => {
    expect(validateOptions({ matchingSensitivity: 0, maxEditDistance: Infinity })).toEqual([]);
  });
});

describe("standalone blocklistValidator configuration", () => {
  // The password does not contain the term at all: a validator that ignored
  // invalid configuration would report it as valid.
  it.each<[string, Record<string, unknown>, string]>([
    ["matchingSensitivity: NaN", { matchingSensitivity: NaN }, "Matching sensitivity must be a number."],
    ["matchingSensitivity: 2", { matchingSensitivity: 2 }, "Matching sensitivity must be between 0 and 1."],
    ["maxEditDistance: NaN", { maxEditDistance: NaN }, "Max tolerance must be a number."],
    ["maxEditDistance: -1", { maxEditDistance: -1 }, "Max tolerance must be greater than or equal to 0."],
    ["maxEditDistance: null", { maxEditDistance: null }, "Max tolerance must be a number."],
    ["customDistanceCalculator: 3", { customDistanceCalculator: 3 }, "Custom distance calculator must be a function."],
  ])("should report %s like validatePassword does", async (_label, option, message) => {
    expect(blocklistValidator("unrelated", ["example"], option)).toEqual({
      isValid: false,
      errors: [message],
    });

    const viaPipeline = await validatePassword("an unrelated long password", {
      blocklist: ["example"],
      hibpCheck: false,
      ...option,
    });
    // The pipeline also runs matching (an out-of-range tolerance may add a
    // match); what matters is that the configuration error is reported.
    expect(viaPipeline.isValid).toBe(false);
    expect(viaPipeline.errors[0]).toBe(message);
  });

  it("should report a blocklist that is not an array", () => {
    expect(blocklistValidator("unrelated", "example" as unknown as string[])).toEqual({
      isValid: false,
      errors: ["Blocklist must be an array."],
    });
  });

  it("should still treat null and undefined as no blocklist", () => {
    expect(blocklistValidator("unrelated", null)).toEqual({ isValid: true, errors: [] });
    expect(blocklistValidator("unrelated", undefined)).toEqual({ isValid: true, errors: [] });
  });
});

describe("standalone blocklistValidator errorLimit", () => {
  const pipeline = (options: Record<string, unknown>) =>
    validatePassword("an unrelated long password", {
      blocklist: ["example"],
      hibpCheck: false,
      ...options,
    });

  it("should apply errorLimit to configuration errors", async () => {
    const options = { matchingSensitivity: NaN, maxEditDistance: NaN, errorLimit: 1 };
    const expected = { isValid: false, errors: ["Matching sensitivity must be a number."] };
    expect(blocklistValidator("unrelated", ["example"], options)).toEqual(expected);
    expect(await pipeline(options)).toEqual(expected);
  });

  it.each<[unknown, string]>([
    [0, "Error limit must be greater than or equal to 1."],
    [-1, "Error limit must be greater than or equal to 1."],
    [NaN, "Error limit must be a number."],
    ["2", "Error limit must be a number."],
    [null, "Error limit must be a number."],
  ])("should report errorLimit %s like validatePassword does", async (errorLimit, message) => {
    const expected = { isValid: false, errors: [message] };
    expect(
      blocklistValidator("unrelated", ["example"], { errorLimit: errorLimit as number })
    ).toEqual(expected);
    expect(await pipeline({ errorLimit })).toEqual(expected);
  });

  it("should not let an invalid errorLimit hide the other configuration errors", () => {
    expect(
      blocklistValidator("unrelated", ["example"], {
        matchingSensitivity: NaN,
        maxEditDistance: NaN,
        errorLimit: 0,
      }).errors
    ).toEqual([
      "Matching sensitivity must be a number.",
      "Max tolerance must be a number.",
      "Error limit must be greater than or equal to 1.",
    ]);
  });

  it("should still limit match errors with a valid errorLimit", () => {
    const blocklist = ["example", "sample", "ample"];
    expect(blocklistValidator("zzexamplezz", blocklist).errors).toHaveLength(3);
    expect(blocklistValidator("zzexamplezz", blocklist, { errorLimit: 2 })).toEqual({
      isValid: false,
      errors: [
        'Password contains a substring too similar to: "example".',
        'Password contains a substring too similar to: "sample".',
      ],
    });
  });

  it("should never let an unusable errorLimit suppress matches in matchBlocklist", () => {
    for (const errorLimit of [0, NaN, -1]) {
      expect(
        matchBlocklist("zzexamplezz", ["example", "sample"], { errorLimit }).errors
      ).toHaveLength(2);
    }
  });
});

describe("non-function customDistanceCalculator", () => {
  const options = {
    blocklist: ["example"],
    hibpCheck: false,
    customDistanceCalculator: 3 as unknown as () => number,
  };
  const password = "a long password with example";

  it("should return a result, not throw, from every entry point", async () => {
    const fromPipeline = await validatePassword(password, options);
    expect(fromPipeline.isValid).toBe(false);
    expect(fromPipeline.errors).toContain("Custom distance calculator must be a function.");
    // The blocklist still runs, with the default tolerance
    expect(fromPipeline.errors).toContain(BLOCKED);

    expect(await new PasswordValidator(options).validate(password)).toEqual(fromPipeline);
    expect(await new PasswordValidator().validate(password, options)).toEqual(fromPipeline);

    expect(blocklistValidator(password, ["example"], options)).toEqual({
      isValid: false,
      errors: ["Custom distance calculator must be a function."],
    });
  });
});

describe("sparse blocklist arrays", () => {
  // `every()` skips holes; the matcher's `for...of` visits them as undefined
  const sparse = (): string[] => {
    const list = new Array<string>(3);
    list[1] = "example";
    return list;
  };

  it("should return a result, not throw, from every entry point", async () => {
    const expected = { isValid: false, errors: ["Blocklist entries must be strings."] };
    expect(blocklistValidator("unrelated", new Array(1))).toEqual(expected);
    expect(blocklistValidator("unrelated", sparse())).toEqual(expected);

    const options = { blocklist: sparse(), hibpCheck: false };
    expect(await validatePassword("an unrelated long password", options)).toEqual(expected);
    expect(await new PasswordValidator(options).validate("an unrelated long password")).toEqual(
      expected
    );
  });
});

describe("matchBlocklist (pipeline matcher)", () => {
  it("should not throw on invalid input it is never meant to receive", () => {
    expect(matchBlocklist("unrelated", new Array(1))).toEqual({
      isValid: false,
      errors: ["Blocklist entries must be strings."],
    });
    expect(
      matchBlocklist("zzexamplezz", ["example"], {
        customDistanceCalculator: 3 as unknown as () => number,
        matchingSensitivity: NaN,
      })
    ).toEqual({ isValid: false, errors: [BLOCKED] });
  });
});

describe("malformed blocklist entries", () => {
  const malformed = ["password", null, 42, { term: "x" }] as unknown as string[];

  it("should return a result, not throw, from the standalone validator", () => {
    expect(blocklistValidator("anything at all", malformed)).toEqual({
      isValid: false,
      errors: ["Blocklist entries must be strings."],
    });
  });

  it("should report a configuration error from validatePassword and PasswordValidator", async () => {
    const options = { blocklist: malformed, hibpCheck: false };
    const expected = {
      isValid: false,
      errors: ["Blocklist entries must be strings."],
    };
    expect(await validatePassword("a perfectly long password", options)).toEqual(expected);
    expect(await new PasswordValidator(options).validate("a perfectly long password")).toEqual(
      expected
    );
  });
});

describe("standalone lengthValidator limits", () => {
  it.each<[string, number, number | undefined, string[]]>([
    ["min 0", 0, undefined, ["Minimum length must be a positive number."]],
    ["min NaN", NaN, undefined, ["Minimum length must be a positive number."]],
    ["min -5", -5, undefined, ["Minimum length must be a positive number."]],
    ["max 0", 1, 0, ["Maximum length must be a positive number."]],
    ["max NaN", 1, NaN, ["Maximum length must be a positive number."]],
    ["min > max", 10, 5, ["Minimum length cannot be greater than maximum length."]],
  ])("should reject %s", (_label, min, max, errors) => {
    expect(lengthValidator("x", min, max)).toEqual({ isValid: false, errors });
  });

  it("should reject null limits from JavaScript callers", () => {
    expect(lengthValidator("x", null as unknown as number).isValid).toBe(false);
  });

  it("should keep working for valid limits", () => {
    expect(lengthValidator("abc", 1, 3)).toEqual({ isValid: true, errors: [] });
    expect(lengthValidator("abcd", 1, 3).isValid).toBe(false);
    expect(lengthValidator("a".repeat(15)).isValid).toBe(true);
  });

  it("should not duplicate limit errors in the pipeline", async () => {
    const result = await validatePassword("x", { minLength: 0, hibpCheck: false });
    expect(result.errors).toEqual(["Minimum length must be a positive number."]);
  });
});

describe("hibpDebounceMs bounds", () => {
  it.each([NaN, Infinity, -1, 2_147_483_648, "5" as unknown as number])(
    "should reject %s",
    (value) => {
      expect(validateOptions({ hibpDebounceMs: value })).toEqual([
        "HIBP debounce must be a finite number of milliseconds between 0 and 2147483647.",
      ]);
    }
  );

  it.each([0, 300, 2_147_483_647])("should accept %s", (value) => {
    expect(validateOptions({ hibpDebounceMs: value })).toEqual([]);
  });
});

describe("debouncer cache lifecycle", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    global.fetch = vi
      .fn()
      .mockResolvedValue({ ok: true, status: 200, text: async () => PADDING } as Response);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("should drop idle debouncers instead of keeping one per delay forever", async () => {
    const cache = createDebouncerCache();
    const pending = [10, 20, 30, 40].map((delay) =>
      debouncedHibpValidator("password", delay, cache)
    );
    expect(cache.size).toBe(4);

    await vi.advanceTimersByTimeAsync(50);
    await expect(Promise.all(pending)).resolves.toEqual(
      Array(4).fill({ isValid: true, errors: [] })
    );
    expect(cache.size).toBe(0);
  });

  it("should not remove a newer debouncer that replaced the one going idle", async () => {
    const cache = createDebouncerCache();
    const first = debouncedHibpValidator("password", 50, cache);
    cache.clear(); // e.g. clearDebouncerCache() between tests
    await vi.advanceTimersByTimeAsync(10);
    const second = debouncedHibpValidator("password", 50, cache);
    expect(cache.size).toBe(1);

    await vi.advanceTimersByTimeAsync(45); // the first debouncer fires and goes idle
    expect(cache.size).toBe(1); // the second one is still waiting and still cached

    await vi.advanceTimersByTimeAsync(10);
    await Promise.all([first, second]);
    expect(cache.size).toBe(0);
  });

  it("should keep debouncing calls made while the debouncer is waiting", async () => {
    const cache = createDebouncerCache();
    const first = debouncedHibpValidator("password", 50, cache);
    await vi.advanceTimersByTimeAsync(30);
    const second = debouncedHibpValidator("password", 50, cache);
    expect(cache.size).toBe(1);

    await vi.advanceTimersByTimeAsync(60);
    expect(await first).toEqual(await second);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(cache.size).toBe(0);
  });
});

describe("code point length", () => {
  it("should count a skin-tone emoji as two code points", () => {
    expect(getCodePointLength("👍")).toBe(1);
    expect(getCodePointLength("👍🏾")).toBe(2);
  });

  it("should keep the deprecated name as an alias", () => {
    expect(getUtf8Length).toBe(getCodePointLength);
  });
});
