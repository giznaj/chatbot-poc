import MiniSearch from 'minisearch';

export interface KnowledgeFile {
  path: string;
  name: string;
}

export interface KnowledgeChunk {
  id: string;
  heading: string;
  name: string;
  searchName: string;
  path: string;
  text: string;
  chunk: number;
}

export interface Evidence {
  number: number;
  name: string;
  path: string;
  text: string;
}

const CHUNK_SIZE = 900;
const CHUNK_OVERLAP = 120;
const MAX_EVIDENCE_CHARS = 6000;
const ignoredQueryWords = new Set([
  'a',
  'an',
  'and',
  'are',
  'can',
  'do',
  'for',
  'how',
  'i',
  'in',
  'is',
  'me',
  'of',
  'please',
  'should',
  'the',
  'to',
  'what',
  'when',
  'where',
  'which',
  'who',
  'would',
]);
const querySynonyms: Record<string, string[]> = {
  buy: ['book', 'booking', 'purchase'],
  book: ['booking', 'flight', 'ticket'],
  cancel: ['cancellation', 'cancellations', 'voluntary', 'refund'],
  cancellation: ['cancel', 'voluntary', 'refund'],
  cancellations: ['cancel', 'voluntary', 'refund'],
  cost: ['fee', 'price'],
  purchase: ['book', 'booking', 'buy'],
  penalty: ['fee', 'refund', 'cancellation'],
  refund: ['refundable', 'cancellation', 'cancel'],
  steps: ['guide', 'procedure'],
  ticket: ['booking', 'book', 'flight'],
};

function expandQuestion(question: string): string {
  const terms = question.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  return [...new Set(
    terms
      .filter((term) => !ignoredQueryWords.has(term))
      .flatMap((term) => [term, ...(querySynonyms[term] ?? [])]),
  )].join(' ');
}

function isBookingInstructionsQuestion(question: string): boolean {
  return (
    /\b(?:how|step|steps|procedure|process|follow)\b/i.test(question) &&
    /\b(?:book|booking|buy|purchase|ticket)\b/i.test(question)
  );
}

function isAirlineCancellationQuestion(question: string): boolean {
  return (
    /\b(?:airline|carrier|cloudhopper)\s+(?:initiated\s+)?cancel\w*/i.test(question) ||
    /\bif\s+(?:the\s+)?(?:airline|carrier|cloudhopper)\b.{0,40}\bcancel\w*/i.test(question)
  );
}

function isVoluntaryCancellationQuestion(question: string): boolean {
  return (
    /\b(?:cancel|cancellations?|refund|refundable|penalty)\b/i.test(question) &&
    !isAirlineCancellationQuestion(question)
  );
}

function isBookingInstructionsHeading(heading: string): boolean {
  return /\b(?:book|booking|buy|purchase)\b/i.test(heading) &&
    /\b(?:flight|ticket)\b/i.test(heading);
}

function isAirlineCancellationHeading(heading: string): boolean {
  return /\b(?:airline|carrier|cloudhopper)\b.*\bcancel/i.test(heading) ||
    /\bairline[- ]initiated\b/i.test(heading);
}

function cancellationHeadingRank(heading: string, voluntary: boolean): number {
  if (voluntary) {
    if (/\bvoluntary\s+cancellations?\b/i.test(heading)) return 0;
    return isAirlineCancellationHeading(heading) ? 2 : 1;
  }
  if (/\bairline[- ]initiated\b/i.test(heading)) return 0;
  return isAirlineCancellationHeading(heading) ? 1 : 2;
}

export function chunkDocument(file: KnowledgeFile, content: string): KnowledgeChunk[] {
  const chunks: KnowledgeChunk[] = [];
  const sections = content.split(/(?=^#{1,6}\s)/m).filter((section) => section.trim());
  let chunk = 0;

  for (const section of sections) {
    const heading =
      section.match(/^#{2,6}\s+(.+)$/m)?.[1]?.replace(/\s+\[[A-Z0-9-]+\]\s*$/, '').trim() ?? '';
    const normalized = section.replace(/\s+/g, ' ').trim();
    let start = 0;

    while (start < normalized.length) {
      let end = Math.min(start + CHUNK_SIZE, normalized.length);
      if (end < normalized.length) {
        const boundary = normalized.lastIndexOf(' ', end);
        if (boundary > start + CHUNK_SIZE * 0.6) end = boundary;
      }

      const text = normalized.slice(start, end).trim();
      if (text) {
        chunks.push({
          id: `${file.path}#${chunk}`,
          heading,
          name: file.name,
          searchName: file.name.replace(/[_-]/g, ' '),
          path: file.path,
          text,
          chunk,
        });
      }

      if (end >= normalized.length) break;
      const overlapStart = Math.max(end - CHUNK_OVERLAP, start + 1);
      const nextWord = normalized.indexOf(' ', overlapStart);
      start = nextWord === -1 ? overlapStart : nextWord + 1;
      chunk += 1;
    }
    chunk += 1;
  }

  return chunks;
}

export function createKnowledgeIndex(chunks: KnowledgeChunk[]) {
  const index = new MiniSearch<KnowledgeChunk>({
    fields: ['text', 'searchName', 'heading'],
    storeFields: ['id', 'heading', 'name', 'path', 'text', 'chunk'],
    searchOptions: {
      boost: { heading: 5, searchName: 4 },
      prefix: true,
      fuzzy: 0.2,
    },
  });
  index.addAll(chunks);
  return index;
}

export function findEvidence(
  index: ReturnType<typeof createKnowledgeIndex>,
  question: string,
  limit = 5,
): Evidence[] {
  const prioritizeBookingSteps = isBookingInstructionsQuestion(question);
  const prioritizeCancellation = isVoluntaryCancellationQuestion(question);
  const prioritizeAirlineCancellation =
    !prioritizeCancellation && isAirlineCancellationQuestion(question);
  const matches = index
    .search(expandQuestion(question))
    .sort((left, right) => {
      if (prioritizeBookingSteps) {
        const leftMatches = isBookingInstructionsHeading(String(left.heading ?? ''));
        const rightMatches = isBookingInstructionsHeading(String(right.heading ?? ''));
        if (leftMatches !== rightMatches) return leftMatches ? -1 : 1;
      }
      if (prioritizeCancellation || prioritizeAirlineCancellation) {
        const leftRank = cancellationHeadingRank(
          String(left.heading ?? ''),
          prioritizeCancellation,
        );
        const rightRank = cancellationHeadingRank(
          String(right.heading ?? ''),
          prioritizeCancellation,
        );
        if (leftRank !== rightRank) return leftRank - rightRank;
      }
      return right.score - left.score;
    });
  const evidence: Evidence[] = [];
  let totalChars = 0;

  for (const match of matches.slice(0, limit)) {
    const remaining = MAX_EVIDENCE_CHARS - totalChars;
    if (remaining <= 0) break;
    const text = String(match.text).slice(0, remaining);
    if (!text.trim()) continue;

    evidence.push({
      number: evidence.length + 1,
      name: String(match.name),
      path: String(match.path),
      text,
    });
    totalChars += text.length;
  }

  return evidence;
}
