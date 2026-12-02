import { strFromU8, unzipSync } from "fflate";
import { XMLParser } from "fast-xml-parser";
import { ParseFailedError, TooManyPagesError } from "./errors";
import { MAX_PAGES } from "./limits";
import type { ParsedPage } from "./types";

function collectText(node: unknown, result: string[]): void {
  if (Array.isArray(node)) {
    for (const item of node) {
      collectText(item, result);
    }
    return;
  }

  if (!node || typeof node !== "object") {
    return;
  }

  for (const [key, value] of Object.entries(node)) {
    const isTextNode = key === "a:t" || key.endsWith(":t") || key === "t";

    if (isTextNode) {
      if (typeof value === "string" || typeof value === "number") {
        result.push(String(value));
      } else if (Array.isArray(value)) {
        for (const item of value) {
          if (typeof item === "string" || typeof item === "number") {
            result.push(String(item));
          }
        }
      }
      continue;
    }

    collectText(value, result);
  }
}

export function parsePptx(data: ArrayBuffer): ParsedPage[] {
  let files: Record<string, Uint8Array>;

  try {
    files = unzipSync(new Uint8Array(data));
  } catch {
    throw new ParseFailedError();
  }

  const slideEntries = Object.keys(files)
    .map((name) => {
      const match = name.match(/^ppt\/slides\/slide(\d+)\.xml$/);
      return match ? { name, pageNumber: Number(match[1]) } : null;
    })
    .filter(
      (entry): entry is { name: string; pageNumber: number } => entry !== null,
    )
    .sort((left, right) => left.pageNumber - right.pageNumber);

  if (slideEntries.length === 0) {
    throw new ParseFailedError();
  }

  if (slideEntries.length > MAX_PAGES) {
    throw new TooManyPagesError();
  }

  const parser = new XMLParser({
    ignoreAttributes: true,
    parseTagValue: false,
    trimValues: true,
  });

  try {
    return slideEntries.map(({ name, pageNumber }) => {
      const parsed = parser.parse(strFromU8(files[name]));
      const textNodes: string[] = [];
      collectText(parsed, textNodes);

      const cleanedNodes = textNodes
        .map((text) => text.trim())
        .filter(Boolean);

      return {
        pageNumber,
        title: cleanedNodes[0] ?? null,
        text: cleanedNodes.join("\n"),
      };
    });
  } catch {
    throw new ParseFailedError();
  }
}
