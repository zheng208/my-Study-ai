import { test, expect } from "@playwright/test";

test.describe("课脉 Lite 五屏闭环（390×844）", () => {
  test("S01 首页展示并可进入 S02", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    await expect(page.getByText("课脉 Lite")).toBeVisible();
    await expect(page.getByText("不再重读整份课件")).toBeVisible();
    await expect(page.getByRole("link", { name: "上传我的课件" })).toBeVisible();
    await expect(page.getByRole("button", { name: /试用示例/ })).toBeVisible();

    await page.getByRole("link", { name: "上传我的课件" }).click();
    await expect(page).toHaveURL(/\/create/);
  });

  test("S01 试用示例 → S03 知识地图", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    await page.getByRole("button", { name: /试用示例/ }).click();

    await expect(page).toHaveURL(/\/course\/.+/, { timeout: 10000 });
    await expect(page.getByRole("heading", { name: "重点候选" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "知识地图" })).toBeVisible();
    await expect(page.getByRole("button", { name: /问这门课/ })).toBeVisible();
  });

  test("S03 底部导航三项完整", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.getByRole("button", { name: /试用示例/ }).click();
    await expect(page).toHaveURL(/\/course\/.+/, { timeout: 10000 });

    await expect(page.getByRole("link", { name: "知识地图" })).toBeVisible();
    await expect(page.getByRole("link", { name: "学习教练" })).toBeVisible();
    await expect(page.getByRole("link", { name: "复习报告" })).toBeVisible();
  });

  test("S03 重点候选可打开证据抽屉", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.getByRole("button", { name: /试用示例/ }).click();
    await expect(page).toHaveURL(/\/course\/.+/, { timeout: 10000 });

    const firstFocus = page.getByRole("heading", { level: 3 }).first();
    await expect(firstFocus).toBeVisible();

    await page.getByRole("button", { name: /查看证据/ }).first().click();
    await expect(page.getByText("PPT 第", { exact: false }).first()).toBeVisible({ timeout: 3000 });
  });

  test("S03 知识地图星图/列表切换", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.getByRole("button", { name: /试用示例/ }).click();
    await expect(page).toHaveURL(/\/course\/.+/, { timeout: 10000 });

    await expect(page.getByRole("button", { name: "星图" })).toBeVisible();
    await page.getByRole("button", { name: "列表" }).click();
    await expect(page.locator("svg")).toHaveCount(0);
    await page.getByRole("button", { name: "星图" }).click();
    await expect(page.locator("svg")).toBeVisible();
  });

  test("S04 学习教练页面可访问", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.getByRole("button", { name: /试用示例/ }).click();
    await expect(page).toHaveURL(/\/course\/.+/, { timeout: 10000 });

    const tutorLink = page.getByRole("button", { name: /开始复习/ }).first();
    await expect(tutorLink).toBeVisible();
    await tutorLink.click();

    await expect(page).toHaveURL(/\/tutor/, { timeout: 5000 });
  });

  test("S05 复习报告页面可访问", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.getByRole("button", { name: /试用示例/ }).click();
    await expect(page).toHaveURL(/\/course\/.+/, { timeout: 10000 });

    await page.getByRole("link", { name: "复习报告" }).click();
    await expect(page).toHaveURL(/\/report/, { timeout: 5000 });
  });

  test("S03 QA 面板可展开", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.getByRole("button", { name: /试用示例/ }).click();
    await expect(page).toHaveURL(/\/course\/.+/, { timeout: 10000 });

    await page.getByRole("button", { name: /打开问答面板/ }).click();
    await expect(page.getByRole("textbox")).toBeVisible();
  });
});
