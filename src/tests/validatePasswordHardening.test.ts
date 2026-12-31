// src/tests/validatePasswordHardening.test.ts
// Regression tests for whitespace trimming, max-length short-circuiting and
// debounced breach checks. The HIBP API is always mocked here.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  validatePassword,
  runValidation,
  exceedsMaxLength,
} from "../validatePassword";
import {
  clearDebouncerCache,
  HIBP_SUPERSEDED_ERROR,
} from "../validators/debouncedHibpValidator";
import { generateSHA1 } from "../validators/hibpValidator";

const HIBP_RANGE_URL = "https://api.pwnedpasswords.com/range/";

describe("validatePassword hardening", () => {
  // Answers "breached" only for the range that contains the given password
  const mockBreachedOnly = async (breachedPassword: string) => {
    const sha1 = await generateSHA1(breachedPassword);
    global.fetch = vi.fn().mockImplementation(async (url: string) => ({
      ok: true, status: 200,
      text: async () =>
        url.endsWith(sha1.substring(0, 5)) ? `${sha1.substring(5)}:99` : "0000000000000000000000000000000000A:0",
    }));
  };

  beforeEach(() => {
    clearDebouncerCache();
    global.fetch = vi.fn().mockResolvedValue({
      ok: true, status: 200,
      text: async () => "0000000000000000000000000000000000A:0",
    } as Response);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe("trimWhitespace", () => {
    it("should not count leading/trailing whitespace towards minLength", async () => {
      const result = await validatePassword("       a       ", { hibpCheck: false });
      expect(result).toEqual({
        isValid: false,
        errorCodes: ["TOO_SHORT"],
        errors: ["Password must be at least 15 characters."],
      });
    });

    it("should count the raw input towards maxLength, padding included", async () => {
      // The trimmed password fits, but the input that would be hashed does not
      const result = await validatePassword("   12345678   ", {
        minLength: 8,
        maxLength: 8,
        hibpCheck: false,
      });
      expect(result).toEqual({
        isValid: false,
        errorCodes: ["TOO_LONG"],
        errors: ["Password must not exceed 8 characters."],
      });
    });

    it("should accept padding while the raw input stays within maxLength", async () => {
      const result = await validatePassword("   12345678   ", {
        minLength: 8,
        maxLength: 14,
        hibpCheck: false,
      });
      expect(result).toEqual({ isValid: true, errorCodes: [], errors: [] });
    });

    it("should keep inner whitespace", async () => {
      const result = await validatePassword("  correct horse battery  ", {
        minLength: 21,
        maxLength: 25,
        hibpCheck: false,
      });
      expect(result).toEqual({ isValid: true, errorCodes: [], errors: [] });
    });

    it("should reject a credential whose untrimmed form is the breached one", async () => {
      // An application that stores the original input must not be told that a
      // breached "  ...  " credential is fine because its trimmed form is clean
      const padded = "  Xq9!unbreached-long-phrase  ";
      await mockBreachedOnly(padded);

      const result = await validatePassword(padded, { minLength: 8 });

      expect(result).toEqual({
        isValid: false,
        errorCodes: ["COMPROMISED"],
        errors: ["Password has been compromised in a data breach."],
      });
    });

    it("should check both forms of a padded password, and report an error once", async () => {
      const padded = "  password  ";
      const paddedSha1 = await generateSHA1(padded);
      global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 503, text: async () => "" });

      const result = await validatePassword(padded, { minLength: 8 });

      expect(global.fetch).toHaveBeenCalledTimes(2);
      expect(global.fetch).toHaveBeenCalledWith(`${HIBP_RANGE_URL}5BAA6`, expect.anything());
      expect(global.fetch).toHaveBeenCalledWith(
        `${HIBP_RANGE_URL}${paddedSha1.substring(0, 5)}`,
        expect.anything()
      );
      expect(result.errors).toEqual([
        "Unable to verify password against breach database. Please try again later.",
      ]);
    });

    it("should make a single breach request when there is nothing to trim", async () => {
      await validatePassword("Xq9!unbreached-long-phrase", { minLength: 8 });
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it("should check both forms through the debounced breach check too", async () => {
      vi.useFakeTimers();
      const padded = "  Xq9!unbreached-long-phrase  ";
      await mockBreachedOnly(padded);

      const pending = validatePassword(padded, { minLength: 8, hibpDebounceMs: 50 });
      await vi.advanceTimersByTimeAsync(60);

      expect(await pending).toEqual({
        isValid: false,
        errorCodes: ["COMPROMISED"],
        errors: ["Password has been compromised in a data breach."],
      });
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    it("should run the breach check on the trimmed password", async () => {
      await mockBreachedOnly("password");

      const result = await validatePassword("  password\t\n", { minLength: 8 });

      expect(result).toEqual({
        isValid: false,
        errorCodes: ["COMPROMISED"],
        errors: ["Password has been compromised in a data breach."],
      });
      expect(global.fetch).toHaveBeenCalledWith(`${HIBP_RANGE_URL}5BAA6`, expect.anything());
    });

    it("should validate the password exactly as given when trimWhitespace is false", async () => {
      const options = { trimWhitespace: false, minLength: 15 };
      const padded = "       a       ";

      const result = await validatePassword(padded, options);

      expect(result).toEqual({ isValid: true, errorCodes: [], errors: [] });
      const paddedSha1 = await generateSHA1(padded);
      expect(global.fetch).toHaveBeenCalledWith(
        `${HIBP_RANGE_URL}${paddedSha1.substring(0, 5)}`,
        expect.anything()
      );
    });

    it("should still reject a whitespace-only password", async () => {
      const result = await validatePassword("     ", { hibpCheck: false, errorLimit: 1 });
      expect(result).toEqual({ isValid: false, errorCodes: ["EMPTY_PASSWORD"], errors: ["Password cannot be empty."] });
    });
  });

  describe("passwords longer than maxLength", () => {
    it("should skip the blocklist scan and the breach check", async () => {
      const result = await validatePassword("password".repeat(4), {
        minLength: 8,
        maxLength: 16,
        blocklist: ["password"],
      });

      expect(result).toEqual({
        isValid: false,
        errorCodes: ["TOO_LONG"],
        errors: ["Password must not exceed 16 characters."],
      });
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it("should reject an oversized password quickly even with a blocklist", async () => {
      const start = performance.now();
      const result = await validatePassword("a".repeat(2_000_000), {
        blocklist: ["password", "qwertyuiop"],
      });
      const elapsed = performance.now() - start;

      expect(result.errors).toEqual(["Password must not exceed 100000 characters."]);
      expect(elapsed).toBeLessThan(2000);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it("should not hash an oversized input whose trimmed form is within maxLength", async () => {
      // 2,000,000 characters of padding around a short password
      const padded = " ".repeat(1_000_000) + "Xq9!unbreached-long-phrase" + " ".repeat(1_000_000);
      const digest = vi.spyOn(crypto.subtle, "digest");

      const result = await validatePassword(padded, { minLength: 8 });

      expect(result).toEqual({
        isValid: false,
        errorCodes: ["TOO_LONG"],
        errors: ["Password must not exceed 100000 characters."],
      });
      expect(digest).not.toHaveBeenCalled();
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it("should reject oversized input before trimming or counting it", async () => {
      const oversized = " ".repeat(250_000) + "short" + " ".repeat(250_000);
      const trim = vi.spyOn(String.prototype, "trim");
      const iterate = vi.spyOn(String.prototype, Symbol.iterator);

      const result = await validatePassword(oversized, {
        minLength: 15,
        blocklist: ["short"],
      });

      const trimCalls = trim.mock.calls.length;
      const iterateCalls = iterate.mock.calls.length;
      trim.mockRestore();
      iterate.mockRestore();

      // Only the size error: the input was not inspected any further
      expect(result).toEqual({
        isValid: false,
        errorCodes: ["TOO_LONG"],
        errors: ["Password must not exceed 100000 characters."],
      });
      expect(trimCalls).toBe(0);
      expect(iterateCalls).toBe(0);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it("should still report invalid options for oversized input", async () => {
      const result = await validatePassword("a".repeat(50), {
        maxLength: 16,
        matchingSensitivity: 5,
        hibpCheck: false,
      });
      expect(result.errors).toEqual([
        "Matching sensitivity must be between 0 and 1.",
        "Password must not exceed 16 characters.",
      ]);
    });

    it("should respect errorLimit for oversized input", async () => {
      const result = await validatePassword("a".repeat(50), {
        maxLength: 16,
        matchingSensitivity: 5,
        errorLimit: 1,
        hibpCheck: false,
      });
      expect(result.errors).toEqual(["Matching sensitivity must be between 0 and 1."]);
    });

    it("should report the maximum once when raw and trimmed input both exceed it", async () => {
      const result = await validatePassword("  " + "a".repeat(20) + "  ", {
        minLength: 8,
        maxLength: 16,
        hibpCheck: false,
      });
      expect(result.errors).toEqual(["Password must not exceed 16 characters."]);
    });

    it("should count astral characters as one when comparing with maxLength", async () => {
      // 10 code points but 20 UTF-16 units
      const emoji = "😀".repeat(10);
      const options = { minLength: 8, hibpCheck: false };
      expect((await validatePassword(emoji, { ...options, maxLength: 10 })).isValid).toBe(true);
      expect((await validatePassword(emoji, { ...options, maxLength: 9 })).isValid).toBe(false);
    });

    it("should still scan the blocklist for a password of exactly maxLength", async () => {
      const result = await validatePassword("x".repeat(8) + "password", {
        minLength: 8,
        maxLength: 16,
        blocklist: ["password"],
        hibpCheck: false,
      });
      expect(result.errors).toEqual([
        'Password contains a substring too similar to: "password".',
      ]);
    });
  });

  describe("blocklist with characters outside the BMP", () => {
    it("should detect a blocked term hidden behind emoji", async () => {
      const result = await validatePassword("😀".repeat(12) + "password", {
        blocklist: ["password"],
        hibpCheck: false,
      });
      expect(result.errors).toEqual([
        'Password contains a substring too similar to: "password".',
      ]);
    });
  });

  describe("debounced breach check", () => {
    it("should never report a breached password as valid because a safe one followed it", async () => {
      vi.useFakeTimers();
      await mockBreachedOnly("password");
      const options = { minLength: 8, hibpDebounceMs: 50 };

      const breached = validatePassword("password", options);
      const safe = validatePassword("Xq9!unbreached-long-phrase", options);
      await vi.advanceTimersByTimeAsync(60);

      expect(await breached).toEqual({ isValid: false, errorCodes: ["HIBP_SUPERSEDED"], errors: [HIBP_SUPERSEDED_ERROR] });
      expect(await safe).toEqual({ isValid: true, errorCodes: [], errors: [] });
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it("should report the breach when the breached password is the latest one", async () => {
      vi.useFakeTimers();
      await mockBreachedOnly("password");
      const options = { minLength: 8, hibpDebounceMs: 50 };

      const safe = validatePassword("Xq9!unbreached-long-phrase", options);
      const breached = validatePassword("password", options);
      await vi.advanceTimersByTimeAsync(60);

      expect((await safe).isValid).toBe(false);
      expect(await breached).toEqual({
        isValid: false,
        errorCodes: ["COMPROMISED"],
        errors: ["Password has been compromised in a data breach."],
      });
    });
  });

  describe("pipeline internals", () => {
    it("should apply the defaults when runValidation gets no options", async () => {
      // Default minimum length (15) rejects this; the default breach check runs
      const short = await runValidation("short");
      expect(short.isValid).toBe(false);
      expect(short.errors).toEqual(["Password must be at least 15 characters."]);

      const valid = await runValidation("Xq9!unbreached-long-phrase");
      expect(valid).toEqual({ isValid: true, errorCodes: [], errors: [] });
      expect(global.fetch).toHaveBeenCalled();
    });

    it("should not treat non-string input as exceeding the maximum length", () => {
      // Non-strings are reported by input validation, not by the size guard
      expect(exceedsMaxLength(12345 as unknown as string, 2)).toBe(false);
      expect(exceedsMaxLength({ length: 1000 } as unknown as string, 2)).toBe(false);
      expect(exceedsMaxLength(undefined as unknown as string)).toBe(false);
    });
  });
});
