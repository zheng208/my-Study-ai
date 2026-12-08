// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { RealPracticePage } from "../../src/pages/RealPracticePage";
import { loadSession, saveSession } from "../../src/db/session-repository";
import type { EvaluateAnswerRequest } from "../../shared/contracts/api";
import { createPracticeSession } from "../unit/practice-fixtures";
import {
  buildEvaluateAnswerSuccess,
  buildFailure,
  createTestServer,
  installRelativeFetch,
  renderAt,
} from "./test-utils";

const server = createTestServer();

beforeAll(() => {
  server.listen();
  installRelativeFetch();
});

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  server.resetHandlers();
});

afterAll(() => server.close());

function seedSession() {
  const session = createPracticeSession();
  const saved = saveSession(session, window.localStorage);
  expect(saved.ok).toBe(true);
  return session;
}

async function openFirstQuestion(sessionId: string) {
  const user = userEvent.setup();
  renderAt(`/practice/${sessionId}`, "/practice/:sessionId", <RealPracticePage />);
  expect(
    await screen.findByRole("heading", { level: 1, name: "第 1 个材料锚定问题" }),
  ).toBeInTheDocument();
  return user;
}

describe("真实答题页组件（RTL + MSW）", () => {
  it("提交回答后展示证据核对，并把回答与评估写入本地会话", async () => {
    const session = seedSession();
    server.use(
      http.post("*/api/evaluate-answer", async ({ request }) => {
        const body = (await request.json()) as EvaluateAnswerRequest;
        return HttpResponse.json(buildEvaluateAnswerSuccess(body));
      }),
    );

    const user = await openFirstQuestion(session.id);
    await user.type(
      screen.getByRole("textbox", { name: /你的回答/ }),
      "我们记录了同一任务的对比数据。",
    );
    await user.click(screen.getByRole("button", { name: /提交回答/ }));

    expect(await screen.findByText("本题证据核对")).toBeInTheDocument();
    expect(screen.getAllByText("已覆盖").length).toBeGreaterThan(0);

    const saved = loadSession(session.id, window.localStorage);
    expect(saved.ok).toBe(true);
    if (saved.ok) {
      const round = saved.value?.rounds.find((item) => item.roundNo === 1);
      expect(
        round?.answers.some((answer) => answer.text === "我们记录了同一任务的对比数据。"),
      ).toBe(true);
      expect(round?.assessments[0]?.status).toBe("complete");
    }
  });

  it("评估失败时不生成分数，标记本题失败并保留回答", async () => {
    const session = seedSession();
    server.use(
      http.post("*/api/evaluate-answer", () =>
        HttpResponse.json(
          buildFailure("INVALID_MODEL_OUTPUT", "评估结果未通过校验，请重试"),
          { status: 502 },
        ),
      ),
    );

    const user = await openFirstQuestion(session.id);
    await user.type(
      screen.getByRole("textbox", { name: /你的回答/ }),
      "我们记录了同一任务的对比数据。",
    );
    await user.click(screen.getByRole("button", { name: /提交回答/ }));

    expect(await screen.findByText(/本题评估失败/)).toBeInTheDocument();
    expect(screen.queryByText("本题证据核对")).toBeNull();

    const saved = loadSession(session.id, window.localStorage);
    expect(saved.ok).toBe(true);
    if (saved.ok) {
      const round = saved.value?.rounds.find((item) => item.roundNo === 1);
      expect(round?.answers[0]?.text).toBe("我们记录了同一任务的对比数据。");
      expect(round?.assessments[0]?.status).toBe("failed");
    }
  });
});
