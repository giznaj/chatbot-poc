import MiniSearch from 'minisearch';

export interface KnowledgeFile {
  path: string;
  name: string;
}

export interface KnowledgeChunk {
  id: string;
  name: string;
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

export function chunkDocument(file: KnowledgeFile, content: string): KnowledgeChunk[] {
  const normalized = content.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];

  const chunks: KnowledgeChunk[] = [];
  let start = 0;
  let chunk = 0;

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
        name: file.name,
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

  return chunks;
}

export function createKnowledgeIndex(chunks: KnowledgeChunk[]) {
  const index = new MiniSearch<KnowledgeChunk>({
    fields: ['text', 'name'],
    storeFields: ['id', 'name', 'path', 'text', 'chunk'],
    searchOptions: {
      boost: { name: 2 },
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
  const matches = index.search(question);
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
