// src/tests/issues.test.ts
// Machine-readable issues: every error is reported with a stable code and the
// values it depends on. The HIBP API is always mocked here.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  validatePassword,
  lengthValidator,
  blocklistValidator,
  hibpValidator,
  PasswordValidator,
} from "../index";
import type { ValidationIssue, ValidationIssueCode } from "../index";
import {
  clearDebouncerCache,
  HIBP_SUPERSEDED_ERROR,
} from "../validators/debouncedHibpValidator";
import { generateSHA1 } from "../validators/hibpValidator";

const NOT_BREACHED = "0000000000000000000000000000000000A:0";
const UNAVAILABLE_MESSAGE =
  "Unable to verify password against breach database. Please try again later.";

const mockNotBreached = () => {
  global.fetch = vi.fn().mockResolvedValue({
    ok: true, status: 200,
    text: async () => NOT_BREACHED,
  } as Response);
};

const mockBreached = async (password: string) => {
  const sha1 = await generateSHA1(password);
  global.fetch = vi.fn().mockResolvedValue({
    ok: true, status: 200,
    text: async () => `${sha1.substring(5)}:7`,
  } as Response);
};

describe("issues", () => {
  beforeEach(() => {
    clearDebouncerCache();
    mockNotBreached();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe("valid password", () => {
    it("should report no issues", async () => {
      expect(await validatePassword("Xq9!unbreached-long-phrase")).toEqual({
        isValid: true,
        errors: [],
        issues: [],
      });
    });
  });

  describe("password issues", () => {
    it("should report NOT_A_STRING for input that is not a string", async () => {
      const result = await validatePassword(12345 as unknown as string);

      expect(result.issues).toEqual([
        { code: "NOT_A_STRING", message: "Password must be a string." },
      ]);
    });

    it("should report EMPTY for an empty or whitespace-only password", async () => {
      const empty = { code: "EMPTY", message: "Password cannot be empty." };

      // An empty password is also shorter than the minimum, as before
      for (const password of ["", "    "]) {
        const result = await validatePassword(password, { hibpCheck: false });
        expect(result.issues[0]).toEqual(empty);
        expect(result.issues.map((issue) => issue.code)).toEqual(["EMPTY", "TOO_SHORT"]);
      }
    });

    it("should report TOO_SHORT with the minimum that applied", async () => {
      const result = await validatePassword("short", { minLength: 12, hibpCheck: false });

      expect(result.issues).toEqual([
        {
          code: "TOO_SHORT",
          message: "Password must be at least 12 characters.",
          minLength: 12,
        },
      ]);
    });

    it("should report the default minimum when none is configured", async () => {
      const result = await validatePassword("short", { hibpCheck: false });

      expect(result.issues).toEqual([
        {
          code: "TOO_SHORT",
          message: "Password must be at least 15 characters.",
          minLength: 15,
        },
      ]);
    });

    it("should report TOO_LONG with the maximum that applied", async () => {
      const result = await validatePassword("a".repeat(30), {
        maxLength: 20,
        hibpCheck: false,
      });

      expect(result.issues).toEqual([
        {
          code: "TOO_LONG",
          message: "Password must not exceed 20 characters.",
          maxLength: 20,
        },
      ]);
    });

    it("should report BLOCKLISTED once per matched term, with the term", async () => {
      const result = await validatePassword("my-Password-and-qwerty", {
        blocklist: ["Password", "qwerty", "unrelated"],
        matchingSensitivity: 0,
        hibpCheck: false,
      });

      expect(result.issues).toEqual([
        {
          code: "BLOCKLISTED",
          message: 'Password contains a substring too similar to: "password".',
          term: "password",
        },
        {
          code: "BLOCKLISTED",
          message: 'Password contains a substring too similar to: "qwerty".',
          term: "qwerty",
        },
      ]);
    });

    it("should report BREACHED for a password found in a breach", async () => {
      await mockBreached("correct horse battery staple");

      const result = await validatePassword("correct horse battery staple");

      expect(result.issues).toEqual([
        {
          code: "BREACHED",
          message: "Password has been compromised in a data breach.",
        },
      ]);
    });

    it("should report BREACH_CHECK_UNAVAILABLE when the lookup fails", async () => {
      global.fetch = vi.fn().mockRejectedValue(new Error("network down"));

      const result = await validatePassword("Xq9!unbreached-long-phrase");

      expect(result.isValid).toBe(false);
      expect(result.issues).toEqual([
        { code: "BREACH_CHECK_UNAVAILABLE", message: UNAVAILABLE_MESSAGE },
      ]);
    });

    it("should report BREACH_CHECK_UNAVAILABLE once when both forms of a trimmed password fail", async () => {
      global.fetch = vi.fn().mockRejectedValue(new Error("network down"));

      const result = await validatePassword("  Xq9!unbreached-long-phrase  ");

      expect(global.fetch).toHaveBeenCalledTimes(2);
      expect(result.issues).toEqual([
        { code: "BREACH_CHECK_UNAVAILABLE", message: UNAVAILABLE_MESSAGE },
      ]);
    });

    it("should report BREACH_CHECK_SUPERSEDED for a debounced check that was replaced", async () => {
      vi.useFakeTimers();
      const options = { hibpDebounceMs: 50 };

      const first = validatePassword("Xq9!unbreached-long-phrase", options);
      const second = validatePassword("another-unbreached-long-phrase", options);
      await vi.advanceTimersByTimeAsync(60);

      expect((await first).issues).toEqual([
        { code: "BREACH_CHECK_SUPERSEDED", message: HIBP_SUPERSEDED_ERROR },
      ]);
      expect((await second).issues).toEqual([]);
    });
  });

  describe("configuration issues", () => {
    const invalidOptions: [string, object, string][] = [
      ["minLength", { minLength: 0 }, "Minimum length must be a positive number."],
      ["maxLength", { maxLength: NaN }, "Maximum length must be a positive number."],
      [
        "minLength",
        { minLength: 20, maxLength: 10 },
        "Minimum length cannot be greater than maximum length.",
      ],
      ["blocklist", { blocklist: "password" }, "Blocklist must be an array."],
      ["blocklist", { blocklist: ["ok", 5] }, "Blocklist entries must be strings."],
      [
        "matchingSensitivity",
        { matchingSensitivity: NaN },
        "Matching sensitivity must be a number.",
      ],
      [
        "matchingSensitivity",
        { matchingSensitivity: 2 },
        "Matching sensitivity must be between 0 and 1.",
      ],
      ["maxEditDistance", { maxEditDistance: NaN }, "Max tolerance must be a number."],
      [
        "maxEditDistance",
        { maxEditDistance: -1 },
        "Max tolerance must be greater than or equal to 0.",
      ],
      [
        "customDistanceCalculator",
        { customDistanceCalculator: "nope" },
        "Custom distance calculator must be a function.",
      ],
      ["errorLimit", { errorLimit: "3" }, "Error limit must be a number."],
      ["errorLimit", { errorLimit: 0 }, "Error limit must be greater than or equal to 1."],
      [
        "hibpTimeoutMs",
        { hibpTimeoutMs: 0 },
        "HIBP timeout must be a finite number of milliseconds between 1 and 2147483647.",
      ],
      [
        "hibpDebounceMs",
        { hibpDebounceMs: -1 },
        "HIBP debounce must be a finite number of milliseconds between 0 and 2147483647.",
      ],
    ];

    it.each(invalidOptions)(
      "should report INVALID_OPTION naming %s for %j",
      async (option, options, message) => {
        const result = await validatePassword("Xq9!unbreached-long-phrase", {
          hibpCheck: false,
          ...options,
        } as never);

        expect(result.isValid).toBe(false);
        expect(result.issues).toContainEqual({ code: "INVALID_OPTION", message, option });
      }
    );

    it("should report invalid options for an oversized password, before TOO_LONG", async () => {
      const result = await validatePassword("a".repeat(50), {
        maxLength: 10,
        errorLimit: 0,
        hibpCheck: false,
      });

      expect(result.issues.map((issue) => issue.code)).toEqual([
        "INVALID_OPTION",
        "TOO_LONG",
      ]);
    });
  });

  describe("errors and issues stay in step", () => {
    it("should report the same errors in the same order", async () => {
      await mockBreached("pw");

      const result = await validatePassword("pw", { blocklist: ["pw"] });

      expect(result.issues.map((issue) => issue.code)).toEqual([
        "TOO_SHORT",
        "BLOCKLISTED",
        "BREACHED",
      ]);
      expect(result.errors).toEqual(result.issues.map((issue) => issue.message));
    });

    it("should apply errorLimit to both, without affecting validity", async () => {
      const result = await validatePassword("pw", {
        blocklist: ["pw"],
        errorLimit: 1,
      });

      expect(result.isValid).toBe(false);
      expect(result.errors).toHaveLength(1);
      expect(result.issues).toHaveLength(1);
      expect(result.issues[0].code).toBe("TOO_SHORT");
    });

    it("should survive JSON serialization unchanged", async () => {
      const result = await validatePassword("short", { minLength: 12, hibpCheck: false });

      expect(JSON.parse(JSON.stringify(result))).toEqual(result);
    });
  });

  describe("PasswordValidator", () => {
    it("should report the same issues as validatePassword", async () => {
      const options = { minLength: 12, blocklist: ["short"], hibpCheck: false };

      const fromClass = await new PasswordValidator(options).validate("short");
      const fromFunction = await validatePassword("short", options);

      expect(fromClass).toEqual(fromFunction);
      expect(fromClass.issues.map((issue) => issue.code)).toEqual([
        "TOO_SHORT",
        "BLOCKLISTED",
      ]);
    });
  });

  describe("standalone validators", () => {
    it("lengthValidator should report length issues", () => {
      expect(lengthValidator("mySecurePassword", 8, 64)).toEqual({
        isValid: true,
        errors: [],
        issues: [],
      });
      expect(lengthValidator("short", 8, 64).issues).toEqual([
        {
          code: "TOO_SHORT",
          message: "Password must be at least 8 characters.",
          minLength: 8,
        },
      ]);
      expect(lengthValidator("far too long", 1, 5).issues).toEqual([
        {
          code: "TOO_LONG",
          message: "Password must not exceed 5 characters.",
          maxLength: 5,
        },
      ]);
    });

    it("lengthValidator should report invalid limits as INVALID_OPTION", () => {
      expect(lengthValidator("x", 0).issues).toEqual([
        {
          code: "INVALID_OPTION",
          message: "Minimum length must be a positive number.",
          option: "minLength",
        },
      ]);
    });

    it("blocklistValidator should report matches and invalid options", () => {
      expect(
        blocklistValidator("my-password-1", ["password"], { matchingSensitivity: 0 }).issues
      ).toEqual([
        {
          code: "BLOCKLISTED",
          message: 'Password contains a substring too similar to: "password".',
          term: "password",
        },
      ]);

      const invalid = blocklistValidator("my-password-1", ["password"], {
        matchingSensitivity: NaN,
        errorLimit: 0,
      });
      expect(invalid.isValid).toBe(false);
      expect(invalid.issues).toEqual([
        {
          code: "INVALID_OPTION",
          message: "Matching sensitivity must be a number.",
          option: "matchingSensitivity",
        },
        {
          code: "INVALID_OPTION",
          message: "Error limit must be greater than or equal to 1.",
          option: "errorLimit",
        },
      ]);
    });

    it("blocklistValidator should limit configuration issues with errorLimit", () => {
      const result = blocklistValidator("x", "nope" as never, {
        matchingSensitivity: NaN,
        errorLimit: 1,
      });

      expect(result.isValid).toBe(false);
      expect(result.errors).toEqual(["Blocklist must be an array."]);
      expect(result.issues).toHaveLength(1);
    });

    it("hibpValidator should report BREACHED and BREACH_CHECK_UNAVAILABLE", async () => {
      await mockBreached("password");
      expect((await hibpValidator("password")).issues).toEqual([
        {
          code: "BREACHED",
          message: "Password has been compromised in a data breach.",
        },
      ]);

      global.fetch = vi.fn().mockResolvedValue({
        ok: true, status: 200,
        text: async () => "",
      } as Response);
      expect((await hibpValidator("password")).issues).toEqual([
        { code: "BREACH_CHECK_UNAVAILABLE", message: UNAVAILABLE_MESSAGE },
      ]);
    });
  });

  describe("types", () => {
    it("should narrow an issue by its code", async () => {
      const result = await validatePassword("short", { minLength: 12, hibpCheck: false });

      // A translation table keyed by code compiles only if every code is handled
      const translate = (issue: ValidationIssue): string => {
        switch (issue.code) {
          case "TOO_SHORT":
            return `min:${issue.minLength}`;
          case "TOO_LONG":
            return `max:${issue.maxLength}`;
          case "BLOCKLISTED":
            return `term:${issue.term}`;
          case "INVALID_OPTION":
            return `option:${issue.option}`;
          case "NOT_A_STRING":
          case "EMPTY":
          case "BREACHED":
          case "BREACH_CHECK_UNAVAILABLE":
          case "BREACH_CHECK_SUPERSEDED":
            return issue.code;
        }
      };
      const codes: ValidationIssueCode[] = result.issues.map((issue) => issue.code);

      expect(result.issues.map(translate)).toEqual(["min:12"]);
      expect(codes).toEqual(["TOO_SHORT"]);
    });
  });
});
