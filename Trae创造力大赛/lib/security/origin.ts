export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");

  if (!origin) {
    return true;
  }

  if (origin === "null") {
    return false;
  }

  const host = request.headers.get("host");
  if (!host) {
    return false;
  }

  const forwardedProtocol = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim();
  const protocol = forwardedProtocol ?? new URL(request.url).protocol.slice(0, -1);

  return origin === `${protocol}://${host}`;
}
