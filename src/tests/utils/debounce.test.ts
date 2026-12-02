// src/tests/utils/debounce.test.ts
import { createDebouncer } from '../../utils/debounce';
import { vi, describe, beforeEach, afterEach, it, expect } from 'vitest';

describe('createDebouncer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should reject pending promises with the same arguments when function throws', async () => {
    const throwingFn = vi.fn().mockRejectedValue(new Error('Test error'));
    const debounced = createDebouncer<string, [string]>(throwingFn, 100, () => 'superseded');

    const errors: Error[] = [];
    const promise1 = debounced('arg').catch((e) => { errors.push(e); });
    const promise2 = debounced('arg').catch((e) => { errors.push(e); });

    await vi.advanceTimersByTimeAsync(110);
    await Promise.all([promise1, promise2]);

    expect(errors.map((e) => e.message)).toEqual(['Test error', 'Test error']);
    expect(throwingFn).toHaveBeenCalledTimes(1);
  });

  it('should share one result between pending calls with the same arguments', async () => {
    const mockFn = vi.fn().mockResolvedValue('result');
    const debounced = createDebouncer<string, [string]>(mockFn, 100, () => 'superseded');

    const promise1 = debounced('arg');
    const promise2 = debounced('arg');

    await vi.advanceTimersByTimeAsync(110);

    expect(await Promise.all([promise1, promise2])).toEqual(['result', 'result']);
    expect(mockFn).toHaveBeenCalledTimes(1);
  });

  it('should never give a caller the result computed for different arguments', async () => {
    const mockFn = vi.fn(async (arg: string) => `result:${arg}`);
    const debounced = createDebouncer(mockFn, 100, (arg) => `superseded:${arg}`);

    const promise1 = debounced('arg1');
    const promise2 = debounced('arg2');

    // The superseded call settles immediately, without waiting for the delay
    expect(await promise1).toBe('superseded:arg1');

    await vi.advanceTimersByTimeAsync(110);

    expect(await promise2).toBe('result:arg2');
    expect(mockFn).toHaveBeenCalledTimes(1);
    expect(mockFn).toHaveBeenCalledWith('arg2'); // Last call wins
  });

  it('should supersede same-argument callers too when a different argument arrives', async () => {
    const mockFn = vi.fn(async (arg: string) => `result:${arg}`);
    const debounced = createDebouncer(mockFn, 100, (arg) => `superseded:${arg}`);

    const promises = [debounced('a'), debounced('a'), debounced('b')];
    await vi.advanceTimersByTimeAsync(110);

    expect(await Promise.all(promises)).toEqual(['superseded:a', 'superseded:a', 'result:b']);
  });

  it('should let an in-flight call keep its own result when a new call arrives', async () => {
    const mockFn = vi.fn(
      (arg: string) => new Promise<string>((resolve) => setTimeout(() => resolve(`result:${arg}`), 500))
    );
    const debounced = createDebouncer(mockFn, 100, (arg) => `superseded:${arg}`);

    const promise1 = debounced('arg1');
    await vi.advanceTimersByTimeAsync(110); // arg1 is now in flight
    const promise2 = debounced('arg2');
    await vi.advanceTimersByTimeAsync(1000);

    expect(await promise1).toBe('result:arg1');
    expect(await promise2).toBe('result:arg2');
  });

  it('should reject a superseded caller when onSuperseded throws', async () => {
    const debounced = createDebouncer<string, [string]>(vi.fn().mockResolvedValue('result'), 100, () => {
      throw new Error('superseded');
    });

    const promise1 = debounced('arg1').catch((e: Error) => e.message);
    const promise2 = debounced('arg2');
    await vi.advanceTimersByTimeAsync(110);

    expect(await promise1).toBe('superseded');
    expect(await promise2).toBe('result');
  });
});
