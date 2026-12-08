import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";

import generateSessionHandler from "../../api/generate-session";
import evaluateAnswerHandler from "../../api/evaluate-answer";
import generateReportHandler from "../../api/generate-report";
import { GET as healthHandler } from "../../api/health";
import { readLlmEnv } from "../llm/env";

const DEFAULT_PORT = 8000;
const HOST = "0.0.0.0";
const MAX_BODY_BYTES = 1_000_000;

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
};

type ApiHandler = (request: Request) => Promise<Response> | Response;

const API_ROUTES: Record<string, ApiHandler> = {
  "/api/health": () => healthHandler(),
  "/api/generate-session": generateSessionHandler,
  "/api/evaluate-answer": evaluateAnswerHandler,
  "/api/generate-report": generateReportHandler,
};

function parsePort(raw: string | undefined): number {
  const parsed = Number.parseInt(raw ?? "", 10);
  return Number.isInteger(parsed) && parsed > 0 && parsed < 65_536 ? parsed : DEFAULT_PORT;
}

function safePathname(rawUrl: string | undefined): string {
  try {
    return new URL(rawUrl ?? "/", "http://localhost").pathname;
  } catch {
    return "/";
  }
}

function requestHeaders(req: IncomingMessage): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    headers.set(key, Array.isArray(value) ? value.join(", ") : value);
  }
  return headers;
}

async function readBody(req: IncomingMessage): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;
    if (total > MAX_BODY_BYTES) return null;
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

function respondWithJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(body));
}

async function handleApi(
  handler: ApiHandler,
  pathname: string,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<number> {
  const method = req.method ?? "GET";
  const host = req.headers.host ?? "localhost";

  let body: string | undefined;
  if (method !== "GET" && method !== "HEAD") {
    const buffer = await readBody(req);
    if (buffer === null) {
      respondWithJson(res, 413, {
        ok: false,
        error: {
          code: "PAYLOAD_TOO_LARGE",
          message: "请求内容过大",
          retryable: false,
        },
      });
      return 413;
    }
    if (buffer.length > 0) body = buffer.toString("utf8");
  }

  const request = new Request(new URL(pathname, `http://${host}`), {
    method,
    headers: requestHeaders(req),
    body,
  });

  const response = await handler(request);
  res.statusCode = response.status;
  response.headers.forEach((value, key) => res.setHeader(key, value));
  const payload = await response.arrayBuffer();
  res.end(Buffer.from(payload));
  return response.status;
}

function isHiddenSegment(pathname: string): boolean {
  return pathname
    .split("/")
    .some((segment) => segment.startsWith(".") && segment !== "." && segment !== "..");
}

async function handleStatic(
  pathname: string,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<number> {
  const method = req.method ?? "GET";
  if (method !== "GET" && method !== "HEAD") {
    res.writeHead(405, { allow: "GET, HEAD" });
    res.end();
    return 405;
  }

  const root = process.cwd();
  const candidate = resolve(root, "." + pathname);
  if (candidate !== root && !candidate.startsWith(root + sep)) {
    res.writeHead(403);
    res.end();
    return 403;
  }

  if (isHiddenSegment(pathname)) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return 404;
  }

  let target = candidate;
  try {
    const info = await stat(target);
    if (info.isDirectory()) target = join(target, "index.html");
  } catch {
    target = join(root, "index.html");
  }

  let data: Buffer;
  try {
    data = await readFile(target);
  } catch {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return 404;
  }

  const contentType = CONTENT_TYPES[extname(target).toLowerCase()] ?? "application/octet-stream";
  const immutable = pathname.startsWith("/assets/");
  res.writeHead(200, {
    "content-type": contentType,
    "cache-control": immutable ? "public, max-age=31536000, immutable" : "no-cache",
  });
  if (method === "HEAD") res.end();
  else res.end(data);
  return 200;
}

function logRequest(
  method: string,
  pathname: string,
  status: number,
  durationMs: number,
  requestId: string | null,
): void {
  console.log(
    JSON.stringify({
      level: "info",
      event: "http_request",
      method,
      path: pathname,
      status,
      durationMs,
      requestId,
    }),
  );
}

const server = createServer((req, res) => {
  const startedAt = performance.now();
  const method = req.method ?? "GET";
  const pathname = safePathname(req.url);

  const handle = async (): Promise<void> => {
    let status = 500;
    try {
      const apiHandler = API_ROUTES[pathname];
      if (apiHandler) {
        status = await handleApi(apiHandler, pathname, req, res);
      } else if (pathname.startsWith("/api/")) {
        respondWithJson(res, 404, {
          ok: false,
          error: { code: "NOT_FOUND", message: "接口不存在", retryable: false },
        });
        status = 404;
      } else {
        status = await handleStatic(pathname, req, res);
      }
    } catch (error) {
      console.error(
        JSON.stringify({
          level: "error",
          event: "request_failed",
          path: pathname,
          errorName: error instanceof Error ? error.name : "UnknownError",
        }),
      );
      if (!res.headersSent) {
        respondWithJson(res, 500, {
          ok: false,
          error: { code: "INTERNAL_ERROR", message: "服务暂时不可用", retryable: false },
        });
      } else {
        res.end();
      }
      status = 500;
    } finally {
      const requestIdHeader = res.getHeader("x-request-id");
      logRequest(
        method,
        pathname,
        status,
        Math.round(performance.now() - startedAt),
        typeof requestIdHeader === "string" ? requestIdHeader : null,
      );
    }
  };

  void handle();
});

server.on("error", (error) => {
  console.error(
    JSON.stringify({
      level: "error",
      event: "server_error",
      errorName: error instanceof Error ? error.name : "UnknownError",
    }),
  );
  process.exitCode = 1;
});

const port = parsePort(process.env.PORT);
server.listen(port, HOST, () => {
  console.log(
    JSON.stringify({
      level: "info",
      event: "server_started",
      host: HOST,
      port,
      modelConfigured: readLlmEnv(process.env) !== null,
      buildVersion: process.env.APP_BUILD_VERSION?.trim() || "dev",
    }),
  );
});

function shutdown(signal: string): void {
  console.log(JSON.stringify({ level: "info", event: "server_stopping", signal }));
  server.close(() => process.exit(0));
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
