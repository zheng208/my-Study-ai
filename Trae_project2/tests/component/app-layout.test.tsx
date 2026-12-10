// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { AppLayout } from "../../src/components/AppLayout";
import { renderAt } from "./test-utils";

afterEach(cleanup);

describe("全局导航", () => {
  it("真实会话中保留 sessionId 和当前轮次", () => {
    renderAt(
      "/practice/session-abc?round=2",
      "/practice/:sessionId",
      <AppLayout>
        <p>页面内容</p>
      </AppLayout>,
    );

    const practice = screen.getAllByRole("link", { name: "模拟答辩" });
    expect(practice[0]?.getAttribute("href")).toBe("/practice/session-abc");

    const report = screen.getAllByRole("link", { name: "答辩报告" });
    expect(report[0]?.getAttribute("href")).toBe("/report/session-abc?round=2");
  });

  it("没有真实会话时才进入固定示例页", () => {
    renderAt(
      "/practice",
      "/practice",
      <AppLayout>
        <p>页面内容</p>
      </AppLayout>,
    );

    const practice = screen.getAllByRole("link", { name: "模拟答辩" });
    expect(practice[0]?.getAttribute("href")).toBe("/practice");

    const report = screen.getAllByRole("link", { name: "答辩报告" });
    expect(report[0]?.getAttribute("href")).toBe("/report");
  });

  it("移动菜单包含数据与隐私入口", async () => {
    const user = userEvent.setup();
    renderAt(
      "/",
      "/",
      <AppLayout>
        <p>页面内容</p>
      </AppLayout>,
    );

    await user.click(screen.getByRole("button", { name: "打开主菜单" }));

    const privacyLinks = screen.getAllByRole("link", { name: "数据与隐私" });
    expect(privacyLinks).toHaveLength(2);
    privacyLinks.forEach((link) => expect(link.getAttribute("href")).toBe("/privacy"));
  });
});
