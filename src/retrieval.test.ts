import { describe, expect, it } from 'vitest';
import { chunkDocument, createKnowledgeIndex, findEvidence } from './retrieval';

describe('knowledge retrieval', () => {
  it('chunks long documents while preserving overlap', () => {
    const text = Array.from({ length: 240 }, (_, index) => `word${index}`).join(' ');
    const chunks = chunkDocument({ path: 'knowledge/sop.txt', name: 'sop.txt' }, text);

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0].text.length).toBeLessThanOrEqual(900);
    const previousWords = chunks[0].text.split(' ');
    const nextWords = chunks[1].text.split(' ');
    let sharedWords = Math.min(previousWords.length, nextWords.length);
    while (
      sharedWords > 0 &&
      previousWords.slice(-sharedWords).join(' ') !== nextWords.slice(0, sharedWords).join(' ')
    ) {
      sharedWords -= 1;
    }
    expect(sharedWords).toBeGreaterThan(5);
  });

  it('retrieves relevant passages and bounds the evidence size', () => {
    const longPassage = 'booking confirmation ticket passenger '.repeat(600);
    const chunks = [
      ...chunkDocument({ path: 'knowledge/booking.txt', name: 'booking.txt' }, longPassage),
      ...chunkDocument(
        { path: 'knowledge/training.txt', name: 'training.txt' },
        'Cabin crew safety training procedure and emergency checklist.',
      ),
    ];
    const evidence = findEvidence(createKnowledgeIndex(chunks), 'booking ticket passenger', 12);

    expect(evidence.length).toBeGreaterThan(0);
    expect(evidence[0].path).toBe('knowledge/booking.txt');
    expect(evidence.reduce((total, item) => total + item.text.length, 0)).toBe(6000);
  });

  it('returns no evidence when the index is empty', () => {
    expect(findEvidence(createKnowledgeIndex([]), 'how do I book a ticket')).toEqual([]);
  });
});
