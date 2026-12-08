// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SessionReportPage } from "../../src/pages/SessionReportPage";
import { saveSession } from "../../src/db/session-repository";
import { sessionRecordSchema } from "../../shared/contracts/domain";
import type { RoundMetrics } from "../../shared/contracts/domain";
import { TEST_DATE, createMetrics, createRound } from "../unit/fixtures";
import { createPracticeSession } from "../unit/practice-fixtures";
import { renderAt } from "./test-utils";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

function seedReportSession(metrics: RoundMetrics) {
  const base = createPracticeSession();
  const session = sessionRecordSchema.parse({
    ...base,
    state: "round1_report_ready",
    rounds: [createRound(1, metrics)],
    updatedAt: TEST_DATE,
  });
  const saved = saveSession(session, window.localStorage);
  expect(saved.ok).toBe(true);
  return session;
}

describe("真实报告页组件（RTL）", () => {
  it("评估不完整时显示部分数据提示与确定性完整度", async () => {
    const session = seedReportSession(
      createMetrics({ assessmentCompleteness: 0.875 }),
    );

    renderAt(`/report/${session.id}?round=1`, "/report/:sessionId", <SessionReportPage />);

    expect(
      await screen.findByRole("heading", { level: 1, name: "固定测试报告" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/部分数据缺失/)).toBeInTheDocument();
    expect(screen.getByText("88%")).toBeInTheDocument();
  });

  it("数据完整时不显示部分数据提示", async () => {
    const session = seedReportSession(createMetrics());

    renderAt(`/report/${session.id}?round=1`, "/report/:sessionId", <SessionReportPage />);

    expect(
      await screen.findByRole("heading", { level: 1, name: "固定测试报告" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/部分数据缺失/)).toBeNull();
  });
});
