import { describe, expect, it } from 'vitest';
import { createManifest } from './build-knowledge-manifest.mjs';

describe('knowledge manifest', () => {
  it('includes only supported documents and creates stable public paths', () => {
    expect(
      createManifest(['booking.pdf', 'sop.txt', 'training/guide.md', 'notes.json']),
    ).toEqual([
      { path: 'knowledge/booking.pdf', name: 'booking.pdf' },
      { path: 'knowledge/sop.txt', name: 'sop.txt' },
      { path: 'knowledge/training/guide.md', name: 'guide.md' },
    ]);
  });

  it('rejects a fourth supported document so a held-out case cannot be indexed by mistake', () => {
    expect(() =>
      createManifest([
        'passenger_policies.md',
        'booking_user_guide.md',
        'faq.md',
        'extra_reference.txt',
        'rag_evaluation_questions.json',
      ]),
    ).toThrow(/only the three approved airline reference documents/);
  });
});
