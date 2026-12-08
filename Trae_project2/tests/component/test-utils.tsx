import { webcrypto } from "node:crypto";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { vi } from "vitest";
import { setupServer } from "msw/node";
import type { EvaluateAnswerRequest, GenerateSessionRequest } from "../../shared/contracts/api";
import { PROMPT_VERSION, SCORING_VERSION } from "../../shared/contracts/domain";
import type { Dimension, Question } from "../../shared/contracts/domain";
import { computeQuestionSetHash } from "../../shared/baseline/hash";

// jsdom 默认不提供 Web Crypto 的 subtle，生成流程需要用它复算基线哈希。
if (typeof globalThis.crypto?.subtle === "undefined") {
  vi.stubGlobal("crypto", webcrypto);
}

const FETCH_BASE = "http://localhost";

/**
 * 应用使用同源相对路径（/api/...）调用接口；jsdom 下的 Node fetch 需要绝对 URL。
 * 在 MSW 接管全局 fetch 之后调用，把相对路径补成绝对 URL，再交给拦截器。
 */
export function installRelativeFetch(): void {
  const interceptedFetch = globalThis.fetch;
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof input === "string" && input.startsWith("/")) {
      return interceptedFetch(new URL(input, FETCH_BASE).toString(), init);
    }
    return interceptedFetch(input, init);
  }) as typeof fetch;
}

export function createTestServer() {
  return setupServer();
}

export function renderAt(path: string, routePath: string, element: ReactElement) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={routePath} element={element} />
      </Routes>
    </MemoryRouter>,
  );
}

const DIMENSION_ORDER: Dimension[] = [
  "logic",
  "logic",
  "evidence",
  "evidence",
  "innovation",
  "innovation",
  "risk",
  "risk",
];

export function buildGenerateQuestions(
  count: number,
  difficulty: "standard" | "strict",
): Question[] {
  return Array.from({ length: count }, (_, index) => {
    const order = index + 1;
    const dimension = DIMENSION_ORDER[index % DIMENSION_ORDER.length] ?? "logic";
    return {
      id: `question-${order}`,
      order,
      category: "项目验证",
      dimension,
      rubricItemIds: [`criterion-${dimension}`],
      text: `第 ${order} 个材料锚定问题`,
      whyAsked: "核对项目材料中的验证依据",
      grounding: [
        {
          sourceType: "material",
          sourceQuote: "项目使用缓存降低重复计算",
          label: "实现方式",
        },
      ],
      expectedEvidence: [
        {
          id: `question-${order}-critical`,
          description: "说明关键验证数据",
          weight: 2,
          critical: true,
        },
        {
          id: `question-${order}-normal`,
          description: "说明实现限制",
          weight: 1,
          critical: false,
        },
      ],
      difficulty,
      hint: "回到自己的项目材料",
    };
  });
}

export async function buildGenerateSessionSuccess(body: GenerateSessionRequest) {
  const questions = buildGenerateQuestions(
    body.settings.questionCount,
    body.settings.difficulty,
  );
  const questionSet = {
    id: "qs-component-test",
    questions,
    providerMeta: {
      provider: "test-provider",
      modelAlias: "test-model",
      promptVersion: PROMPT_VERSION,
      generatedAt: new Date().toISOString(),
    },
  };
  const questionSetHash = await computeQuestionSetHash(
    {
      id: "baseline-component-test",
      project: body.project,
      rubric: body.rubric,
      settings: body.settings,
      questionSet,
      questionSetHash: "0".repeat(64),
      createdAt: new Date().toISOString(),
    },
    SCORING_VERSION,
  );

  return {
    ok: true as const,
    data: {
      analysis: {
        summary: "测试项目材料",
        claims: [
          {
            id: "claim-1",
            text: "项目使用缓存降低重复计算",
            sourceType: "material" as const,
            sourceQuote: "项目使用缓存降低重复计算",
          },
        ],
        uncertainties: [],
      },
      questions,
      questionSetId: questionSet.id,
      providerMeta: questionSet.providerMeta,
      questionSetHash,
      warnings: [],
    },
    meta: {
      requestId: body.requestId,
      promptVersion: PROMPT_VERSION,
      modelAlias: "test-model",
    },
  };
}

export function buildEvaluateAnswerSuccess(body: EvaluateAnswerRequest) {
  const { expectedEvidence } = body.question;
  return {
    ok: true as const,
    data: {
      questionId: body.question.id,
      evidence: expectedEvidence.map((item) => ({
        evidenceId: item.id,
        status: "covered" as const,
        reason: "回答覆盖了该预期证据",
      })),
      gaps: [],
      followUp: { needed: false },
      completeness: {
        expectedEvidenceCount: expectedEvidence.length,
        assessedEvidenceCount: expectedEvidence.length,
      },
    },
    meta: {
      requestId: body.requestId,
      promptVersion: PROMPT_VERSION,
      modelAlias: "test-model",
    },
  };
}

export function buildFailure(code: string, message: string, requestId = "req-test") {
  return {
    ok: false as const,
    error: { code, message, retryable: false },
    meta: { requestId },
  };
}
