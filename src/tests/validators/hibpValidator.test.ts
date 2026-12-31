// nist-password-validator\src\tests\validators\hibpValidator.test.ts
import { hibpValidator, hibpValidatorForInput, generateSHA1 } from '../../validators/hibpValidator';
import { vi, describe, beforeEach, afterEach, it, expect } from 'vitest';
import type { ValidationResult } from "../../types";

describe('HIBP Password Validator', () => {
  // Test utilities
  const mockFetch = (response: Partial<Response>) => {
    global.fetch = vi.fn().mockResolvedValueOnce(response as Response);
  };

  beforeEach(() => {
    global.fetch = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Happy Path', () => {
    it('should validate a password not found in breaches', async () => {
      mockFetch({
        ok: true, status: 200,
        text: async () => '0000000000000000000000000000000000A:2\n0000000000000000000000000000000000B:3',
      });

      const result = await hibpValidator('SecurePass123!');
      expect(result).toEqual<ValidationResult>({ 
        isValid: true, 
        errorCodes: [],
        errors: [] 
      });
    });

    it('should accept a CRLF response with padding records and a trailing newline', async () => {
      mockFetch({
        ok: true, status: 200,
        text: async () =>
          '0000000000000000000000000000000000A:0\r\n0000000000000000000000000000000000B:7\r\n',
      });

      const result = await hibpValidator('AnotherSecurePass456!');
      expect(result).toEqual<ValidationResult>({ isValid: true, errorCodes: [], errors: [] });
    });

    it('should match the suffix case-insensitively', async () => {
      const password = 'password123';
      const suffix = (await generateSHA1(password)).substring(5).toLowerCase();
      mockFetch({ ok: true, status: 200, text: async () => `${suffix}:3` });

      const result = await hibpValidator(password);
      expect(result.isValid).toBe(false);
    });

    it('should correctly identify a breached password', async () => {
      const password = 'password123';
      const sha1 = await generateSHA1(password);
      const suffix = sha1.substring(5);

      mockFetch({
        ok: true, status: 200,
        text: async () => `${suffix}:1337\n0000000000000000000000000000000000C:42`,
      });

      const result = await hibpValidator(password);
      expect(result).toEqual<ValidationResult>({ 
        isValid: false, 
        errorCodes: ["COMPROMISED"],
        errors: ['Password has been compromised in a data breach.'] 
      });
    });
  });

  describe('Sad Path', () => {
    it('should handle API error responses with detailed error message', async () => {
      mockFetch({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        text: async () => 'Service temporarily unavailable',
      });

      const result = await hibpValidator('password123');
      expect(result).toEqual<ValidationResult>({
        isValid: false,
        errorCodes: ["HIBP_UNAVAILABLE"],
        errors: ['Unable to verify password against breach database. Please try again later.'],
      });
    });

    it('should handle network failures gracefully', async () => {
      global.fetch = vi.fn().mockRejectedValueOnce(
        new Error('Network connection failed')
      );

      const result = await hibpValidator('password123');
      expect(result).toEqual<ValidationResult>({
        isValid: false,
        errorCodes: ["HIBP_UNAVAILABLE"],
        errors: ['Unable to verify password against breach database. Please try again later.'],
      });
    });

    // A successful status with a body that is not a range response must not
    // pass as "not breached": the password was never actually checked.
    it.each([
      ['an empty body', ''],
      ['a whitespace-only body', '\r\n  \n'],
      ['colon-separated garbage', 'INVALID:FORMAT:EXTRA:COLONS'],
      ['an HTML error page', '<!DOCTYPE html><html><body>Bad gateway</body></html>'],
      ['a short suffix', 'ABCDE:2'],
      ['a non-numeric count', '0000000000000000000000000000000000A:many'],
      ['a negative count', '0000000000000000000000000000000000A:-1'],
      ['a valid record followed by garbage', '0000000000000000000000000000000000A:1\n<html>'],
    ])('should fail closed on %s', async (_label, body) => {
      mockFetch({ ok: true, status: 200, text: async () => body });

      const result = await hibpValidator('password123');
      expect(result).toEqual<ValidationResult>({
        isValid: false,
        errorCodes: ["HIBP_UNAVAILABLE"],
        errors: ['Unable to verify password against breach database. Please try again later.'],
      });
    });

    // Only 200 carries a complete range; a partial body with valid records
    // must not pass as "not breached".
    it.each([
      [206, '0000000000000000000000000000000000A:0'],
      [204, ''],
      [203, '0000000000000000000000000000000000A:0'],
    ])('should fail closed on HTTP %i', async (status, body) => {
      mockFetch({
        ok: true,
        status,
        headers: new Headers({ 'Content-Range': 'bytes 0-37/90000' }),
        text: async () => body,
      });

      const result = await hibpValidator('password123');
      expect(result).toEqual<ValidationResult>({
        isValid: false,
        errorCodes: ["HIBP_UNAVAILABLE"],
        errors: ['Unable to verify password against breach database. Please try again later.'],
      });
    });

    it('should handle API rate limiting', async () => {
      mockFetch({
        ok: false,
        status: 429,
        statusText: 'Too Many Requests',
        text: async () => 'Rate limit exceeded',
      });

      const result = await hibpValidator('password123');
      expect(result).toEqual<ValidationResult>({
        isValid: false,
        errorCodes: ["HIBP_UNAVAILABLE"],
        errors: ['Unable to verify password against breach database. Please try again later.'],
      });
    });
  });

  describe('Edge Cases', () => {
    it('should handle passwords with special characters correctly', async () => {
      mockFetch({
        ok: true, status: 200,
        text: async () => '0000000000000000000000000000000000A:0',
      });

      const result = await hibpValidator('!@#$%^&*()_+{}:"<>?😀');
      expect(result).toEqual<ValidationResult>({ 
        isValid: true, 
        errorCodes: [],
        errors: [] 
      });
    });

    it('should handle extremely long passwords', async () => {
      const longPassword = 'a'.repeat(1000);
      mockFetch({
        ok: true, status: 200,
        text: async () => '0000000000000000000000000000000000A:0',
      });

      const result = await hibpValidator(longPassword);
      expect(result).toEqual<ValidationResult>({ 
        isValid: true, 
        errorCodes: [],
        errors: [] 
      });
    });

    it('should handle passwords with zero occurrences in breaches', async () => {
      const password = 'UniquePassword123!';
      const sha1 = await generateSHA1(password);
      const suffix = sha1.substring(5);

      mockFetch({
        ok: true, status: 200,
        text: async () => `${suffix}:0\n0000000000000000000000000000000000C:42`,
      });

      const result = await hibpValidator(password);
      expect(result).toEqual<ValidationResult>({ 
        isValid: true, 
        errorCodes: [],
        errors: [] 
      });
    });
  });

  describe('Request deadline', () => {
    const unavailable: ValidationResult = {
      isValid: false,
      errorCodes: ["HIBP_UNAVAILABLE"],
      errors: ['Unable to verify password against breach database. Please try again later.'],
    };

    afterEach(() => {
      vi.useRealTimers();
    });

    it('should return the verification error when the request stalls', async () => {
      vi.useFakeTimers();
      global.fetch = vi.fn().mockReturnValue(new Promise(() => {})); // never settles

      const pending = hibpValidator('SecurePass123!');
      await vi.advanceTimersByTimeAsync(5001); // default deadline is 5000 ms

      expect(await pending).toEqual(unavailable);
    });

    it('should return the verification error when the response body stalls', async () => {
      vi.useFakeTimers();
      global.fetch = vi.fn().mockResolvedValue({
        ok: true, status: 200,
        text: () => new Promise<string>(() => {}), // headers arrive, body never does
      } as Response);

      const pending = hibpValidator('SecurePass123!', 300);
      await vi.advanceTimersByTimeAsync(301);

      expect(await pending).toEqual(unavailable);
    });

    // The next two use real timers: hashing is asynchronous outside the timer
    // queue, so fetch is only reached after real time has passed.
    it('should abort the request when the deadline passes', async () => {
      let signal: AbortSignal | undefined;
      let abortedAtRequest: boolean | undefined;
      global.fetch = vi.fn().mockImplementation((_url: string, init: RequestInit) => {
        signal = init.signal ?? undefined;
        abortedAtRequest = signal?.aborted;
        return new Promise(() => {});
      });

      const result = await hibpValidator('SecurePass123!', 60);

      expect(result).toEqual(unavailable);
      expect(abortedAtRequest).toBe(false);
      expect(signal?.aborted).toBe(true);
    });

    it('should not time out a lookup that completes in time, and should clear its timer', async () => {
      const clear = vi.spyOn(globalThis, 'clearTimeout');
      global.fetch = vi.fn().mockImplementation(
        () => new Promise((resolve) =>
          setTimeout(() => resolve({ ok: true, status: 200, text: async () => '0000000000000000000000000000000000A:0' }), 20))
      );

      const result = await hibpValidator('SecurePass123!', 2000);

      expect(result).toEqual<ValidationResult>({ isValid: true, errorCodes: [], errors: [] });
      expect(clear).toHaveBeenCalled();
    });

    it.each([Infinity, 2_147_483_648, NaN, 0, -5])(
      'should use the default deadline for an unsupported timeout (%s)',
      async (timeout) => {
        const delays: unknown[] = [];
        const realSetTimeout = globalThis.setTimeout;
        vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) => {
          delays.push(ms);
          return realSetTimeout(fn, ms);
        }) as typeof setTimeout);
        global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, text: async () => '0000000000000000000000000000000000A:0' } as Response);

        const result = await hibpValidator('SecurePass123!', timeout);

        expect(result).toEqual<ValidationResult>({ isValid: true, errorCodes: [], errors: [] });
        expect(delays).toEqual([5000]);
      }
    );

    it('should not raise an unhandled rejection when the request fails after the deadline', async () => {
      vi.useFakeTimers();
      const unhandled = vi.fn();
      process.on('unhandledRejection', unhandled);
      global.fetch = vi.fn().mockImplementation(
        () => new Promise((_, reject) => setTimeout(() => reject(new Error('late failure')), 1000))
      );

      const pending = hibpValidator('SecurePass123!', 300);
      await vi.advanceTimersByTimeAsync(2000);
      expect(await pending).toEqual(unavailable);

      vi.useRealTimers();
      await new Promise((resolve) => setTimeout(resolve, 20));
      process.off('unhandledRejection', unhandled);
      expect(unhandled).not.toHaveBeenCalled();
    });
  });

  describe('hibpValidatorForInput defaults', () => {
    it('should make a single lookup with the default deadline when only the password is given', async () => {
      const sha1 = await generateSHA1('password');
      global.fetch = vi.fn().mockResolvedValue({
        ok: true, status: 200,
        text: async () => `${sha1.substring(5)}:42`,
      } as Response);

      const result = await hibpValidatorForInput('password');

      expect(result).toEqual<ValidationResult>({
        isValid: false,
        errorCodes: ["COMPROMISED"],
        errors: ['Password has been compromised in a data breach.'],
      });
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it('should fail closed on an empty 200 response when only the password is given', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true, status: 200,
        text: async () => '',
      } as Response);

      const result = await hibpValidatorForInput('SecurePass123!');

      expect(result).toEqual<ValidationResult>({
        isValid: false,
        errorCodes: ["HIBP_UNAVAILABLE"],
        errors: ['Unable to verify password against breach database. Please try again later.'],
      });
    });
  });
});
