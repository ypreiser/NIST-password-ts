// src/tests/index.test.ts
import { describe, it, expect } from "vitest";
import validator, * as namedExports from "../index";

describe("package entry point", () => {
  const publicNames = [
    "PasswordValidator",
    "blocklistValidator",
    "hibpValidator",
    "lengthValidator",
    "validatePassword",
  ];

  it("should expose the public API as named exports", () => {
    const names = Object.keys(namedExports).filter((name) => name !== "default");
    expect(names.sort()).toEqual(publicNames);
  });

  it("should expose the same API on the default export", () => {
    expect(Object.keys(validator).sort()).toEqual(publicNames);
    for (const name of publicNames) {
      expect(validator[name as keyof typeof validator]).toBe(
        namedExports[name as keyof typeof namedExports]
      );
    }
  });

  it("should validate through the default export", async () => {
    const result = await validator.validatePassword("short", { hibpCheck: false });
    expect(result).toEqual({
      isValid: false,
      errorCodes: ["TOO_SHORT"],
      errors: ["Password must be at least 15 characters."],
    });
  });
});
