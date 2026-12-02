// src\validators\hibpValidator.ts

import { ValidationResult } from "../types";
const API_URL = "https://api.pwnedpasswords.com/range/";

/**
 * Checks if the given password has been exposed in a data breach using the Have I Been Pwned API.
 *
 * Uses k-anonymity model: only the first 5 characters of the SHA-1 hash are sent to the API,
 * ensuring the actual password is never transmitted over the network.
 *
 * @param {string} password - The password to check.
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
  password: string
): Promise<ValidationResult> {
  try {
    const sha1 = await generateSHA1(password);
    const prefix = sha1.substring(0, 5);
    const suffix = sha1.substring(5);

    const response = await fetch(`${API_URL}${prefix}`, {
      method: "GET",
      headers: {
        "User-Agent": "NIST-password-validator-ts",
        "Add-Padding": "true",
      },
    });
    if (!response.ok) {
      const errorDetails = await response.text();
      throw new Error(
        `Failed to check password against HaveIBeenPwned API. Status: ${response.status}, Details: ${errorDetails}`
      );
    }

    const text = await response.text();
    const lines = text.split("\n");

    // Filter and check if the suffix is present with a count > 0
    const found = lines.some((line) => {
      const [hashSuffix, count] = line.split(":");
      return hashSuffix.trim() === suffix && parseInt(count.trim(), 10) > 0;
    });

    return found
      ? {
          isValid: false,
          errors: ["Password has been compromised in a data breach."],
        }
      : { isValid: true, errors: [] };
  } catch (_error) {
    // Return a validation error instead of throwing to prevent application crashes
    // This allows validation to continue even if the HIBP API is unavailable
    return {
      isValid: false,
      errors: ["Unable to verify password against breach database. Please try again later."],
    };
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
 * @returns {Promise<ValidationResult>} - Combined result; invalid if either form fails.
 */
export async function hibpValidatorForInput(
  password: string,
  originalPassword: string = password
): Promise<ValidationResult> {
  if (originalPassword === password) {
    return hibpValidator(password);
  }
  const results = await Promise.all([
    hibpValidator(password),
    hibpValidator(originalPassword),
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
