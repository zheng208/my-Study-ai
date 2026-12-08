import type {
  Grounding,
  ProjectSnapshot,
  Question,
  RubricSnapshot,
} from "../../shared/contracts/domain";
import type { ProjectAnalysis } from "../../shared/contracts/llm";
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

type GroundingReference = Pick<Grounding, "sourceType" | "sourceId" | "sourceQuote">;

function referenceIssues(
  grounding: GroundingReference,
  project: ProjectSnapshot,
  criteriaById: Map<string, RubricSnapshot["criteria"][number]>,
  path: Array<string | number>,
): GroundingIssue[] {
  if (grounding.sourceType === "material") {
    const found = PROJECT_TEXT_FIELDS.some((field) =>
      quoteAppearsInText(grounding.sourceQuote, project[field]),
    );
    return found
      ? []
      : [
          {
            code: GROUNDING_ERRORS.materialNotFound,
            path: [...path, "sourceQuote"],
            message: "材料引用无法在项目快照中定位",
          },
        ];
  }

  if (!grounding.sourceId) {
    return [
      {
        code: GROUNDING_ERRORS.rubricIdRequired,
        path: [...path, "sourceId"],
        message: "评分项引用必须提供 sourceId",
      },
    ];
  }

  const criterion = criteriaById.get(grounding.sourceId);
  if (!criterion || !quoteAppearsInText(grounding.sourceQuote, criterion.label)) {
    return [
      {
        code: GROUNDING_ERRORS.rubricNotFound,
        path: [...path, "sourceQuote"],
        message: "评分项引用必须同时匹配评分项 ID 和名称",
      },
    ];
  }

  return [];
}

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
    issues.push(...referenceIssues(grounding, project, criteriaById, ["grounding", index]));
  }

  return { valid: issues.length === 0, issues };
}

export function validateAnalysisGrounding(
  analysis: ProjectAnalysis,
  project: ProjectSnapshot,
  rubric: RubricSnapshot,
): GroundingValidationResult {
  const issues: GroundingIssue[] = [];
  const criteriaById = new Map(rubric.criteria.map((criterion) => [criterion.id, criterion]));

  for (const [index, claim] of analysis.claims.entries()) {
    issues.push(
      ...referenceIssues(claim, project, criteriaById, ["analysis", "claims", index]),
    );
  }
  for (const [index, uncertainty] of analysis.uncertainties.entries()) {
    issues.push(
      ...referenceIssues(uncertainty, project, criteriaById, ["analysis", "uncertainties", index]),
    );
  }

  return { valid: issues.length === 0, issues };
}
