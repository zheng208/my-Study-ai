import { normalizeForMatching } from "./normalize";

export function quoteAppearsInText(quote: string, text: string): boolean {
  const normalizedQuote = normalizeForMatching(quote);
  return normalizedQuote.length > 0 && normalizeForMatching(text).includes(normalizedQuote);
}
