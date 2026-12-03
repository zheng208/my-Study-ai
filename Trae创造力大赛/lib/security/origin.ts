function firstHeaderValue(headers: Headers, name: string): string | null {
  return (
    headers
      .get(name)
      ?.split(",")[0]
      ?.trim() || null
  );
}

function parseOrigin(value: string): URL | null {
  try {
    const url = new URL(value);
    return url.origin === value ? url : null;
  } catch {
    return null;
  }
}

/**
 * Next.js 在 Trae 等反向代理后面运行时，容器的 Host 可能是内网地址，
 * 而浏览器 Origin 是对外域名。除直连 Host 外，还要识别网关转发的 Host。
 *
 * `Sec-Fetch-Site: same-origin` 由浏览器按请求发起方自动设置，不能由页面
 * JavaScript 伪造；它可作为反向代理改写 Host 时的安全兜底。
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");

  if (!origin) {
    return true;
  }

  if (origin === "null") {
    return false;
  }

  const originUrl = parseOrigin(origin);
  if (!originUrl) {
    return false;
  }

  if (request.headers.get("sec-fetch-site") === "same-origin") {
    return true;
  }

  const protocol =
    firstHeaderValue(request.headers, "x-forwarded-proto") ??
    new URL(request.url).protocol.slice(0, -1);
  const hostCandidates = [
    firstHeaderValue(request.headers, "x-forwarded-host"),
    firstHeaderValue(request.headers, "host"),
    new URL(request.url).host,
  ].filter((host): host is string => Boolean(host));

  return hostCandidates.some((host) => {
    try {
      const expected = new URL(
        host.includes("://") ? host : `${protocol}://${host}`,
      );
      return expected.origin === originUrl.origin;
    } catch {
      return false;
    }
  });
}
