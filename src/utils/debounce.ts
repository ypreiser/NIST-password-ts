// src/utils/debounce.ts

type PendingCall<T, A extends unknown[]> = {
  args: A;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
};

const sameArgs = (a: unknown[], b: unknown[]): boolean =>
  a.length === b.length && a.every((value, i) => Object.is(value, b[i]));

/**
 * Creates a debounced version of an async function.
 *
 * Only the last call in a burst is executed. Earlier calls made with the SAME
 * arguments share its result. Earlier calls made with DIFFERENT arguments are
 * settled with `onSuperseded(...theirArgs)` and never receive a result that was
 * computed for someone else's arguments.
 *
 * @param fn - The async function to debounce
 * @param delay - Delay in milliseconds
 * @param onSuperseded - Produces the value for a call that was replaced by a newer call with different arguments
 * @param onIdle - Called when the timer fires and no call is waiting any more. The function being run may still be in flight; its callers are settled by it alone, so the debouncer can be dropped
 * @returns Debounced function that returns a promise
 */
export function createDebouncer<T, A extends unknown[]>(
  fn: (...args: A) => Promise<T>,
  delay: number,
  onSuperseded: (...args: A) => T,
  onIdle?: () => void
): (...args: A) => Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  let pendingCalls: PendingCall<T, A>[] = [];

  return (...args: A): Promise<T> => {
    return new Promise((resolve, reject) => {
      // Clear any existing timeout
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }

      // Settle earlier callers whose arguments differ from this call: the
      // result of this call does not apply to them.
      pendingCalls = pendingCalls.filter((call) => {
        if (sameArgs(call.args, args)) return true;
        try {
          call.resolve(onSuperseded(...call.args));
        } catch (error) {
          call.reject(error);
        }
        return false;
      });

      pendingCalls.push({ args, resolve, reject });

      // Set new timeout
      timeoutId = setTimeout(async () => {
        const callsToNotify = pendingCalls;
        pendingCalls = [];
        timeoutId = null;
        onIdle?.();

        try {
          const result = await fn(...args);
          callsToNotify.forEach((call) => call.resolve(result));
        } catch (error) {
          callsToNotify.forEach((call) => call.reject(error));
        }
      }, delay);
    });
  };
}
