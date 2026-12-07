import type { ProjectSnapshot, Question, RubricSnapshot } from "../../shared/contracts/domain";
import { quoteAppearsInText } from "../../shared/text/quote";

export const GROUNDING_ERRORS = {
  required: "GROUNDING_REQUIRED",
  materialNotFound: "MATERIAL_QUOTE_NOT_FOUND",
  rubricIdRequired: "RUBRIC_SOURCE_ID_REQUIRED",
  rubricNotFound: "RUBRIC_QUOTE_NOT_FOUND",
  rubricItemNotFound: "RUBRIC_ITEM_NOT_FOUND",
} as const;

export interface GroundingIssue {
  code: (typeof GROUNDING_ERRORS)[keyof typeof GROUNDING_ERRORS];
  path: Array<string | number>;
  message: string;
}

export interface GroundingValidationResult {
  valid: boolean;
  issues: GroundingIssue[];
}

const PROJECT_TEXT_FIELDS = [
  "title",
  "summary",
  "goal",
  "highlights",
  "implementation",
  "personalContribution",
  "knownWeaknesses",
] as const;

export function validateQuestionGrounding(
  question: Question,
  project: ProjectSnapshot,
  rubric: RubricSnapshot,
): GroundingValidationResult {
  const issues: GroundingIssue[] = [];
  const criteriaById = new Map(rubric.criteria.map((criterion) => [criterion.id, criterion]));

  for (const [index, criterionId] of question.rubricItemIds.entries()) {
    if (!criteriaById.has(criterionId)) {
      issues.push({
        code: GROUNDING_ERRORS.rubricItemNotFound,
        path: ["rubricItemIds", index],
        message: "问题引用了不存在的评分项",
      });
    }
  }

  if (question.grounding.length === 0) {
    issues.push({
      code: GROUNDING_ERRORS.required,
      path: ["grounding"],
      message: "每个问题至少需要一条材料或评分项依据",
    });
  }

  for (const [index, grounding] of question.grounding.entries()) {
    if (grounding.sourceType === "material") {
      const found = PROJECT_TEXT_FIELDS.some((field) =>
        quoteAppearsInText(grounding.sourceQuote, project[field]),
      );
      if (!found) {
        issues.push({
          code: GROUNDING_ERRORS.materialNotFound,
          path: ["grounding", index, "sourceQuote"],
          message: "材料引用无法在项目快照中定位",
        });
      }
      continue;
    }

    if (!grounding.sourceId) {
      issues.push({
        code: GROUNDING_ERRORS.rubricIdRequired,
        path: ["grounding", index, "sourceId"],
        message: "评分项引用必须提供 sourceId",
      });
      continue;
    }

    const criterion = criteriaById.get(grounding.sourceId);
    if (!criterion || !quoteAppearsInText(grounding.sourceQuote, criterion.label)) {
      issues.push({
        code: GROUNDING_ERRORS.rubricNotFound,
        path: ["grounding", index, "sourceQuote"],
        message: "评分项引用必须同时匹配评分项 ID 和名称",
      });
    }
  }

  return { valid: issues.length === 0, issues };
}
