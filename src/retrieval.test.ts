import { readFile } from 'node:fs/promises';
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

  it('matches purchase-ticket wording to the booking guide, not unrelated policy text', () => {
    const chunks = [
      ...chunkDocument(
        { path: 'knowledge/passenger_policies.md', name: 'passenger_policies.md' },
        'Voluntary flight changes cost 10 CC. Airport check-in closes 45 minutes before departure.',
      ),
      ...chunkDocument(
        { path: 'knowledge/booking_user_guide.md', name: 'booking_user_guide.md' },
        'Book a flight. Open the booking page. Select a route, direction, and available departure. Choose a fare.',
      ),
    ];
    const evidence = findEvidence(
      createKnowledgeIndex(chunks),
      'What steps should I follow to purchase a ticket?',
    );

    expect(evidence[0]?.path).toBe('knowledge/booking_user_guide.md');
  });

  it('ranks the actual booking guide first for the screenshot question', async () => {
    const files = [
      { path: 'knowledge/booking_user_guide.md', name: 'booking_user_guide.md' },
      { path: 'knowledge/faq.md', name: 'faq.md' },
      { path: 'knowledge/passenger_policies.md', name: 'passenger_policies.md' },
    ];
    const chunks = (
      await Promise.all(
        files.map(async (file) => {
          const contents = await readFile(new URL(`../public/${file.path}`, import.meta.url), 'utf8');
          return chunkDocument(file, contents);
        }),
      )
    ).flat();
    const evidence = findEvidence(
      createKnowledgeIndex(chunks),
      'What steps should I follow to purchase a ticket?',
    );

    expect(evidence[0]?.name).toBe('booking_user_guide.md');
    expect(evidence[0]?.text).toMatch(/Book a flight/i);
  });

  it('prefers voluntary cancellation terms over airline-initiated cancellation terms', async () => {
    const files = [
      { path: 'knowledge/faq.md', name: 'faq.md' },
      { path: 'knowledge/passenger_policies.md', name: 'passenger_policies.md' },
    ];
    const chunks = (
      await Promise.all(
        files.map(async (file) => {
          const contents = await readFile(new URL(`../public/${file.path}`, import.meta.url), 'utf8');
          return chunkDocument(file, contents);
        }),
      )
    ).flat();
    const evidence = findEvidence(
      createKnowledgeIndex(chunks),
      'how late up until my reservation can I cancel without penalty?',
    );

    expect(evidence[0]?.text).toMatch(/^## Voluntary cancellations/i);
    expect(evidence[0]?.text).toMatch(/until \*\*?24 hours before departure\*\*?/i);
    expect(evidence[0]?.text).toMatch(/Glide receives \*\*50%/);
    expect(evidence[0]?.text).toMatch(/Nimbus receives \*\*100%/);
  });

  it('keeps airline-initiated cancellation answers prioritized for airline cancellation questions', async () => {
    const files = [
      { path: 'knowledge/faq.md', name: 'faq.md' },
      { path: 'knowledge/passenger_policies.md', name: 'passenger_policies.md' },
    ];
    const chunks = (
      await Promise.all(
        files.map(async (file) => {
          const contents = await readFile(new URL(`../public/${file.path}`, import.meta.url), 'utf8');
          return chunkDocument(file, contents);
        }),
      )
    ).flat();
    const evidence = findEvidence(
      createKnowledgeIndex(chunks),
      'What happens if CloudHopper cancels my flight?',
    );

    expect(evidence[0]?.text).toMatch(/^## Airline-initiated cancellations/i);
    expect(evidence[0]?.text).toMatch(/full refund of the base fare/i);
  });

  it('returns no evidence when the index is empty', () => {
    expect(findEvidence(createKnowledgeIndex([]), 'how do I book a ticket')).toEqual([]);
  });
});
