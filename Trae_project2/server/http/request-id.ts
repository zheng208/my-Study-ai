const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export function createRequestId(): string {
  return globalThis.crypto.randomUUID();
}

export function resolveRequestId(
  headerValue: string | null,
  generate: () => string = createRequestId,
): string {
  const candidate = headerValue?.trim();
  if (candidate && REQUEST_ID_PATTERN.test(candidate)) return candidate;
  return generate();
}
