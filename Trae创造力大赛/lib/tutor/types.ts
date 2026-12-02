import type { MasteryState } from "@/lib/knowledge-types";

export type TutorResult = "correct" | "partial" | "incorrect";

export type TutorState =
  | "question"
  | "awaiting_answer"
  | "diagnose"
  | "hint"
  | "awaiting_retry"
  | "reveal"
  | "completed";

export type TutorSource = {
  id: string;
  type: "slide" | "note";
  location: string;
  quote: string;
  note?: string;
};

export type TutorConcept = {
  id: string;
  name: string;
  summary: string;
  masteryState: MasteryState;
};

export type TutorSessionPayload = {
  sessionId: string;
  state: TutorState;
  attempt: number;
  hintLevel: number;
  concept: TutorConcept;
  question: string;
  sources: TutorSource[];
};

export type TutorDiagnosisPayload = {
  result: TutorResult;
  covered: string[];
  missing: string[];
  misconceptions: string[];
  message: string;
  explanation: string | null;
  reveal: boolean;
  state: TutorState;
  attempt: number;
  hintLevel: number;
  sources: TutorSource[];
};

export type MaterialSource = {
  id: string;
  label: string;
  text: string;
};

export type QuestionGeneration = {
  question: string;
  expectedPoints: string[];
  hints: string[];
  explanation: string;
  sourceIds: string[];
};

export type DiagnosisGeneration = {
  result: TutorResult;
  covered: string[];
  missing: string[];
  misconceptions: string[];
  hint: string;
  explanation: string;
  sourceIds: string[];
};
