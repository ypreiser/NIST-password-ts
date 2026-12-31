// nist-password-validator\src\tests\utils\createPasswordValidator.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { PasswordValidator } from "../../utils/createPasswordValidator";
import { generateSHA1 } from "../../validators/hibpValidator";

describe("createPasswordValidator Tests", () => {
  beforeEach(() => {
    global.fetch = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should validate passwords with specified options", async () => {
    // Mock HIBP API response for non-breached password
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true, status: 200,
      text: async () => "0000000000000000000000000000000000A:2\n0000000000000000000000000000000000B:3",
    } as Response);

    const validator = new PasswordValidator({
      minLength: 8,
      maxLength: 64,
      errorLimit: 1,
    });

    const result = await validator.validate("StrongPass123!💂");
    console.log(result);

    expect(result.isValid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it("should create validator with default options", async () => {
    // Mock HIBP API response for non-breached password
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true, status: 200,
      text: async () => "0000000000000000000000000000000000A:2\n0000000000000000000000000000000000B:3",
    } as Response);

    const validator = new PasswordValidator();
    const result = await validator.validate("StrongPass123!💂");

    expect(result.isValid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it("should update configuration and validate with new options", async () => {
    const validator = new PasswordValidator({
      minLength: 8,
      blocklist: ["password"],
      hibpCheck: false, // Disable HIBP for this test
    });

    // Validate with initial config
    let result = await validator.validate("mypassword");
    expect(result.isValid).toBe(false); // Should fail due to blocklist

    // Update configuration
    validator.updateConfig({
      blocklist: ["test"], // Update blocklist
      minLength: 12, // Update minLength
    });

    // Validate with updated config
    result = await validator.validate("mypassword");
    expect(result.isValid).toBe(false); // Should fail due to length (10 < 12)
    expect(result.errors).toContain("Password must be at least 12 characters.");

    result = await validator.validate("mynewpassword");
    expect(result.isValid).toBe(true); // Should pass as it meets the new criteria (13 chars, no "test")
  });

  it("should fail validation for short passwords", async () => {
    const validator = new PasswordValidator({
      minLength: 12,
      hibpCheck: false,
    });

    const result = await validator.validate("short");
    expect(result.isValid).toBe(false);
    expect(result.errors).toContain("Password must be at least 12 characters.");
  });

  it("should respect error limits", async () => {
    const validator = new PasswordValidator({
      minLength: 8,
      maxLength: 16,
      blocklist: ["12345"],
      errorLimit: 1,
      hibpCheck: false,
    });

    const result = await validator.validate("12345");
    expect(result.isValid).toBe(false);
    expect(result.errors).toHaveLength(1); // Stops at error limit
  });

  it("should stop at error limit after input validation", async () => {
    const validator = new PasswordValidator({
      minLength: "invalid" as any,
      maxLength: "invalid" as any,
      errorLimit: 1,
      hibpCheck: false,
    });

    const result = await validator.validate("");
    expect(result.isValid).toBe(false);
    expect(result.errors).toHaveLength(1);
  });

  it("should skip the blocklist scan once the password exceeds maxLength", async () => {
    const validator = new PasswordValidator({
      minLength: 5,
      maxLength: 10,
      blocklist: ["test"],
      errorLimit: 2,
      hibpCheck: false,
    });

    const result = await validator.validate("thisisaverylongpasswordtest");
    expect(result).toEqual({
      isValid: false,
      errorCodes: ["TOO_LONG"],
      errors: ["Password must not exceed 10 characters."],
    });
  });

  it("should not call HIBP once the password exceeds maxLength", async () => {
    const validator = new PasswordValidator({ maxLength: 10 });

    const result = await validator.validate("thisisaverylongpassword");
    expect(result.errors).toEqual(["Password must not exceed 10 characters."]);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("should apply the default maxLength when none is configured", async () => {
    const validator = new PasswordValidator({ blocklist: ["password"] });

    const start = performance.now();
    const result = await validator.validate("a".repeat(2_000_000));
    const elapsed = performance.now() - start;

    expect(result).toEqual({
      isValid: false,
      errorCodes: ["TOO_LONG"],
      errors: ["Password must not exceed 100000 characters."],
    });
    // Neither the blocklist scan nor the breach lookup runs on oversized input
    expect(elapsed).toBeLessThan(2000);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("should not hash an oversized input whose trimmed form is within maxLength", async () => {
    const padded = " ".repeat(200_000) + "Xq9!unbreached-long-phrase";
    const digest = vi.spyOn(crypto.subtle, "digest");

    const result = await new PasswordValidator({ minLength: 8 }).validate(padded);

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
    const validator = new PasswordValidator({ minLength: 15, blocklist: ["short"] });
    const trim = vi.spyOn(String.prototype, "trim");
    const iterate = vi.spyOn(String.prototype, Symbol.iterator);

    const result = await validator.validate(oversized);

    const trimCalls = trim.mock.calls.length;
    const iterateCalls = iterate.mock.calls.length;
    trim.mockRestore();
    iterate.mockRestore();

    expect(result).toEqual({
      isValid: false,
      errorCodes: ["TOO_LONG"],
      errors: ["Password must not exceed 100000 characters."],
    });
    expect(trimCalls).toBe(0);
    expect(iterateCalls).toBe(0);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("should accept a password of exactly the default maxLength", async () => {
    const validator = new PasswordValidator({ hibpCheck: false });
    expect(await validator.validate("a".repeat(100_000))).toEqual({ isValid: true, errorCodes: [], errors: [] });
    expect((await validator.validate("a".repeat(100_001))).isValid).toBe(false);
  });

  it("should reject a breached credential whichever form of it is breached", async () => {
    const padded = "  Xq9!unbreached-long-phrase  ";
    const paddedSha1 = await generateSHA1(padded);
    // Only the whitespace-preserving form is listed as breached
    global.fetch = vi.fn().mockImplementation(async (url: string) => ({
      ok: true, status: 200,
      text: async () =>
        url.endsWith(paddedSha1.substring(0, 5)) ? `${paddedSha1.substring(5)}:7` : "0000000000000000000000000000000000A:0",
    }));

    const result = await new PasswordValidator({ minLength: 8 }).validate(padded);
    expect(result).toEqual({
      isValid: false,
      errorCodes: ["COMPROMISED"],
      errors: ["Password has been compromised in a data breach."],
    });
  });

  it("should apply every check to the trimmed password by default", async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, text: async () => "0000000000000000000000000000000000A:0" } as Response);
    const validator = new PasswordValidator({ minLength: 15 });

    // 15 characters only when the surrounding whitespace is counted
    const result = await validator.validate("       a       ");
    expect(result.isValid).toBe(false);
    expect(result.errors).toContain("Password must be at least 15 characters.");

    // The breach lookup covers the trimmed password ("password" => 5BAA6...)
    // and the original input, since the application may store either one
    vi.mocked(global.fetch).mockClear();
    await validator.validate("  password  ", { minLength: 8 });
    const originalSha1 = await generateSHA1("  password  ");
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(global.fetch).toHaveBeenCalledWith(
      "https://api.pwnedpasswords.com/range/5BAA6",
      expect.anything()
    );
    expect(global.fetch).toHaveBeenCalledWith(
      `https://api.pwnedpasswords.com/range/${originalSha1.substring(0, 5)}`,
      expect.anything()
    );
  });

  it("should keep surrounding whitespace when trimWhitespace is false", async () => {
    const validator = new PasswordValidator({
      minLength: 15,
      trimWhitespace: false,
      hibpCheck: false,
    });

    expect(await validator.validate("       a       ")).toEqual({ isValid: true, errorCodes: [], errors: [] });
  });

  it("should not let separate validator instances supersede each other's debounced checks", async () => {
    vi.useFakeTimers();
    try {
      global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, text: async () => "0000000000000000000000000000000000A:0" } as Response);
      const options = { minLength: 8, hibpDebounceMs: 50 };
      const first = new PasswordValidator(options).validate("first-user-password");
      const second = new PasswordValidator(options).validate("second-user-password");

      await vi.advanceTimersByTimeAsync(60);

      expect(await first).toEqual({ isValid: true, errorCodes: [], errors: [] });
      expect(await second).toEqual({ isValid: true, errorCodes: [], errors: [] });
      expect(global.fetch).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("should stop at error limit after blocklist validation", async () => {
    const validator = new PasswordValidator({
      minLength: 20,
      blocklist: ["test", "password", "admin"],
      errorLimit: 2,
      hibpCheck: false,
    });

    const result = await validator.validate("testpassword");
    expect(result.isValid).toBe(false);
    expect(result.errors).toHaveLength(2);
  });

  it("should stop at error limit exactly after maxLength check", async () => {
    const validator = new PasswordValidator({
      maxLength: 5,
      errorLimit: 1,
      hibpCheck: false,
    });

    const result = await validator.validate("toolongpassword");
    expect(result.isValid).toBe(false);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain("Password must not exceed 5 characters.");
  });

  it("should check password against HIBP by default", async () => {
    // SHA1("password") = 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8
    // First 5 chars: 5BAA6, remaining: 1E4C9B93F3F0682250B6CF8331B7EE68FD8
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true, status: 200,
      text: async () => "1E4C9B93F3F0682250B6CF8331B7EE68FD8:1337",
    } as Response);

    const validator = new PasswordValidator({
      minLength: 8,
    });

    const result = await validator.validate("password");
    expect(result.isValid).toBe(false);
    expect(result.errors).toContain("Password has been compromised in a data breach.");
  });

  it("should allow disabling HIBP check", async () => {
    const validator = new PasswordValidator({
      minLength: 8,
      hibpCheck: false,
    });

    const result = await validator.validate("password");
    expect(result.isValid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it("should handle HIBP API errors gracefully", async () => {
    // Mock HIBP API failure
    global.fetch = vi.fn().mockRejectedValueOnce(new Error("Network error"));

    const validator = new PasswordValidator({
      minLength: 8,
    });

    const result = await validator.validate("testpassword123");
    expect(result.isValid).toBe(false);
    expect(result.errors).toContain("Unable to verify password against breach database. Please try again later.");
  });

  it("should use debounced HIBP validator when hibpDebounceMs is set", async () => {
    // SHA1("password") suffix check
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true, status: 200,
      text: async () => "1E4C9B93F3F0682250B6CF8331B7EE68FD8:1337",
    } as Response);

    const validator = new PasswordValidator({
      minLength: 8,
      hibpDebounceMs: 10,
    });

    const result = await validator.validate("password");
    expect(result.isValid).toBe(false);
    expect(result.errors).toContain("Password has been compromised in a data breach.");
  });
});
