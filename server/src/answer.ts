export type AnswerKey = {
  questionNumber: number;
  blanks: string[];
};

export function parseAnswerKey(raw: string): AnswerKey[] {
  const blocks = raw
    .split("$")
    .map((block) => block.trim())
    .filter((block) => block.length > 0);

  const results: AnswerKey[] = [];

  for (const block of blocks) {
    const match = block.match(/^(\d+)\.\s*(.*)$/s);
    if (!match) {
      continue;
    }
    const questionNumber = Number(match[1]);
    if (!Number.isFinite(questionNumber)) {
      continue;
    }
    const rest = match[2].trim();
    const parts = rest
      .split("&")
      .map((part) => part.trim())
      .filter((part) => part.length > 0);

    results.push({ questionNumber, blanks: parts });
  }

  return results;
}

export function outlineFromAnswerKey(answerKey: AnswerKey[]) {
  return answerKey.map((item) => ({
    questionNumber: item.questionNumber,
    blankCount: item.blanks.length
  }));
}

export type BlankInputType = "choice-single" | "choice-multi" | "text";

export function getBlankInputType(answer: string): BlankInputType {
  const trimmed = answer.trim().toUpperCase();
  if (/^[ABCD]$/.test(trimmed)) {
    return "choice-single";
  }
  if (/^[ABCD]{2,}$/.test(trimmed)) {
    return "choice-multi";
  }
  return "text";
}

export function normalizeChoiceAnswer(value: string) {
  const letters = value.toUpperCase().match(/[ABCD]/g) ?? [];
  const unique = Array.from(new Set(letters)).sort();
  return unique.join("");
}
