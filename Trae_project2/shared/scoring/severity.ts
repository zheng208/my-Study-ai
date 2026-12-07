import type { EvidenceStatus, GapSeverity } from "../contracts/domain";

export function evidenceValue(status: EvidenceStatus): number {
  switch (status) {
    case "covered":
      return 1;
    case "partial":
      return 0.5;
    case "missing":
      return 0;
  }
}

export function computeGapSeverity(
  status: EvidenceStatus,
  critical: boolean,
): GapSeverity | null {
  if (status === "covered") return null;
  if (critical) return status === "missing" ? "high" : "medium";
  return status === "missing" ? "medium" : "low";
}
