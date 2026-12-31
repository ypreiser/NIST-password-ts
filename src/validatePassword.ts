// nist-password-validator\src\validatePassword .ts
import {
  lengthValidator,
  lengthIssues,
  tooLongIssue,
  effectiveMaxLength,
} from "./validators/lengthValidator";
import {
  blocklistValidator,
  matchBlocklist,
} from "./validators/blocklistValidator";
import {
  hibpValidator,
  hibpValidatorForInput,
  isValidHibpTimeout,
  DEFAULT_HIBP_TIMEOUT_MS,
} from "./validators/hibpValidator";
import {
  debouncedHibpValidator,
  HibpDebouncerCache,
} from "./validators/debouncedHibpValidator";
import {
  inputIssues,
  optionIssues,
  isValidHibpDebounce,
  isValidBlocklist,
  effectiveErrorLimit,
} from "./validators/inputValidator";
import { getCodePointLength } from "./utils/utf8Length";
import { toMessages } from "./utils/issues";
import {
  ValidationIssue,
  ValidationOptions,
  ValidationResult,
} from "./types";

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
  return getCodePointLength(password) > max;
}

/**
 * The validation pipeline shared by `validatePassword` and `PasswordValidator`,
 * so both entry points apply the same defaults and the same checks.
 *
 * @param password - The password to validate.
 * @param options - The validation options.
 * @param hibpDebouncers - Debounce state for HIBP lookups. Defaults to the module-wide cache.
 */
export async function runValidation(
  password: string,
  options: ValidationOptions = {},
  hibpDebouncers?: HibpDebouncerCache
): Promise<ValidationResult> {
  // `errors` and `issues` report the same failures: one issue per message
  const issues: ValidationIssue[] = [];
  const errorLimit = effectiveErrorLimit(options.errorLimit);
  // Validity is tracked separately from the reported errors: `errorLimit`
  // only limits how many messages are returned, never whether a check failed.
  let failed = false;

  const addIssues = (newIssues: ValidationIssue[]) => {
    if (newIssues.length > 0) failed = true;
    const remainingLimit = Math.max(0, errorLimit - issues.length);
    issues.push(...newIssues.slice(0, remainingLimit));
  };
  const result = (): ValidationResult => ({
    isValid: !failed,
    errors: toMessages(issues),
    issues,
  });

  // Non-string input cannot be validated any further. Report it (with any
  // invalid options) and stop, whatever the error limit: every later step
  // assumes a string.
  if (typeof password !== "string") {
    addIssues(inputIssues(password, options));
    addIssues(optionIssues(options));
    return result();
  }

  // Raw size guard, before anything that scans, trims or copies the input.
  // Oversized input is rejected on its raw length alone: it is never trimmed,
  // split into code points, scanned against the blocklist or hashed.
  if (exceedsMaxLength(password, options.maxLength)) {
    addIssues(optionIssues(options));
    addIssues([tooLongIssue(effectiveMaxLength(options.maxLength))]);
    return result();
  }

  // Length and blocklist checks run on the (optionally trimmed) password.
  // The breach check also covers the original input, see hibpValidatorForInput.
  const originalPassword = password;
  password = normalizePasswordInput(password, options);

  // Input validation
  addIssues(inputIssues(password, options));
  if (issues.length >= errorLimit) {
    return result();
  }

  // Length validation. The raw input is within the maximum here, so only the
  // minimum (which applies to the trimmed password) can still fail. Invalid
  // limits were already reported by validateInput.
  addIssues(lengthIssues(password, options.minLength, options.maxLength));
  if (issues.length >= errorLimit) {
    return result();
  }

  // Blocklist validation. A blocklist that is not an array of strings was
  // already reported by validateInput; the result is invalid either way.
  if (Array.isArray(options.blocklist) && isValidBlocklist(options.blocklist)) {
    // Options were validated above; matchBlocklist still falls back to exact
    // matching for any unusable tolerance and never calls a non-function.
    const blocklistResult = matchBlocklist(password, options.blocklist, {
      trimWhitespace: options.trimWhitespace,
      matchingSensitivity: options.matchingSensitivity,
      maxEditDistance: options.maxEditDistance,
      customDistanceCalculator: options.customDistanceCalculator,
      errorLimit: errorLimit - issues.length, // Adjust error limit based on current errors
    });
    addIssues(blocklistResult.issues);
    if (issues.length >= errorLimit) {
      return result();
    }
  }

  // HIBP validation
  if (options.hibpCheck !== false) {
    const timeoutMs = isValidHibpTimeout(options.hibpTimeoutMs)
      ? options.hibpTimeoutMs
      : DEFAULT_HIBP_TIMEOUT_MS;
    // An invalid delay was reported by validateInput; it is never handed to a
    // timer or used as a debouncer cache key.
    const hibpResult =
      isValidHibpDebounce(options.hibpDebounceMs) && options.hibpDebounceMs > 0
      ? await debouncedHibpValidator(
          password,
          options.hibpDebounceMs,
          hibpDebouncers,
          originalPassword,
          timeoutMs
        )
      : await hibpValidatorForInput(password, originalPassword, timeoutMs);
    addIssues(hibpResult.issues);
  }

  return result();
}

/**
 * Validates a password against various criteria including length, blocklist, and breach checks.
 * @param {string} password - The password to validate.
 * @param {ValidationOptions} [options={}] - The validation options including minLength, maxLength, blocklist, scaling factors, HIBP check settings, and error limit.
 * @returns {Promise<ValidationResult>} - A promise that resolves to an object containing a boolean indicating validity, an array of error messages and the same errors as machine-readable issues (`issues[i].code`).
 */
async function validatePassword(
  password: string,
  options: ValidationOptions = {}
): Promise<ValidationResult> {
  return runValidation(password, options);
}

export { validatePassword, lengthValidator, blocklistValidator, hibpValidator };
