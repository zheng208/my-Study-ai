export type FocusPointInputSource = {
  id: string;
  type: "slide" | "note";
  pageNumber: number | null;
  paragraphIndex: number | null;
  title: string | null;
  text: string;
};

export type FocusPointInputConcept = {
  conceptId: string;
  name: string;
  sourceIds: string[];
};

export type FocusPointReason = string;

export type FocusPointCandidate = {
  conceptId: string;
  score: number;
  reasons: FocusPointReason[];
};

const MAX_REASONS = 3;
const MAX_FOCUS_POINTS = 3;
const EXAMPLE_KEYWORDS = ["例题", "例", "示例", "练习", "习题", "应用", "案例"];

function normalize(text: string): string {
  return text.replace(/\s+/g, "").toLowerCase();
}

function countCharOccurrences(text: string, term: string): number {
  if (!term || term.length === 0) return 0;
  let count = 0;
  let idx = 0;
  while ((idx = text.indexOf(term, idx)) !== -1) {
    count += 1;
    idx += term.length;
  }
  return count;
}

function slideTitleSignal(
  concept: FocusPointInputConcept,
  sources: Map<string, FocusPointInputSource>,
): { score: number; reason?: FocusPointReason } {
  let slideWithTitle = 0;
  let totalSlide = 0;
  const normName = normalize(concept.name);

  for (const sourceId of concept.sourceIds) {
    const source = sources.get(sourceId);
    if (!source || source.type !== "slide") continue;
    totalSlide += 1;
    if (source.title) {
      slideWithTitle += 1;
      if (normalize(source.title).includes(normName) && normName.length >= 2) {
        return {
          score: 100,
          reason: `PPT 第 ${source.pageNumber} 页作为独立标题出现`,
        };
      }
    }
  }

  if (slideWithTitle > 0) {
    return {
      score: Math.round((slideWithTitle / Math.max(totalSlide, 1)) * 80),
      reason: `关联 ${slideWithTitle} 个带标题的 PPT 页`,
    };
  }

  return { score: 0 };
}

function crossSourceSignal(
  concept: FocusPointInputConcept,
): { score: number; reason?: FocusPointReason } {
  const uniqueSources = new Set(concept.sourceIds).size;

  if (uniqueSources >= 3) {
    return { score: 100, reason: "跨多页/段落出现" };
  }
  if (uniqueSources === 2) {
    return { score: 65, reason: "关联多个来源" };
  }
  return { score: 20 };
}

function noteRepetitionSignal(
  concept: FocusPointInputConcept,
  sources: Map<string, FocusPointInputSource>,
): { score: number; reason?: FocusPointReason } {
  const normName = normalize(concept.name);
  if (normName.length < 2) return { score: 0 };

  let totalHits = 0;
  let noteParagraphs = 0;

  for (const source of sources.values()) {
    if (source.type !== "note") continue;
    noteParagraphs += 1;
    totalHits += countCharOccurrences(normalize(source.text), normName);
  }

  if (totalHits >= 3 && noteParagraphs > 0) {
    return {
      score: 100,
      reason: `笔记中重复出现 ${totalHits} 次`,
    };
  }
  if (totalHits >= 2) {
    return {
      score: 70,
      reason: `笔记中出现 ${totalHits} 次`,
    };
  }
  if (totalHits === 1) {
    return { score: 40 };
  }
  return { score: 0 };
}

function exampleCoverageSignal(
  concept: FocusPointInputConcept,
  sources: Map<string, FocusPointInputSource>,
): { score: number; reason?: FocusPointReason } {
  let examplePages = 0;

  for (const sourceId of concept.sourceIds) {
    const source = sources.get(sourceId);
    if (!source || source.type !== "slide") continue;
    const normText = normalize(source.text);
    for (const kw of EXAMPLE_KEYWORDS) {
      if (normText.includes(kw)) {
        examplePages += 1;
        break;
      }
    }
  }

  if (examplePages >= 2) {
    return {
      score: 100,
      reason: `关联 ${examplePages} 个例题/应用页`,
    };
  }
  if (examplePages === 1) {
    return {
      score: 60,
      reason: "关联例题或应用",
    };
  }
  return { score: 0 };
}

function headingLevelSignal(
  concept: FocusPointInputConcept,
  sources: Map<string, FocusPointInputSource>,
): { score: number; reason?: FocusPointReason } {
  let headingSources = 0;

  for (const sourceId of concept.sourceIds) {
    const source = sources.get(sourceId);
    if (!source) continue;

    if (source.title) {
      const normTitle = normalize(source.title);
      const normName = normalize(concept.name);

      if (
        normTitle.length <= 20 &&
        (normTitle.includes(normName) ||
          normName.includes(normTitle.replace(/^[一二三四五六七八九十]+[、.。]\s*/, "")))
      ) {
        headingSources += 1;
      }
    }
  }

  if (headingSources >= 1) {
    return { score: 100, reason: "位于课件标题层级" };
  }
  return { score: 30 };
}

export function computeFocusPoints(
  concepts: FocusPointInputConcept[],
  sourcesList: FocusPointInputSource[],
): FocusPointCandidate[] {
  const sources = new Map(sourcesList.map((s) => [s.id, s]));
  const scored: FocusPointCandidate[] = [];

  for (const concept of concepts) {
    const reasons: FocusPointReason[] = [];
    const s1 = slideTitleSignal(concept, sources);
    const s2 = crossSourceSignal(concept);
    const s3 = noteRepetitionSignal(concept, sources);
    const s4 = exampleCoverageSignal(concept, sources);
    const s5 = headingLevelSignal(concept, sources);

    const totalScore = Math.round(
      s1.score * 0.25 +
        s2.score * 0.25 +
        s3.score * 0.20 +
        s4.score * 0.20 +
        s5.score * 0.10,
    );

    for (const signal of [s1, s2, s3, s4, s5]) {
      if (signal.reason && reasons.length < MAX_REASONS) {
        reasons.push(signal.reason);
      }
    }

    scored.push({
      conceptId: concept.conceptId,
      score: totalScore,
      reasons: reasons.length > 0 ? reasons : ["基础概念"],
    });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, MAX_FOCUS_POINTS);
}
