import { describe, expect, it } from 'vitest';
import { makeAnswerPresentable } from './answer';

describe('generated answer presentation', () => {
  it('replaces a citations-only response with an honest fallback', () => {
    expect(makeAnswerPresentable('[1] faq.md\n\n[2] faq.md')).toMatch(
      /couldn't produce a direct answer/,
    );
  });

  it('preserves a substantive answer', () => {
    expect(makeAnswerPresentable('The booking window is not specified in these documents.')).toBe(
      'The booking window is not specified in these documents.',
    );
  });
});
