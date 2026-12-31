// src\tests\utils\levenshteinDistance.test.ts
import { describe, it, expect } from 'vitest';
import levenshteinDistance, {
  boundedWindowDistance,
  createDistanceBuffers,
  levenshteinDistanceOfSymbols,
} from '../../utils/levenshteinDistance';

describe('levenshteinDistance', () => {
  it('should return 0 for identical strings', () => {
    expect(levenshteinDistance('hello', 'hello')).toBe(0);
    expect(levenshteinDistance('', '')).toBe(0);
    expect(levenshteinDistance('a', 'a')).toBe(0);
  });

  it('should return the correct distance for strings of different lengths', () => {
    expect(levenshteinDistance('hello', 'hell')).toBe(1);    // deletion
    expect(levenshteinDistance('hell', 'hello')).toBe(1);    // insertion
    expect(levenshteinDistance('', 'a')).toBe(1);            // insertion into empty string
    expect(levenshteinDistance('a', '')).toBe(1);            // deletion to empty string
  });

  it('should handle substitutions correctly', () => {
    expect(levenshteinDistance('cat', 'bat')).toBe(1);       // single substitution
    expect(levenshteinDistance('dog', 'fog')).toBe(1);       // single substitution
    expect(levenshteinDistance('kitten', 'sitten')).toBe(1); // single substitution
  });

  it('should handle multiple operations correctly', () => {
    expect(levenshteinDistance('sitting', 'kitten')).toBe(3);  // multiple operations
    expect(levenshteinDistance('sunday', 'saturday')).toBe(3); // multiple operations
    expect(levenshteinDistance('abc', 'def')).toBe(3);         // all substitutions
  });

  it('should handle completely different strings', () => {
    expect(levenshteinDistance('hello', 'world')).toBe(4);
    expect(levenshteinDistance('password', '12345678')).toBe(8);
  });

  it('should handle case sensitivity', () => {
    expect(levenshteinDistance('hello', 'Hello')).toBe(1);
    expect(levenshteinDistance('WORLD', 'world')).toBe(5);
  });

    it('should handle emojis as', () => {
      expect(levenshteinDistance('', '😀')).toBe(1);
      expect(levenshteinDistance('👍🏾', '')).toBe(2);
    });
});

describe('boundedWindowDistance', () => {
  it('should return the exact distance when it is within the threshold', () => {
    expect(boundedWindowDistance([...'xxpassw0rdxx'], 2, [...'password'], 2)).toBe(1);
    expect(boundedWindowDistance([...'password'], 0, [...'password'], 0)).toBe(0);
    expect(boundedWindowDistance([...'abcdef'], 0, [...'bcdefa'], 3)).toBe(2);
  });

  it('should return a value above the threshold when the distance exceeds it', () => {
    expect(boundedWindowDistance([...'abcdefgh'], 0, [...'zyxwvuts'], 3)).toBeGreaterThan(3);
    expect(boundedWindowDistance([...'password'], 0, [...'passw0rd'], 0)).toBeGreaterThan(0);
  });

  it('should match nothing for a negative or NaN threshold', () => {
    expect(boundedWindowDistance([...'same'], 0, [...'same'], -1)).toBe(Infinity);
    expect(boundedWindowDistance([...'same'], 0, [...'same'], NaN)).toBe(Infinity);
  });

  it('should treat a fractional threshold like its integer part', () => {
    expect(boundedWindowDistance([...'passw0rd'], 0, [...'password'], 1.9)).toBe(1);
    expect(boundedWindowDistance([...'p@ssw0rd'], 0, [...'password'], 1.9)).toBeGreaterThan(1.9);
  });

  it('should agree with the unbounded distance on random windows', () => {
    // Deterministic pseudo-random generator so failures are reproducible
    let seed = 12345;
    const random = (n: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed % n;
    };
    const randomSymbols = (length: number) =>
      Array.from({ length }, () => 'abc'[random(3)]);

    const sharedBuffers = createDistanceBuffers(12);
    sharedBuffers.previous.fill(-7);
    sharedBuffers.current.fill(-7);

    for (let round = 0; round < 3000; round++) {
      const termLength = 1 + random(12);
      const term = randomSymbols(termLength);
      const text = randomSymbols(termLength + random(6));
      const start = random(text.length - termLength + 1);
      const threshold = random(termLength + 2);

      const exact = levenshteinDistanceOfSymbols(text.slice(start, start + termLength), term);
      // One shared, never-cleared pair of buffers: stale contents must not matter
      const bounded = boundedWindowDistance(text, start, term, threshold, sharedBuffers);
      expect(boundedWindowDistance(text, start, term, threshold)).toBe(bounded);

      if (exact <= threshold) {
        expect(bounded).toBe(exact);
      } else {
        expect(bounded).toBeGreaterThan(threshold);
      }
    }
  });

  it('should only touch the active band of the buffers', () => {
    const term = [...'abcdefghijklmnopqrstuvwxyz0123456789'];
    const text = [...'ZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ'];
    const buffers = createDistanceBuffers(term.length);
    buffers.previous.fill(-7);
    buffers.current.fill(-7);

    // Nothing matches, so the scan stops after a few rows
    expect(boundedWindowDistance(text, 0, term, 2, buffers)).toBeGreaterThan(2);

    // Cells far outside the band (threshold 2) were never initialized
    expect(buffers.previous[term.length]).toBe(-7);
    expect(buffers.current[term.length]).toBe(-7);
    expect(buffers.previous[10]).toBe(-7);
  });

  it('should clamp a threshold larger than the term length', () => {
    expect(boundedWindowDistance([...'abc'], 0, [...'xyz'], 1000)).toBe(3);
    expect(boundedWindowDistance([...'abc'], 0, [...'xyz'], Infinity)).toBe(3);
  });

  it('should report distance 0 for an empty term', () => {
    expect(boundedWindowDistance([...'anything'], 0, [], 2)).toBe(0);
    expect(boundedWindowDistance([], 0, [], 0)).toBe(0);
  });
});
