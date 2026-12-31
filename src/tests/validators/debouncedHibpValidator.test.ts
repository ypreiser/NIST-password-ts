// src/tests/validators/debouncedHibpValidator.test.ts
import {
  debouncedHibpValidator,
  clearDebouncerCache,
  createDebouncerCache,
  HIBP_SUPERSEDED_ERROR,
} from '../../validators/debouncedHibpValidator';
import { generateSHA1 } from '../../validators/hibpValidator';
import { vi, describe, beforeEach, afterEach, it, expect } from 'vitest';
import type { ValidationResult } from "../../types";

describe('Debounced HIBP Validator', () => {
  const mockFetch = (response: Partial<Response>) => {
    global.fetch = vi.fn().mockResolvedValue(response as Response);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    clearDebouncerCache();
    global.fetch = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('Debouncing Behavior', () => {
    it('should only call API once for rapid sequential calls', async () => {
      mockFetch({
        ok: true, status: 200,
        text: async () => '0000000000000000000000000000000000A:0',
      });

      const delay = 100;

      // Make 3 rapid calls
      const promise1 = debouncedHibpValidator('password1', delay);
      const promise2 = debouncedHibpValidator('password2', delay);
      const promise3 = debouncedHibpValidator('password3', delay);

      // Advance timers past debounce delay
      await vi.advanceTimersByTimeAsync(delay + 10);

      const results = await Promise.all([promise1, promise2, promise3]);

      // Superseded passwords were never checked, so they must not be reported as valid
      const superseded: ValidationResult = { isValid: false, errorCodes: ["HIBP_SUPERSEDED"], errors: [HIBP_SUPERSEDED_ERROR] };
      expect(results[0]).toEqual(superseded);
      expect(results[1]).toEqual(superseded);
      expect(results[2]).toEqual<ValidationResult>({ isValid: true, errorCodes: [], errors: [] });

      // API should only be called once
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it('should wait for debounce delay before calling API', async () => {
      mockFetch({
        ok: true, status: 200,
        text: async () => '0000000000000000000000000000000000A:0',
      });

      const delay = 200;
      const promise = debouncedHibpValidator('testpassword', delay);

      // Before delay passes
      expect(global.fetch).not.toHaveBeenCalled();

      // Advance partially
      await vi.advanceTimersByTimeAsync(100);
      expect(global.fetch).not.toHaveBeenCalled();

      // Advance past delay
      await vi.advanceTimersByTimeAsync(150);
      await promise;

      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it('should reset timer when new call arrives', async () => {
      mockFetch({
        ok: true, status: 200,
        text: async () => '0000000000000000000000000000000000A:0',
      });

      const delay = 100;

      // First call
      const promise1 = debouncedHibpValidator('password1', delay);

      // Wait 50ms (half the delay)
      await vi.advanceTimersByTimeAsync(50);
      expect(global.fetch).not.toHaveBeenCalled();

      // Second call - should reset timer
      const promise2 = debouncedHibpValidator('password2', delay);

      // Wait another 50ms - still shouldn't fire (timer reset)
      await vi.advanceTimersByTimeAsync(50);
      expect(global.fetch).not.toHaveBeenCalled();

      // Wait remaining time
      await vi.advanceTimersByTimeAsync(60);

      await Promise.all([promise1, promise2]);
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it('should call API separately for calls after debounce completes', async () => {
      mockFetch({
        ok: true, status: 200,
        text: async () => '0000000000000000000000000000000000A:0',
      });

      const delay = 100;

      // First call
      const promise1 = debouncedHibpValidator('password1', delay);
      await vi.advanceTimersByTimeAsync(delay + 10);
      await promise1;

      expect(global.fetch).toHaveBeenCalledTimes(1);

      // Second call after debounce completes
      const promise2 = debouncedHibpValidator('password2', delay);
      await vi.advanceTimersByTimeAsync(delay + 10);
      await promise2;

      expect(global.fetch).toHaveBeenCalledTimes(2);
    });
  });

  describe('Result Handling', () => {
    it('should return breach result correctly', async () => {
      const password = 'breachedpassword';
      const sha1 = await generateSHA1(password);
      const suffix = sha1.substring(5);

      mockFetch({
        ok: true, status: 200,
        text: async () => `${suffix}:1337\n0000000000000000000000000000000000C:42`,
      });

      const promise = debouncedHibpValidator(password, 50);
      await vi.advanceTimersByTimeAsync(60);

      const result = await promise;
      expect(result).toEqual<ValidationResult>({
        isValid: false,
        errorCodes: ["COMPROMISED"],
        errors: ['Password has been compromised in a data breach.'],
      });
    });

    it('should handle API errors gracefully', async () => {
      mockFetch({
        ok: false,
        status: 500,
        text: async () => 'Server error',
      });

      const promise = debouncedHibpValidator('anypassword', 50);
      await vi.advanceTimersByTimeAsync(60);

      const result = await promise;
      expect(result).toEqual<ValidationResult>({
        isValid: false,
        errorCodes: ["HIBP_UNAVAILABLE"],
        errors: ['Unable to verify password against breach database. Please try again later.'],
      });
    });

    it('should report API errors to every caller waiting on the same password', async () => {
      global.fetch = vi.fn().mockImplementation(() => {
        throw new Error('Network failure');
      });

      const promise1 = debouncedHibpValidator('password1', 50);
      const promise2 = debouncedHibpValidator('password1', 50);

      await vi.advanceTimersByTimeAsync(60);

      // hibpValidator catches errors and returns a result, so both should resolve
      const unavailable: ValidationResult = {
        isValid: false,
        errorCodes: ["HIBP_UNAVAILABLE"],
        errors: ['Unable to verify password against breach database. Please try again later.'],
      };
      expect(await Promise.all([promise1, promise2])).toEqual([unavailable, unavailable]);
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });
  });

  describe('Result isolation between passwords', () => {
    // Answers "breached" only for the range that contains the given password
    const mockBreachedOnly = async (breachedPassword: string) => {
      const sha1 = await generateSHA1(breachedPassword);
      global.fetch = vi.fn().mockImplementation(async (url: string) => ({
        ok: true, status: 200,
        text: async () => (url.endsWith(sha1.substring(0, 5)) ? `${sha1.substring(5)}:99` : '0000000000000000000000000000000000A:0'),
      }));
    };

    it('should not report a breached password as valid when a safe password follows it', async () => {
      await mockBreachedOnly('password');

      const breached = debouncedHibpValidator('password', 50);
      const safe = debouncedHibpValidator('Xq9!unbreached-long-phrase', 50);
      await vi.advanceTimersByTimeAsync(60);

      expect(await breached).toEqual<ValidationResult>({ isValid: false, errorCodes: ["HIBP_SUPERSEDED"], errors: [HIBP_SUPERSEDED_ERROR] });
      expect(await safe).toEqual<ValidationResult>({ isValid: true, errorCodes: [], errors: [] });
    });

    it('should not report a safe password as breached when a breached password follows it', async () => {
      await mockBreachedOnly('password');

      const safe = debouncedHibpValidator('Xq9!unbreached-long-phrase', 50);
      const breached = debouncedHibpValidator('password', 50);
      await vi.advanceTimersByTimeAsync(60);

      expect(await safe).toEqual<ValidationResult>({ isValid: false, errorCodes: ["HIBP_SUPERSEDED"], errors: [HIBP_SUPERSEDED_ERROR] });
      expect(await breached).toEqual<ValidationResult>({
        isValid: false,
        errorCodes: ["COMPROMISED"],
        errors: ['Password has been compromised in a data breach.'],
      });
    });

    it('should share the result between calls for the same password', async () => {
      await mockBreachedOnly('password');

      const first = debouncedHibpValidator('password', 50);
      const second = debouncedHibpValidator('password', 50);
      await vi.advanceTimersByTimeAsync(60);

      const breached: ValidationResult = {
        isValid: false,
        errorCodes: ["COMPROMISED"],
        errors: ['Password has been compromised in a data breach.'],
      };
      expect(await Promise.all([first, second])).toEqual([breached, breached]);
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it('should not let calls using separate caches supersede each other', async () => {
      await mockBreachedOnly('password');

      const breached = debouncedHibpValidator('password', 50, createDebouncerCache());
      const safe = debouncedHibpValidator('Xq9!unbreached-long-phrase', 50, createDebouncerCache());
      await vi.advanceTimersByTimeAsync(60);

      expect(await breached).toEqual<ValidationResult>({
        isValid: false,
        errorCodes: ["COMPROMISED"],
        errors: ['Password has been compromised in a data breach.'],
      });
      expect(await safe).toEqual<ValidationResult>({ isValid: true, errorCodes: [], errors: [] });
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });
  });

  describe('Zero Delay', () => {
    it('should work with zero delay (immediate execution)', async () => {
      mockFetch({
        ok: true, status: 200,
        text: async () => '0000000000000000000000000000000000A:0',
      });

      const promise = debouncedHibpValidator('password1', 0);

      // Zero delay still requires timer to fire
      await vi.advanceTimersByTimeAsync(1);

      const result = await promise;
      expect(result).toEqual<ValidationResult>({ isValid: true, errorCodes: [], errors: [] });
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });
  });
});
