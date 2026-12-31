// src/tests/entryPointParity.test.ts
// validatePassword and PasswordValidator must apply the same policy. Every
// case here runs through both entry points. The HIBP API is always mocked.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { validatePassword } from "../validatePassword";
import { PasswordValidator } from "../utils/createPasswordValidator";
import { clearDebouncerCache } from "../validators/debouncedHibpValidator";
import { ValidationOptions, ValidationResult } from "../types";

type Validate = (password: string, options?: ValidationOptions) => Promise<ValidationResult>;

const entryPoints: Array<[string, Validate]> = [
  ["validatePassword", (password, options) => validatePassword(password, options)],
  [
    "PasswordValidator (constructor options)",
    (password, options) =>
      (options === undefined ? new PasswordValidator() : new PasswordValidator(options)).validate(password),
  ],
  [
    "PasswordValidator (per-call options)",
    (password, options) => new PasswordValidator().validate(password, options),
  ],
];

describe.each(entryPoints)("%s", (_name, validate) => {
  beforeEach(() => {
    clearDebouncerCache();
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, text: async () => "0000000000000000000000000000000000A:0" } as Response);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("keeps codes aligned with messages when the error limit cuts off a match", async () => {
    const result = await validate("red blue", {
      blocklist: Object.freeze(["red", "blue"]),
      errorLimit: 2,
      hibpCheck: false,
    });
    expect(result).toEqual({
      isValid: false,
      errorCodes: ["TOO_SHORT", "BLOCKLIST_MATCH"],
      errors: [
        "Password must be at least 15 characters.",
        'Password contains a substring too similar to: "red".',
      ],
    });
  });

  describe("defaults with omitted options", () => {
    it("should enforce the default minimum length of 15", async () => {
      expect(await validate("fourteen chars")).toEqual({
        isValid: false,
        errorCodes: ["TOO_SHORT"],
        errors: ["Password must be at least 15 characters."],
      });
      expect(await validate("fifteen chars!!")).toEqual({ isValid: true, errorCodes: [], errors: [] });
    });

    it("should enforce the default minimum when other options are given", async () => {
      const result = await validate("short", { hibpCheck: false, blocklist: ["unrelated"] });
      expect(result).toEqual({
        isValid: false,
        errorCodes: ["TOO_SHORT"],
        errors: ["Password must be at least 15 characters."],
      });
    });

    it("should enforce the default maximum length of 100000", async () => {
      const result = await validate("a".repeat(100_001), { hibpCheck: false });
      expect(result).toEqual({
        isValid: false,
        errorCodes: ["TOO_LONG"],
        errors: ["Password must not exceed 100000 characters."],
      });
    });

    it("should run the breach check by default", async () => {
      await validate("a long enough passphrase");
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });
  });

  describe("non-string input", () => {
    const nonStrings: Array<[string, unknown]> = [
      ["null", null],
      ["undefined", undefined],
      ["a number", 123456789012345],
      ["an object", { length: 20 }],
      ["an array", ["a", "long", "enough", "passphrase"]],
    ];

    it.each(nonStrings)("should return an invalid result instead of throwing (%s)", async (_label, input) => {
      const result = await validate(input as string);
      expect(result).toEqual({ isValid: false, errorCodes: ["INVALID_PASSWORD_TYPE"], errors: ["Password must be a string."] });
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it.each(nonStrings)("should do so with a blocklist and an error limit configured (%s)", async (_label, input) => {
      const result = await validate(input as string, {
        blocklist: ["password"],
        minLength: 8,
        errorLimit: 5,
      });
      expect(result).toEqual({ isValid: false, errorCodes: ["INVALID_PASSWORD_TYPE"], errors: ["Password must be a string."] });
    });

    it("should also report invalid options", async () => {
      const result = await validate(null as unknown as string, { matchingSensitivity: 5 });
      expect(result).toEqual({
        isValid: false,
        errorCodes: ["INVALID_PASSWORD_TYPE", "INVALID_MATCHING_SENSITIVITY"],
        errors: ["Password must be a string.", "Matching sensitivity must be between 0 and 1."],
      });
    });
  });

  describe("invalid errorLimit", () => {
    const invalidLimits: Array<[string, unknown, string]> = [
      ["NaN", NaN, "Error limit must be a number."],
      ["a string", "2", "Error limit must be a number."],
      ["null", null, "Error limit must be a number."],
      ["zero", 0, "Error limit must be greater than or equal to 1."],
      ["negative", -3, "Error limit must be greater than or equal to 1."],
      ["negative infinity", -Infinity, "Error limit must be greater than or equal to 1."],
    ];

    it.each(invalidLimits)("should never report a failing password as valid (%s)", async (_label, limit, message) => {
      const result = await validate("short", {
        errorLimit: limit as number,
        blocklist: ["short"],
        hibpCheck: false,
      });

      expect(result.isValid).toBe(false);
      // Nothing is discarded: the bad option and every real failure are reported
      expect(result.errors).toEqual([
        message,
        "Password must be at least 15 characters.",
        'Password contains a substring too similar to: "short".',
      ]);
    });

    it.each(invalidLimits)("should reject an otherwise valid password, because the option is invalid (%s)", async (_label, limit, message) => {
      const result = await validate("a long enough passphrase", {
        errorLimit: limit as number,
        hibpCheck: false,
      });
      expect(result).toEqual({ isValid: false, errorCodes: ["INVALID_ERROR_LIMIT"], errors: [message] });
    });

    it("should still report a breach when errorLimit is NaN", async () => {
      global.fetch = vi.fn().mockRejectedValue(new Error("offline"));
      const result = await validate("a long enough passphrase", { errorLimit: NaN });
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain(
        "Unable to verify password against breach database. Please try again later."
      );
    });
  });

  describe("valid errorLimit", () => {
    it("should limit the reported errors without changing validity", async () => {
      const options = { blocklist: ["short"], hibpCheck: false };
      const limited = await validate("short", { ...options, errorLimit: 1 });
      const unlimited = await validate("short", options);

      expect(limited).toEqual({
        isValid: false,
        errorCodes: ["TOO_SHORT"],
        errors: ["Password must be at least 15 characters."],
      });
      expect(unlimited.isValid).toBe(false);
      expect(unlimited.errors).toHaveLength(2);
    });

    it("should accept Infinity and fractional limits", async () => {
      const options = { blocklist: ["short"], hibpCheck: false };
      expect((await validate("short", { ...options, errorLimit: Infinity })).errors).toHaveLength(2);
      expect((await validate("short", { ...options, errorLimit: 1.5 })).errors).toHaveLength(1);
      expect((await validate("a long enough passphrase", { ...options, errorLimit: 1.5 })).isValid).toBe(true);
    });
  });

  describe("unusable length options", () => {
    // Falsy or non-numeric values used to skip validation and then switch the
    // limit off: with minLength 0, a 1-character password was accepted.
    const unusable: Array<[string, unknown]> = [
      ["0", 0],
      ["NaN", NaN],
      ["null", null],
      ["negative", -5],
      ["a fraction below 1", 0.5],
      ["a numeric string", "8"],
      ["false", false],
    ];

    it.each(unusable)("should not let minLength %s disable the minimum length", async (_label, value) => {
      const result = await validate("a", { minLength: value as number, hibpCheck: false });
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain("Minimum length must be a positive number.");
    });

    it.each(unusable)("should reject minLength %s even for a long password", async (_label, value) => {
      const result = await validate("a long enough passphrase", {
        minLength: value as number,
        hibpCheck: false,
      });
      expect(result).toEqual({
        isValid: false,
        errorCodes: ["INVALID_MIN_LENGTH"],
        errors: ["Minimum length must be a positive number."],
      });
    });

    it.each(unusable)("should not let maxLength %s disable the maximum length", async (_label, value) => {
      const result = await validate("a long enough passphrase", {
        maxLength: value as number,
        hibpCheck: false,
      });
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain("Maximum length must be a positive number.");
    });

    it("should accept the smallest valid limits", async () => {
      expect(await validate("a", { minLength: 1, maxLength: 1, hibpCheck: false })).toEqual({
        isValid: true,
        errorCodes: [],
        errors: [],
      });
    });

    it("should still apply the defaults when the options are undefined", async () => {
      const result = await validate("short", {
        minLength: undefined,
        maxLength: undefined,
        hibpCheck: false,
      });
      expect(result.errors).toEqual(["Password must be at least 15 characters."]);
    });
  });

  describe("hibpTimeoutMs", () => {
    const invalidTimeouts = [0, -1, NaN, Infinity, 2_147_483_648, 1e12, "500" as unknown as number];

    it.each(invalidTimeouts)("should reject an invalid timeout (%s)", async (timeout) => {
      const result = await validate("a long enough passphrase", { hibpTimeoutMs: timeout });
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain(
        "HIBP timeout must be a finite number of milliseconds between 1 and 2147483647."
      );
    });

    it.each([Infinity, 2_147_483_648])("should not let an out-of-range timeout (%s) expire the lookup early", async (timeout) => {
      // A timer armed with such a delay fires after 1 ms. The lookup below
      // answers after 50 ms and must not be cut off as "unable to verify".
      global.fetch = vi.fn().mockImplementation(
        () => new Promise((resolve) =>
          setTimeout(() => resolve({ ok: true, status: 200, text: async () => "0000000000000000000000000000000000A:0" }), 50))
      );

      const result = await validate("a long enough passphrase", { hibpTimeoutMs: timeout });

      expect(result.errors).not.toContain(
        "Unable to verify password against breach database. Please try again later."
      );
    });

    it("should accept the largest supported timeout", async () => {
      const result = await validate("a long enough passphrase", { hibpTimeoutMs: 2_147_483_647 });
      expect(result).toEqual({ isValid: true, errorCodes: [], errors: [] });
    });

    it("should give up on a stalled lookup after the configured deadline", async () => {
      vi.useFakeTimers();
      global.fetch = vi.fn().mockReturnValue(new Promise(() => {})); // never settles

      const pending = validate("a long enough passphrase", { hibpTimeoutMs: 250 });
      await vi.advanceTimersByTimeAsync(249);
      let settled = false;
      void pending.then(() => { settled = true; });
      await vi.advanceTimersByTimeAsync(0);
      expect(settled).toBe(false);

      await vi.advanceTimersByTimeAsync(2);
      expect(await pending).toEqual({
        isValid: false,
        errorCodes: ["HIBP_UNAVAILABLE"],
        errors: ["Unable to verify password against breach database. Please try again later."],
      });
    });
  });
});
