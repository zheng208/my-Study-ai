import type { MasteryState } from "@/lib/knowledge-types";
import type { TutorResult, TutorState } from "./types";

const ANSWER_SCORES: Record<TutorResult, number> = {
  correct: 1,
  partial: 0.6,
  incorrect: 0.2,
};

export type ResolvedTurnState = {
  state: Extract<TutorState, "awaiting_retry" | "reveal">;
  reveal: boolean;
};

export function resolveTurnState(
  result: TutorResult,
  attempt: number,
): ResolvedTurnState {
  const reveal = result === "correct" || attempt >= 2;

  return {
    state: reveal ? "reveal" : "awaiting_retry",
    reveal,
  };
}

export function calculateMasteryObservation(
  result: TutorResult,
  hintLevel: number,
  attempts: number,
): number {
  const hintPenalty = hintLevel * 0.12;
  const attemptPenalty = Math.max(attempts - 1, 0) * 0.1;
  const observation = ANSWER_SCORES[result] - hintPenalty - attemptPenalty;

  return Math.min(1, Math.max(0, observation));
}

export function updateMasteryScore(
  oldScore: number,
  observation: number,
): number {
  const normalizedOldScore = oldScore > 1 ? oldScore / 100 : oldScore;
  return Math.min(1, Math.max(0, 0.65 * normalizedOldScore + 0.35 * observation));
}

export function classifyMastery(
  score: number,
  hasMisconceptions: boolean,
): MasteryState {
  if (hasMisconceptions) {
    return "confused";
  }

  if (score >= 0.75) {
    return "mastered";
  }

  if (score >= 0.4) {
    return "fuzzy";
  }

  return "unlearned";
}
