// src/tests/utils/deprecation.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  warnDeprecated,
  resetDeprecationWarnings,
  CUSTOM_DISTANCE_CALCULATOR_DEPRECATION,
} from "../../utils/deprecation";
import { blocklistValidator } from "../../validators/blocklistValidator";
import { validatePassword } from "../../validatePassword";
import { PasswordValidator } from "../../utils/createPasswordValidator";

const { code, message } = CUSTOM_DISTANCE_CALCULATOR_DEPRECATION;
const calculator = () => 1;

describe("warnDeprecated", () => {
  beforeEach(() => resetDeprecationWarnings());
  afterEach(() => vi.restoreAllMocks());

  it("should emit a Node.js DeprecationWarning once per code", () => {
    const emit = vi.spyOn(process, "emitWarning").mockImplementation(() => {});
    warnDeprecated("TEST_A", "a is deprecated");
    warnDeprecated("TEST_A", "a is deprecated");
    warnDeprecated("TEST_B", "b is deprecated");

    expect(emit).toHaveBeenCalledTimes(2);
    expect(emit).toHaveBeenNthCalledWith(1, "a is deprecated", {
      type: "DeprecationWarning",
      code: "TEST_A",
    });
  });

  it("should fall back to console.warn without process.emitWarning", () => {
    const original = process.emitWarning;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      (process as { emitWarning?: unknown }).emitWarning = undefined;
      warnDeprecated("TEST_C", "c is deprecated");
      warnDeprecated("TEST_C", "c is deprecated");
    } finally {
      process.emitWarning = original;
    }
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith("[DeprecationWarning] TEST_C: c is deprecated");
  });
});

describe("customDistanceCalculator deprecation", () => {
  let emit: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    resetDeprecationWarnings();
    emit = vi.spyOn(process, "emitWarning").mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  const expectWarnedOnce = () => {
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith(message, { type: "DeprecationWarning", code });
  };

  it("should warn once from the standalone validator, and keep working", () => {
    expect(
      blocklistValidator("zzexamXlezz", ["example"], { customDistanceCalculator: calculator })
    ).toEqual({
      isValid: false,
      errors: ['Password contains a substring too similar to: "example".'],
    });
    blocklistValidator("unrelated", ["example"], { customDistanceCalculator: calculator });
    expectWarnedOnce();
  });

  it("should warn from validatePassword", async () => {
    await validatePassword("a long unrelated password", {
      blocklist: ["example"],
      hibpCheck: false,
      customDistanceCalculator: calculator,
    });
    expectWarnedOnce();
  });

  it("should warn from PasswordValidator", async () => {
    await new PasswordValidator({
      blocklist: ["example"],
      hibpCheck: false,
      customDistanceCalculator: calculator,
    }).validate("a long unrelated password");
    expectWarnedOnce();
  });

  it("should not warn when the option is not used", async () => {
    blocklistValidator("unrelated", ["example"], { matchingSensitivity: 0.5 });
    await validatePassword("a long unrelated password", {
      blocklist: ["example"],
      hibpCheck: false,
    });
    expect(emit).not.toHaveBeenCalled();
  });

  it("should not warn for a value that is not a function (it is reported and never called)", () => {
    const result = blocklistValidator("unrelated", ["example"], {
      customDistanceCalculator: 3 as unknown as () => number,
    });
    expect(result.isValid).toBe(false);
    expect(emit).not.toHaveBeenCalled();
  });

  it("should name the replacement options and the removal version", () => {
    expect(message).toContain("6.0.0");
    expect(message).toContain("matchingSensitivity");
    expect(message).toContain("maxEditDistance");
  });
});
