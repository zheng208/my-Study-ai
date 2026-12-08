// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { HomePage } from "../../src/pages/HomePage";
import type { GenerateSessionRequest } from "../../shared/contracts/api";
import {
  buildFailure,
  buildGenerateSessionSuccess,
  createTestServer,
  installRelativeFetch,
  renderAt,
} from "./test-utils";

const server = createTestServer();

beforeAll(() => {
  server.listen();
  installRelativeFetch();
});

afterEach(() => {
  cleanup();
  server.resetHandlers();
  window.localStorage.clear();
});

afterAll(() => server.close());

async function fillValidMaterials(user: ReturnType<typeof userEvent.setup>) {
  await user.type(
    screen.getByRole("textbox", { name: /项目名称/ }),
    "课程小组协作看板",
  );
  await user.type(
    screen.getByRole("textbox", { name: /项目简介/ }),
    "这是一个课程小组协作看板项目，帮助小组集中查看任务与截止时间。",
  );
  await user.click(screen.getByRole("checkbox", { name: /我确认材料/ }));
}

describe("首页组件（RTL + MSW）", () => {
  it("空表单提交只显示必填错误，不发起生成请求", async () => {
    let generateCalls = 0;
    server.use(
      http.post("*/api/generate-session", () => {
        generateCalls += 1;
        return HttpResponse.json(buildFailure("INTERNAL_ERROR", "不应被调用"), {
          status: 500,
        });
      }),
    );

    const user = userEvent.setup();
    renderAt("/", "/", <HomePage />);
    await user.click(screen.getByRole("button", { name: /生成我的答辩问题/ }));

    expect(await screen.findByText("请填写项目名称。")).toBeInTheDocument();
    expect(
      screen.getByText("请先确认材料不包含不适合提交的个人隐私或保密信息。"),
    ).toBeInTheDocument();
    expect(generateCalls).toBe(0);
  });

  it("生成失败时显示错误并保留已填材料，不出现假题集", async () => {
    server.use(
      http.post("*/api/generate-session", () =>
        HttpResponse.json(buildFailure("MODEL_NOT_CONFIGURED", "模型服务尚未配置"), {
          status: 503,
        }),
      ),
    );

    const user = userEvent.setup();
    renderAt("/", "/", <HomePage />);
    await fillValidMaterials(user);
    await user.click(screen.getByRole("button", { name: /生成我的答辩问题/ }));

    expect(await screen.findByText("生成失败")).toBeInTheDocument();
    expect(screen.getByText(/模型服务尚未配置/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /项目名称/ })).toHaveValue(
      "课程小组协作看板",
    );
    expect(screen.queryByText("问题已生成")).toBeNull();
  });

  it("生成成功时展示题集数量与开始作答入口，并发送真实材料", async () => {
    let received: GenerateSessionRequest | undefined;
    server.use(
      http.post("*/api/generate-session", async ({ request }) => {
        received = (await request.json()) as GenerateSessionRequest;
        return HttpResponse.json(await buildGenerateSessionSuccess(received));
      }),
    );

    const user = userEvent.setup();
    renderAt("/", "/", <HomePage />);
    await fillValidMaterials(user);
    await user.click(screen.getByRole("button", { name: /生成我的答辩问题/ }));

    expect(await screen.findByText("问题已生成")).toBeInTheDocument();
    const startLink = screen.getByRole("link", { name: /开始逐题作答/ });
    expect(startLink.getAttribute("href")).toMatch(/^\/practice\/session-/);
    expect(received?.project.title).toBe("课程小组协作看板");
    expect(received?.settings.questionCount).toBe(8);
  });
});
