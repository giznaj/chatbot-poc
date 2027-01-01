import type { Evidence } from './retrieval';

const citationLine = /^\[\d+\]\s+[\w.-]+\.(?:md|pdf|txt)$/i;
const ignoredWords = new Set([
  'about',
  'accurate',
  'available',
  'could',
  'demo',
  'does',
  'from',
  'information',
  'into',
  'only',
  'provided',
  'question',
  'relevant',
  'that',
  'the',
  'this',
  'using',
  'what',
  'when',
  'where',
  'which',
  'with',
]);

function significantWords(text: string): Set<string> {
  return new Set(
    (text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).filter((word) => !ignoredWords.has(word)),
  );
}

function isRepetitive(answer: string): boolean {
  const sentences = answer
    .split(/[.!?]+/)
    .map((sentence) => sentence.trim().toLowerCase())
    .filter(Boolean);
  return new Set(sentences).size < sentences.length;
}

function isQuestionList(answer: string): boolean {
  const questionLines = answer.match(/^\s*Question\s*:/gim) ?? [];
  return (
    questionLines.length > 1 ||
    (questionLines.length === 1 && /^\s*\[[A-Z]{2,8}-\d{3}\]\s*$/im.test(answer))
  );
}

function containsSourceScaffolding(answer: string): boolean {
  return (
    /^\s*#{1,6}\s/m.test(answer) ||
    /\[(?:Evidence\s+\d+|[A-Z]{2,8}-\d{3})\]/i.test(answer)
  );
}

function isGrounded(answer: string, evidence: Evidence[]): boolean {
  const answerWords = significantWords(answer);
  const evidenceWords = significantWords(evidence.map((item) => item.text).join(' '));
  const matchedWords = [...answerWords].filter((word) => evidenceWords.has(word)).length;
  return matchedWords >= Math.min(2, answerWords.size) && matchedWords / answerWords.size >= 0.6;
}

function isExplicitAbstention(answer: string): boolean {
  return /\b(?:do not|don't|does not|is not|are not)\b.{0,40}\b(?:specify|specified|state|mention|say|include|available)\b/i.test(
    answer,
  );
}

function evidenceFallback(evidence: Evidence[]): string {
  const excerpt = evidence[0]?.text
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s+(\d{1,2}\.)\s+/g, '\n$1 ')
    .trim();

  if (!excerpt) {
    return "I couldn't produce a reliable answer from the model. Please check the reference documents listed below.";
  }

  return `I couldn't produce a reliable summary, so here's the most relevant passage from the source:\n\n${excerpt}`;
}

export function makeAnswerPresentable(answer: string, evidence: Evidence[]): string {
  const trimmed = answer.trim();
  const lines = trimmed.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

  if (
    !trimmed ||
    lines.every((line) => citationLine.test(line)) ||
    isRepetitive(trimmed) ||
    isQuestionList(trimmed) ||
    containsSourceScaffolding(trimmed) ||
    (!isExplicitAbstention(trimmed) && !isGrounded(trimmed, evidence))
  ) {
    return evidenceFallback(evidence);
  }

  return trimmed;
}
