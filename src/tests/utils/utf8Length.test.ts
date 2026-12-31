// src\tests\utils\utf8Length.test.ts

import { describe, it, expect } from 'vitest';
import { getCodePointLength } from '../../utils/utf8Length';

describe('getCodePointLength', () => {
  it('should count ASCII characters correctly', () => {
    expect(getCodePointLength('hello')).toBe(5);
    expect(getCodePointLength('12345')).toBe(5);
    expect(getCodePointLength('hello world')).toBe(11);
    expect(getCodePointLength(' ')).toBe(1);
  });

  it('should count emoji characters correctly', () => {
    expect(getCodePointLength('👋')).toBe(1);
    expect(getCodePointLength('hello 👋')).toBe(7);
    expect(getCodePointLength('👍🏾')).toBe(2); // Family emoji (combined emoji)
    expect(getCodePointLength('👨‍👩‍👧‍👦')).toBe(7); // Family emoji (combined emoji)
  });

  it('should count non-ASCII Unicode characters correctly', () => {
    expect(getCodePointLength('こんにちは')).toBe(5); // Japanese
    expect(getCodePointLength('привет')).toBe(6);     // Russian
    expect(getCodePointLength('안녕하세요')).toBe(5);  // Korean
  });

  it('should handle empty strings', () => {
    expect(getCodePointLength('')).toBe(0);
  });

  it('should handle mixed character types', () => {
    expect(getCodePointLength('hello 世界 👋')).toBe(10);
    expect(getCodePointLength('123 こん 👨‍👩‍👧‍👦 abc')).toBe(18);
  });
}); 