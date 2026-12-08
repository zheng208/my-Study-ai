import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { mockApi } from "./support";

const EXAMPLE_PROJECT_NAME = "课程小组协作看板";
const ANSWER_TEXT = "我们记录了同一任务的对比数据，并说明了当前实现限制。";

async function answerRound(page: Page): Promise<void> {
  for (let index = 0; index < 8; index += 1) {
    await expect(page.locator("#question-title")).toBeVisible();
    await page.locator("#answer").fill(`${index + 1}. ${ANSWER_TEXT}`);
    await page.getByRole("button", { name: /提交回答/ }).click();

    const nextButton = page.getByRole("button", {
      name: /下一题|完成本轮并生成报告/,
    });
    await expect(nextButton).toBeVisible();

    if (index < 7) {
      await page.getByRole("button", { name: /下一题/ }).click();
    } else {
      await page.getByRole("button", { name: /完成本轮并生成报告/ }).click();
    }
  }
}

test.describe("答辩雷达主路径", () => {
  test("首页可载入固定示例材料", async ({ page }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "先让项目经得起追问。" }),
    ).toBeVisible();

    await page.getByRole("button", { name: "载入示例项目" }).click();
    await expect(page.locator("#project-name")).toHaveValue(EXAMPLE_PROJECT_NAME);
    await expect(page.getByText("示例演示数据", { exact: true })).toBeVisible();
  });

  test("生成问题到两轮对比的完整闭环（网络 mock）", async ({ page }) => {
    await mockApi(page);

    await page.goto("/");
    await page.getByRole("button", { name: "载入示例项目" }).click();
    await page.locator("#privacy-consent").check();
    await page.getByRole("button", { name: /生成我的答辩问题/ }).click();

    await expect(page.getByText("问题已生成")).toBeVisible();
    await page.getByRole("link", { name: /开始逐题作答/ }).click();

    await answerRound(page);
    await expect(page).toHaveURL(/\/report\/.+\?round=1/);
    await expect(
      page.getByRole("heading", { level: 1, name: "第一轮证据仍需补强" }),
    ).toBeVisible();

    await page.getByRole("button", { name: /开始第二轮同基准练习/ }).click();
    await expect(page).toHaveURL(/\/practice\/.+\?round=2/);

    await answerRound(page);
    await expect(page).toHaveURL(/\/report\/.+\?round=2/);
    await expect(
      page.getByRole("heading", { level: 1, name: "第二轮证据更完整" }),
    ).toBeVisible();

    await page.getByRole("link", { name: /查看两轮对比/ }).click();
    await expect(page).toHaveURL(/\/compare\//);
    await expect(
      page.getByRole("heading", { name: /两轮使用相同题集、预期证据和评分版本/ }),
    ).toBeVisible();
  });

  test("生成失败时显示错误并保留材料，不伪造题集", async ({ page }) => {
    await page.route("**/api/generate-session", (route) =>
      route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          ok: false,
          error: {
            code: "MODEL_NOT_CONFIGURED",
            message: "模型服务尚未配置",
            retryable: false,
          },
          meta: { requestId: "e2e-error" },
        }),
      }),
    );

    await page.goto("/");
    await page.getByRole("button", { name: "载入示例项目" }).click();
    await page.locator("#privacy-consent").check();
    await page.getByRole("button", { name: /生成我的答辩问题/ }).click();

    await expect(page.locator(".generation-title")).toHaveText("生成失败");
    await expect(page.getByText("模型服务尚未配置，暂时无法完成本次请求。")).toBeVisible();
    await expect(page.locator("#project-name")).toHaveValue(EXAMPLE_PROJECT_NAME);
    await expect(page.getByText("问题已生成")).toHaveCount(0);
  });
});
