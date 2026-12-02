// src\validators\hibpValidator.ts

import { ValidationResult } from "../types";
const API_URL = "https://api.pwnedpasswords.com/range/";

/** Deadline for one HIBP lookup (request and response body) when `hibpTimeoutMs` is not configured. */
export const DEFAULT_HIBP_TIMEOUT_MS = 5000;

/**
 * Longest delay a timer supports (2^31 - 1 ms, about 24.8 days). Runtimes
 * treat a longer delay, or Infinity, as 1 ms, which would make a lookup fail
 * almost immediately instead of waiting longer.
 */
export const MAX_HIBP_TIMEOUT_MS = 2_147_483_647;

/**
 * True when `value` is usable as an HIBP deadline: a finite number of
 * milliseconds, greater than 0 and within the range timers support.
 */
export function isValidHibpTimeout(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value > 0 &&
    value <= MAX_HIBP_TIMEOUT_MS
  );
}

/**
 * Checks if the given password has been exposed in a data breach using the Have I Been Pwned API.
 *
 * Uses k-anonymity model: only the first 5 characters of the SHA-1 hash are sent to the API,
 * ensuring the actual password is never transmitted over the network.
 *
 * @param {string} password - The password to check.
 * @param {number} [timeoutMs=5000] - Deadline in milliseconds covering the request and the response body. Must be finite, greater than 0 and at most 2147483647; any other value uses the default.
 * @returns {Promise<ValidationResult>} - Validation result indicating if password was found in breaches.
 *
 * @example
 * Check a compromised password
 * ```typescript
 * const result = await hibpValidator("password123");
 * // Returns: {
 * //   isValid: false,
 * //   errors: ["Password has been compromised in a data breach."]
 * // }
 * ```
 *
 * @example
 * Check a secure password
 * ```typescript
 * const result = await hibpValidator("MyV3ry$ecur3P@ssw0rd!");
 * // Returns: { isValid: true, errors: [] }
 * ```
 *
 * @example
 * Handle API errors gracefully
 * ```typescript
 * // If HIBP API is unavailable, returns error instead of throwing
 * const result = await hibpValidator("anypassword");
 * // May return: {
 * //   isValid: false,
 * //   errors: ["Unable to verify password against breach database. Please try again later."]
 * // }
 * ```
 */
export async function hibpValidator(
  password: string,
  timeoutMs: number = DEFAULT_HIBP_TIMEOUT_MS
): Promise<ValidationResult> {
  // One deadline for the whole lookup: the request AND the response body.
  // Aborting releases the connection; the race settles this call even when the
  // runtime (or a fetch replacement) does not react to the abort signal.
  // An unusable deadline (NaN, <= 0, Infinity, beyond the timer range) falls
  // back to the default rather than being handed to setTimeout.
  const deadlineMs = isValidHibpTimeout(timeoutMs)
    ? timeoutMs
    : DEFAULT_HIBP_TIMEOUT_MS;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error("HaveIBeenPwned lookup timed out."));
    }, deadlineMs);
  });

  const lookup = async (): Promise<boolean> => {
    const sha1 = await generateSHA1(password);
    const prefix = sha1.substring(0, 5);
    const suffix = sha1.substring(5);

    const response = await fetch(`${API_URL}${prefix}`, {
      method: "GET",
      headers: {
        "User-Agent": "NIST-password-validator-ts",
        "Add-Padding": "true",
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(
        `Failed to check password against HaveIBeenPwned API. Status: ${response.status}`
      );
    }

    const text = await response.text();
    const lines = text.split("\n");

    // Check if the suffix is present with a count > 0
    return lines.some((line) => {
      const [hashSuffix, count] = line.split(":");
      return hashSuffix.trim() === suffix && parseInt(count.trim(), 10) > 0;
    });
  };

  try {
    const pending = lookup();
    pending.catch(() => {}); // a late failure after the deadline is not unhandled
    const found = await Promise.race([pending, deadline]);

    return found
      ? {
          isValid: false,
          errors: ["Password has been compromised in a data breach."],
        }
      : { isValid: true, errors: [] };
  } catch (_error) {
    // Return a validation error instead of throwing to prevent application crashes.
    // Covers network failures, error statuses and the deadline alike.
    return {
      isValid: false,
      errors: ["Unable to verify password against breach database. Please try again later."],
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Breach check for a password that validation has trimmed.
 *
 * The application may store either form of the credential: the trimmed
 * password or the original input. Both are checked (one request when they are
 * identical), so a breached credential is rejected whichever one is stored.
 *
 * @param {string} password - The password as validated (possibly trimmed).
 * @param {string} [originalPassword=password] - The password exactly as supplied.
 * @param {number} [timeoutMs=5000] - Deadline in milliseconds for each lookup.
 * @returns {Promise<ValidationResult>} - Combined result; invalid if either form fails.
 */
export async function hibpValidatorForInput(
  password: string,
  originalPassword: string = password,
  timeoutMs: number = DEFAULT_HIBP_TIMEOUT_MS
): Promise<ValidationResult> {
  if (originalPassword === password) {
    return hibpValidator(password, timeoutMs);
  }
  const results = await Promise.all([
    hibpValidator(password, timeoutMs),
    hibpValidator(originalPassword, timeoutMs),
  ]);
  const errors = [...new Set(results.flatMap((result) => result.errors))];
  return { isValid: errors.length === 0, errors };
}

/**
 * Generates a SHA-1 hash for the given password.
 * @param {string} password - The password to hash.
 * @returns {Promise<string>} - The SHA-1 hash of the password.
 */
export async function generateSHA1(password: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(password);
  const hashBuffer = await crypto.subtle.digest("SHA-1", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray
    .map((b) => (b < 16 ? "0" : "") + b.toString(16))
    .join("")
    .toUpperCase();
}
