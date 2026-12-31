// src/tests/resultEquality.ts
// Loaded before every test file (see `setupFiles` in vite.config.mts).
import { expect } from "vitest";
import type { ValidationResult } from "../types";

/**
 * A result written without `issues`. Tests that only care about validity and
 * messages compare against this shape.
 */
export type ExpectedResult = Omit<ValidationResult, "issues">;

const hasOnlyKeys = (value: object, keys: string[]): boolean =>
  Object.keys(value).sort().join() === [...keys].sort().join();

const isResultWithIssues = (value: unknown): value is ValidationResult =>
  typeof value === "object" &&
  value !== null &&
  hasOnlyKeys(value, ["isValid", "errors", "issues"]) &&
  Array.isArray((value as ValidationResult).errors) &&
  Array.isArray((value as ValidationResult).issues);

const isResultWithoutIssues = (value: unknown): value is ExpectedResult =>
  typeof value === "object" &&
  value !== null &&
  hasOnlyKeys(value, ["isValid", "errors"]) &&
  Array.isArray((value as ExpectedResult).errors);

/**
 * Lets `toEqual` compare a real result with an expectation that leaves
 * `issues` out. Validity and messages must still match exactly, and the
 * comparison also checks the invariant every result must keep: `issues`
 * reports the same errors as `errors`, in the same order, each with a code.
 *
 * An expectation that includes `issues` is compared in full, as usual.
 */
expect.addEqualityTesters([
  function (a: unknown, b: unknown, customTesters) {
    const [actual, expected] = isResultWithIssues(a) ? [a, b] : [b, a];
    if (!isResultWithIssues(actual) || !isResultWithoutIssues(expected)) {
      return undefined; // not this case: use the default comparison
    }
    return (
      actual.isValid === expected.isValid &&
      this.equals(actual.errors, expected.errors, customTesters) &&
      actual.issues.length === actual.errors.length &&
      actual.issues.every(
        (issue, index) =>
          typeof issue.code === "string" &&
          issue.message === actual.errors[index]
      )
    );
  },
]);
