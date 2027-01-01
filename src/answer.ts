const citationLine = /^\[\d+\]\s+[\w.-]+\.(?:md|pdf|txt)$/i;

export function makeAnswerPresentable(answer: string): string {
  const trimmed = answer.trim();
  const lines = trimmed.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

  if (!trimmed || lines.every((line) => citationLine.test(line))) {
    return "I couldn't produce a direct answer from the retrieved excerpts. Please check the reference documents listed below.";
  }

  return trimmed;
}
