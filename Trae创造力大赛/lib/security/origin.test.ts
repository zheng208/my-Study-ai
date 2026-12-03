import { describe, expect, it } from "vitest";
import { isSameOrigin } from "./origin";

function request(headers: Record<string, string>, url = "http://internal:3000/api/session") {
  return new Request(url, {
    method: "POST",
    headers,
  });
}

describe("isSameOrigin", () => {
  it("allows non-browser requests without an Origin header", () => {
    expect(isSameOrigin(request({ host: "internal:3000" }))).toBe(true);
  });

  it("accepts a matching direct host", () => {
    expect(
      isSameOrigin(
        request({
          origin: "https://classpulse.example",
          host: "classpulse.example",
          "x-forwarded-proto": "https",
        }),
      ),
    ).toBe(true);
  });

  it("accepts the public forwarded host behind a reverse proxy", () => {
    expect(
      isSameOrigin(
        request({
          origin: "https://37ngm7hqrip0wtug2p6.traesite.cn",
          host: "internal:3000",
          "x-forwarded-host": "37ngm7hqrip0wtug2p6.traesite.cn",
          "x-forwarded-proto": "https",
        }),
      ),
    ).toBe(true);
  });

  it("uses the browser same-origin signal when the proxy rewrites every host header", () => {
    expect(
      isSameOrigin(
        request({
          origin: "https://37ngm7hqrip0wtug2p6.traesite.cn",
          host: "internal:3000",
          "sec-fetch-site": "same-origin",
        }),
      ),
    ).toBe(true);
  });

  it("rejects a cross-site origin", () => {
    expect(
      isSameOrigin(
        request({
          origin: "https://attacker.example",
          host: "internal:3000",
          "x-forwarded-host": "classpulse.example",
          "x-forwarded-proto": "https",
          "sec-fetch-site": "cross-site",
        }),
      ),
    ).toBe(false);
  });

  it("rejects opaque and malformed origins", () => {
    expect(isSameOrigin(request({ origin: "null" }))).toBe(false);
    expect(isSameOrigin(request({ origin: "not-a-url" }))).toBe(false);
  });
});
