export type QaCoverage = "full" | "partial" | "none";

export type QaRetrievalMode = "keyword";

export type QaCitation = {
  index: number;
  sourceId: string;
  type: "slide" | "note";
  location: string;
  quote: string;
  note: string;
};

export type QaAnswerResponse = {
  answer: string;
  coverage: QaCoverage;
  citations: QaCitation[];
  retrievalMode: QaRetrievalMode;
};
