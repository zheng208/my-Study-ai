export type RetrievedSource = {
  sourceId: string;
  type: "slide" | "note";
  pageNumber: number | null;
  paragraphIndex: number | null;
  title: string | null;
  text: string;
  score: number;
};

function tokenize(text: string): string[] {
  const normalized = text.toLowerCase().trim();
  if (!normalized) return [];
  const tokens: string[] = [];
  let buffer = "";
  for (const ch of normalized) {
    if (/[\u4e00-\u9fa5]/.test(ch)) {
      if (buffer) {
        tokens.push(buffer);
        buffer = "";
      }
      tokens.push(ch);
    } else if (/[a-z0-9]/.test(ch)) {
      buffer += ch;
    } else {
      if (buffer) {
        tokens.push(buffer);
        buffer = "";
      }
    }
  }
  if (buffer) tokens.push(buffer);
  return tokens.filter((t) => t.length >= 2 || /[\u4e00-\u9fa5]/.test(t));
}

function keywordScore(query: string, text: string): number {
  const queryTokens = new Set(tokenize(query));
  if (queryTokens.size === 0) return 0;
  const textTokens = tokenize(text);
  if (textTokens.length === 0) return 0;
  let hits = 0;
  for (const t of textTokens) {
    if (queryTokens.has(t)) hits += 1;
  }
  const coverage = hits / queryTokens.size;
  const density = hits / Math.max(textTokens.length, 1);
  return coverage * 0.7 + density * 0.3;
}

export function retrieveTopSources(
  query: string,
  sources: Array<{
    id: string;
    type: "slide" | "note";
    pageNumber: number | null;
    paragraphIndex: number | null;
    title: string | null;
    text: string;
  }>,
  limit = 5,
): RetrievedSource[] {
  if (!query.trim() || sources.length === 0) return [];

  const scored: RetrievedSource[] = sources.map((s) => ({
    sourceId: s.id,
    type: s.type,
    pageNumber: s.pageNumber,
    paragraphIndex: s.paragraphIndex,
    title: s.title,
    text: s.text,
    score: keywordScore(query, (s.title ?? "") + " " + s.text),
  }));

  scored.sort((a, b) => b.score - a.score);

  const topScore = scored[0]?.score ?? 0;
  const cutoff = Math.max(0.05, topScore * 0.2);
  return scored.filter((s) => s.score >= cutoff).slice(0, limit);
}

export function buildRetrievedContext(
  retrieved: RetrievedSource[],
): string {
  if (retrieved.length === 0) return "";
  return retrieved
    .map((s) => {
      const label =
        s.type === "slide"
          ? `PPT ${s.pageNumber}`
          : `笔记 ${(s.paragraphIndex ?? 0) + 1}`;
      const titleLine = s.title ? `标题：${s.title}\n` : "";
      return `[来源 ID: ${s.sourceId}] ${label}\n${titleLine}${s.text
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 800)}`;
    })
    .join("\n\n");
}
