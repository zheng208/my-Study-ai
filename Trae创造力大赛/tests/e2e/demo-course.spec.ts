import { expect, test, type Page } from "@playwright/test";

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );

  expect(overflow).toBeLessThanOrEqual(1);
}

test.describe("示例课程五屏闭环", () => {
  test("390px 下从首页走到复习报告，并可打开来源证据", async ({ page }) => {
    test.setTimeout(90_000);

    await page.goto("/");
    await expect(
      page.getByRole("heading", { level: 1, name: /不再重读/ }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await page.getByRole("link", { name: "体验动态规划示例课" }).click();
    await expect(page).toHaveURL(/\/course\/demo$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "数据结构与算法" }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);

    const mapNames = await page.locator(".map-node__name").allTextContents();
    expect(mapNames.length).toBeGreaterThanOrEqual(5);

    await page.getByRole("button", { name: "列表" }).click();
    const listNames = await page.locator(".list-row__name").allTextContents();
    expect([...listNames].sort()).toEqual([...mapNames].sort());

    await page.getByRole("button", { name: "星图" }).click();

    const noAftereffectNode = page.getByRole("button", {
      name: "无后效性，易混淆",
    });
    await noAftereffectNode.focus();
    await expect(noAftereffectNode).toBeFocused();
    await noAftereffectNode.click();

    const conceptPanel = page.locator(".concept-panel");
    await expect(
      conceptPanel.getByRole("heading", { name: "无后效性" }),
    ).toBeVisible();
    await conceptPanel.getByRole("button", { name: "PPT 12" }).click();

    const drawer = page.getByRole("dialog", { name: "来源证据" });
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText("课件原文");
    await expect(drawer).toContainText("无后效性");
    await page.keyboard.press("Escape");
    await expect(drawer).not.toBeVisible();

    await page.getByRole("link", { name: /开始复习/ }).click();
    await expect(page).toHaveURL(/\/course\/demo\/tutor\?concept=demo-no-aftereffect/);
    await expect(
      page.getByRole("heading", { level: 1, name: "无后效性" }),
    ).toBeVisible();

    const composer = page.locator("#tutor-answer");
    await composer.fill("状态确定后，后续只依赖当前状态。");
    await page.getByRole("button", { name: "提交回答" }).click();
    await expect(page.getByRole("region", { name: "提示" })).toBeVisible();

    await composer.fill("同一状态可以复用同一套后续最优解。");
    await page.getByRole("button", { name: "提交重试" }).click();
    await expect(page.getByRole("region", { name: "解释" })).toBeVisible();

    await page.getByRole("button", { name: "完成本次复习" }).click();
    await expect(page).toHaveURL(/\/course\/demo\/report$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "本次复习完成" }),
    ).toBeVisible();
    await expect(page.getByRole("region", { name: "下一轮复习" })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test("示例课程可直接访问，问答面板支持键盘提交", async ({ page }) => {
    await page.goto("/course/demo");
    await expect(
      page.getByRole("heading", { level: 1, name: "数据结构与算法" }),
    ).toBeVisible();

    const qaPanel = page.locator(".qa-panel");
    await expect(qaPanel).toBeVisible();

    const questionInput = page.getByLabel("用一句话提问");
    await questionInput.click();
    await page.keyboard.type("为什么动态规划需要无后效性？");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");

    await expect(qaPanel.locator(".qa-answer__text")).toContainText(
      "状态一旦确定",
    );
    await expect(
      qaPanel.getByRole("button", { name: "PPT 12" }),
    ).toBeVisible();
    await expect(
      qaPanel.getByRole("button", { name: "笔记 4" }),
    ).toBeVisible();
  });
});
