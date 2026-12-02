import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { ParseFailedError, TooManyPagesError } from "./errors";
import { MAX_PAGES } from "./limits";
import type { ParsedPage } from "./types";

export async function parsePdf(data: ArrayBuffer): Promise<ParsedPage[]> {
  const loadingTask = getDocument({
    data: new Uint8Array(data),
    useSystemFonts: true,
  });

  let document;

  try {
    document = await loadingTask.promise;
  } catch {
    throw new ParseFailedError();
  }

  try {
    if (document.numPages > MAX_PAGES) {
      throw new TooManyPagesError();
    }

    const pages: ParsedPage[] = [];

    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();

      pages.push({
        pageNumber,
        title: null,
        text,
      });

      page.cleanup();
    }

    return pages;
  } catch (error) {
    if (error instanceof TooManyPagesError) {
      throw error;
    }

    throw new ParseFailedError();
  } finally {
    await loadingTask.destroy();
  }
}
