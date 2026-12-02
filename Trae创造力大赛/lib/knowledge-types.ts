export type MasteryState = "unlearned" | "fuzzy" | "confused" | "mastered";

export type KnowledgeSource = {
  id: string;
  type: "slide" | "note";
  location: string;
  quote: string;
  note?: string;
};

export type KnowledgeConcept = {
  id: string;
  name: string;
  summary: string;
  masteryState: MasteryState;
  masteryScore: number;
  sources: KnowledgeSource[];
};

export type KnowledgeFocusPoint = {
  conceptId: string;
  score: number;
  level: "high" | "medium" | "low";
  reasons: string[];
};

export type KnowledgeCourse = {
  id: string;
  name: string;
  meta: string;
  concepts: KnowledgeConcept[];
  focusPoints?: KnowledgeFocusPoint[];
};
