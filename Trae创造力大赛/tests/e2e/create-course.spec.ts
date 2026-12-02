import { expect, test } from "@playwright/test";

const NOTES =
  "动态规划适合求解具有重叠子问题和最优子结构的问题。做题时先明确状态定义，再写状态转移方程，最后处理边界条件和计算顺序。";

test.describe("创建课程错误恢复", () => {
  test("缺少文件时提示错误并保留已输入笔记", async ({ page }) => {
    await page.goto("/create");

    await page.getByLabel("课程名称").fill("数据结构与算法");
    await page.getByLabel("课程笔记").fill(NOTES);
    await page.getByRole("button", { name: "开始生成知识地图" }).click();

    await expect(page.locator(".field-error")).toContainText(
      "请上传一份 PPTX 或 PDF 文件",
    );
    await expect(page.getByLabel("课程笔记")).toHaveValue(NOTES);
    await expect(page.getByLabel("课程名称")).toHaveValue("数据结构与算法");
  });

  test("错误扩展名会提示仅支持 PDF 或 PPTX", async ({ page }) => {
    await page.goto("/create");

    await page.getByLabel("课程名称").fill("数据结构与算法");
    await page.getByLabel("课程笔记").fill(NOTES);
    await page.locator("#course-file").setInputFiles({
      name: "notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("not a course document"),
    });
    await page.getByRole("button", { name: "开始生成知识地图" }).click();

    await expect(page.locator(".field-error")).toContainText(
      "仅支持 PDF 或 PPTX 文件",
    );
    await expect(page.getByLabel("课程笔记")).toHaveValue(NOTES);
  });
});
