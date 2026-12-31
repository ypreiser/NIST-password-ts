// src/tests/resultEquality.test.ts
// The comparison in resultEquality.ts must not hide a real mismatch.
import { describe, it, expect } from "vitest";
import type { ValidationResult } from "../types";

describe("result equality in tests", () => {
  const actual: ValidationResult = {
    isValid: false,
    errors: ["Password must be at least 8 characters."],
    issues: [
      {
        code: "TOO_SHORT",
        message: "Password must be at least 8 characters.",
        minLength: 8,
      },
    ],
  };

  it("should accept an expectation that leaves issues out", () => {
    expect(actual).toEqual({ isValid: false, errors: actual.errors });
  });

  it("should reject a different validity or message", () => {
    expect(actual).not.toEqual({ isValid: true, errors: actual.errors });
    expect(actual).not.toEqual({ isValid: false, errors: ["Other message."] });
    expect(actual).not.toEqual({ isValid: false, errors: [] });
  });

  it("should reject a result whose issues do not match its errors", () => {
    const expected = { isValid: false, errors: actual.errors };

    expect({ ...actual, issues: [] }).not.toEqual(expected);
    expect({
      ...actual,
      issues: [{ ...actual.issues[0], message: "Other message." }],
    }).not.toEqual(expected);
  });

  it("should compare issues in full when the expectation includes them", () => {
    expect(actual).toEqual({ ...actual });
    expect(actual).not.toEqual({
      ...actual,
      issues: [{ ...actual.issues[0], minLength: 9 }],
    });
  });
});
