import { describe, expect, it } from 'vitest';
import { makeAnswerPresentable } from './answer';

const bookingEvidence = [
  {
    number: 1,
    name: 'booking_user_guide.md',
    path: 'knowledge/booking_user_guide.md',
    text: 'Open the booking page and select a route, direction, and available departure. Choose a fare.',
  },
];

describe('generated answer presentation', () => {
  it('replaces a citations-only response with an honest fallback', () => {
    expect(makeAnswerPresentable('[1] faq.md\n\n[2] faq.md', bookingEvidence)).toMatch(
      /couldn't produce a reliable summary/,
    );
  });

  it('replaces repeated or unsupported model text with retrieved evidence', () => {
    const answer =
      'The provided information is accurate and relevant to the question. ' +
      'The provided information is accurate and relevant to the question.';
    const result = makeAnswerPresentable(answer, bookingEvidence);

    expect(result).toMatch(/couldn't produce a reliable summary/);
    expect(result).toContain('Open the booking page');
  });

  it('replaces model output formatted as fabricated question records', () => {
    const answer =
      '[FIN-001]\n\nQuestion: What is the total for this ticket?\n\n' +
      '[FIN-002]\n\nQuestion: What steps should I follow to buy a ticket?';

    expect(makeAnswerPresentable(answer, bookingEvidence)).toContain('Open the booking page');
  });

  it('rejects a plausible-sounding response with copied headings and unsupported extra steps', () => {
    const answer =
      '## Fly a CloudHopper Airline [BKG-001] 1. Open the demo booking page. ' +
      '2. Select a flight from the fictional route catalogue. 3. Follow the sign-up process.';

    expect(makeAnswerPresentable(answer, bookingEvidence)).toContain('Open the booking page');
  });

  it('formats only the best excerpt and removes raw Markdown', () => {
    const evidence = [
      {
        ...bookingEvidence[0],
        text: '## Book a flight [BKG-001] **Open the booking page.**',
      },
      {
        ...bookingEvidence[0],
        number: 2,
        name: 'faq.md',
        path: 'knowledge/faq.md',
        text: '## Unrelated check-in policy [CHK-001] Check-in closes 60 minutes before departure.',
      },
    ];
    const result = makeAnswerPresentable('[Evidence 2]', evidence);

    expect(result).toContain('Book a flight [BKG-001] Open the booking page.');
    expect(result).not.toContain('**');
    expect(result).not.toContain('Unrelated check-in policy');
  });

  it('keeps numbered booking steps on separate lines in the fallback', () => {
    const evidence = [
      {
        ...bookingEvidence[0],
        text: '## Book a flight [BKG-001] 1. Open the booking page. 2. Select a route. 3. Choose a fare.',
      },
    ];
    const result = makeAnswerPresentable('[Evidence 1]', evidence);

    expect(result).toContain('[BKG-001]\n1. Open the booking page.');
    expect(result).toContain('\n2. Select a route.');
    expect(result).toContain('\n3. Choose a fare.');
  });

  it('preserves a substantive answer', () => {
    expect(
      makeAnswerPresentable(
        'Open the booking page, select a route, direction, and available departure, then choose a fare.',
        bookingEvidence,
      ),
    ).toBe(
      'Open the booking page, select a route, direction, and available departure, then choose a fare.',
    );
  });

  it('preserves a concise abstention when the sources do not specify an answer', () => {
    const answer = 'The available airline documents do not specify that.';
    expect(makeAnswerPresentable(answer, bookingEvidence)).toBe(answer);
  });
});
