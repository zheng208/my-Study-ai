export type RetrievalSource = {
  id: string;
  type: "slide" | "note";
  pageNumber: number | null;
  paragraphIndex: number | null;
  title: string | null;
  text: string;
};

export type RetrievalResult = {
  source: RetrievalSource;
  score: number;
};

function buildTerms(text: string): string[] {
  const normalized = text.toLowerCase().replace(/\s+/g, "");
  const terms = new Set<string>();
  const chineseChunks = normalized.match(/[\u4e00-\u9fff]+/g) ?? [];
  const latinWords = normalized.match(/[a-z0-9]{2,}/g) ?? [];

  for (const word of latinWords) {
    terms.add(word);
  }

  for (const chunk of chineseChunks) {
    const characters = Array.from(chunk);

    if (characters.length === 1) {
      terms.add(characters[0]);
    }

    for (let index = 0; index < characters.length - 1; index += 1) {
      terms.add(`${characters[index]}${characters[index + 1]}`);
    }
  }

  return Array.from(terms);
}

export function retrieveSources(
  question: string,
  sources: RetrievalSource[],
  conceptNames: string[],
  topK = 5,
): RetrievalResult[] {
  const terms = buildTerms(question);
  const matchedConcepts = conceptNames.filter((name) => question.includes(name));

  if (terms.length === 0) {
    return [];
  }

  return sources
    .map((source) => {
      const text = source.text.toLowerCase();
      let score = 0;

      for (const term of terms) {
        if (text.includes(term)) {
          score += term.length >= 2 ? 2 : 1;
        }
      }

      for (const conceptName of matchedConcepts) {
        if (text.includes(conceptName.toLowerCase())) {
          score += 3;
        }
      }

      return { source, score };
    })
    .filter((result) => result.score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, topK);
}
