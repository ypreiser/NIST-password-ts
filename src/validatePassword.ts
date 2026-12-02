// nist-password-validator\src\validatePassword .ts
import { lengthValidator, effectiveMaxLength } from "./validators/lengthValidator";
import { blocklistValidator } from "./validators/blocklistValidator";
import { hibpValidator, hibpValidatorForInput } from "./validators/hibpValidator";
import { debouncedHibpValidator } from "./validators/debouncedHibpValidator";
import { validateInput, validateOptions } from "./validators/inputValidator";
import { getUtf8Length } from "./utils/utf8Length";
import { ValidationOptions, ValidationResult } from "./types";

/**
 * Returns the password that the validators should actually inspect: with
 * leading/trailing whitespace removed unless `trimWhitespace` is `false`.
 */
export function normalizePasswordInput(
  password: string,
  options: ValidationOptions
): string {
  return typeof password === "string" && options.trimWhitespace !== false
    ? password.trim()
    : password;
}

/**
 * True when the input is longer than the effective maximum (the configured
 * `maxLength`, or the default). Such a password is already rejected, so the
 * expensive checks (blocklist scan, HIBP) are skipped.
 *
 * Callers pass the RAW input, before trimming: every later step that touches
 * the raw input (the HIBP check hashes it) is then bounded by `maxLength`, and
 * whitespace padding cannot be used to get an oversized input past the check.
 */
export function exceedsMaxLength(password: string, maxLength?: number): boolean {
  if (typeof password !== "string") return false;
  const max = effectiveMaxLength(maxLength);
  // UTF-16 length is between 1x and 2x the code point count, which settles
  // most cases without splitting a huge string into code points.
  if (password.length <= max) return false;
  if (password.length > 2 * max) return true;
  return getUtf8Length(password) > max;
}

/**
 * Validates a password against various criteria including length, blocklist, and breach checks.
 * @param {string} password - The password to validate.
 * @param {ValidationOptions} [options={}] - The validation options including minLength, maxLength, blocklist, scaling factors, HIBP check settings, and error limit.
 * @returns {Promise<ValidationResult>} - A promise that resolves to an object containing a boolean indicating validity and an array of error messages.
 */
async function validatePassword(
  password: string,
  options: ValidationOptions = {}
): Promise<ValidationResult> {
  const errors: string[] = [];
  const { errorLimit = Infinity } = options; // Default: No limit

  // Helper to manage error limit
  const addErrors = (newErrors: string[]) => {
    const remainingLimit = errorLimit - errors.length;
      errors.push(...newErrors.slice(0, remainingLimit));

  };

  // Raw size guard, before anything that scans, trims or copies the input.
  // Oversized input is rejected on its raw length alone: it is never trimmed,
  // split into code points, scanned against the blocklist or hashed.
  if (exceedsMaxLength(password, options.maxLength)) {
    addErrors(validateOptions(options));
    addErrors([
      `Password must not exceed ${effectiveMaxLength(
        options.maxLength
      )} characters.`,
    ]);
    return { isValid: false, errors };
  }

  // Length and blocklist checks run on the (optionally trimmed) password.
  // The breach check also covers the original input, see hibpValidatorForInput.
  const originalPassword = password;
  password = normalizePasswordInput(password, options);

  // Input validation
  const inputErrors = validateInput(password, options);
  addErrors(inputErrors);
  if (errors.length >= errorLimit) {
    return { isValid: false, errors };
  }

  // Length validation. The raw input is within the maximum here, so only the
  // minimum (which applies to the trimmed password) can still fail.
  const lengthResult = lengthValidator(
    password,
    options.minLength,
    options.maxLength
  );
  addErrors(lengthResult.errors);
  if (errors.length >= errorLimit) {
    return { isValid: false, errors };
  }

  // Blocklist validation
  if (options.blocklist) {
    const blocklistResult = blocklistValidator(password, options.blocklist, {
      trimWhitespace: options.trimWhitespace,
      matchingSensitivity: options.matchingSensitivity,
      maxEditDistance: options.maxEditDistance,
      customDistanceCalculator: options.customDistanceCalculator,
      errorLimit: errorLimit - errors.length, // Adjust error limit based on current errors
    });
    addErrors(blocklistResult.errors);
    if (errors.length >= errorLimit) {
      return { isValid: false, errors };
    }
  }

  // HIBP validation
  if (options.hibpCheck !== false) {
    const hibpResult = options.hibpDebounceMs
      ? await debouncedHibpValidator(
          password,
          options.hibpDebounceMs,
          undefined,
          originalPassword
        )
      : await hibpValidatorForInput(password, originalPassword);
    addErrors(hibpResult.errors);
  }

  return { isValid: errors.length === 0, errors };
}

export { validatePassword, lengthValidator, blocklistValidator, hibpValidator };
