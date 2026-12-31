// src/validators/debouncedHibpValidator.ts

import {
  hibpValidatorForInput,
  generateSHA1,
  DEFAULT_HIBP_TIMEOUT_MS,
} from "./hibpValidator";
import { createDebouncer } from "../utils/debounce";
import { ValidationResult } from "../types";
import { resultFromIssues } from "../utils/issues";

type DebouncedHibp = (
  password: string,
  originalPassword: string,
  timeoutMs: number
) => Promise<ValidationResult>;

/**
 * A set of debouncers keyed by delay value. Calls that share a cache debounce
 * each other, so a cache must only ever be shared by a single user/input.
 */
export type HibpDebouncerCache = Map<number, DebouncedHibp>;

/**
 * Error returned for a call that was replaced by a newer call with a different
 * password before the breach check ran. The password was NOT checked, so the
 * result is reported as invalid (fail closed) rather than borrowing the result
 * of the newer password.
 */
export const HIBP_SUPERSEDED_ERROR =
  "Breach check was superseded by a newer validation and was not completed.";

// Default cache used by the functional API
const defaultDebouncerCache: HibpDebouncerCache = new Map();

/**
 * Creates an isolated debouncer cache (e.g. one per PasswordValidator instance).
 */
export function createDebouncerCache(): HibpDebouncerCache {
  return new Map();
}

/**
 * Returns a debounced HIBP validator for the given delay.
 * Reuses the debouncer for the same delay value while it has calls waiting;
 * idle debouncers are removed from the cache.
 */
function getDebouncer(delayMs: number, cache: HibpDebouncerCache): DebouncedHibp {
  const existing = cache.get(delayMs);
  if (existing) return existing;

  const debouncer: DebouncedHibp = createDebouncer(
    hibpValidatorForInput,
    delayMs,
    () =>
      resultFromIssues([
        { code: "BREACH_CHECK_SUPERSEDED", message: HIBP_SUPERSEDED_ERROR },
      ]),
    // Once its timer has fired the debouncer holds no waiting call: drop it,
    // so a cache sees one entry per delay that is in use, not one per delay
    // ever used. A later call with the same delay starts a fresh debouncer.
    () => {
      if (cache.get(delayMs) === debouncer) cache.delete(delayMs);
    }
  );
  cache.set(delayMs, debouncer);
  return debouncer;
}

/**
 * Debounced wrapper around hibpValidator.
 * Groups rapid calls together and only executes after delay passes.
 *
 * Only the most recent password is checked. A call that is replaced by a newer
 * call with a different password resolves as invalid with
 * {@link HIBP_SUPERSEDED_ERROR}; it never receives the newer password's result.
 *
 * Debouncing is intended for a single input (live validation as a user types).
 * Calls sharing a cache supersede each other, so do not share the default cache
 * between users on a server: leave `hibpDebounceMs` unset there, or use one
 * `PasswordValidator` instance (which owns its own cache) per user/input.
 *
 * @param password - Password to check
 * @param delayMs - Debounce delay in milliseconds
 * @param cache - Debouncer cache to use. Defaults to a module-wide cache.
 * @param originalPassword - The untrimmed input, when it differs from `password`. Both forms are checked.
 * @param timeoutMs - Deadline in milliseconds for each lookup.
 * @returns Promise resolving to validation result
 */
export async function debouncedHibpValidator(
  password: string,
  delayMs: number,
  cache: HibpDebouncerCache = defaultDebouncerCache,
  originalPassword: string = password,
  timeoutMs: number = DEFAULT_HIBP_TIMEOUT_MS
): Promise<ValidationResult> {
  return getDebouncer(delayMs, cache)(password, originalPassword, timeoutMs);
}

/**
 * Clears the default debouncer cache. Useful for testing.
 */
export function clearDebouncerCache(): void {
  defaultDebouncerCache.clear();
}

// Re-export for convenience
export { generateSHA1 };
