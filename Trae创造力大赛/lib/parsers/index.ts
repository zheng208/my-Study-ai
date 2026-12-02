import { NoTextLayerError, ParseFailedError, TooManyPagesError } from "./errors";
import { MAX_PAGES, MIN_TEXT_LENGTH } from "./limits";
import { parsePdf } from "./pdf";
import { parsePptx } from "./pptx";
import type { ParsedPage } from "./types";

export type { ParsedPage } from "./types";
export { NoTextLayerError, ParseFailedError, TooManyPagesError } from "./errors";

export async function parseCourseDocument(file: File): Promise<ParsedPage[]> {
  const fileName = file.name.toLowerCase();
  const buffer = await file.arrayBuffer();

  let pages: ParsedPage[];

  if (fileName.endsWith(".pdf")) {
    pages = await parsePdf(buffer);
  } else if (fileName.endsWith(".pptx")) {
    pages = parsePptx(buffer);
  } else {
    throw new ParseFailedError();
  }

  if (pages.length > MAX_PAGES) {
    throw new TooManyPagesError();
  }

  const totalTextLength = pages.reduce(
    (total, page) => total + page.text.length,
    0,
  );

  if (totalTextLength < MIN_TEXT_LENGTH) {
    throw new NoTextLayerError();
  }

  return pages;
}
