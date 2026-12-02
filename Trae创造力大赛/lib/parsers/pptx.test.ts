import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { parsePptx } from "./pptx";

function toArrayBuffer(data: Uint8Array): ArrayBuffer {
  return data.buffer.slice(
    data.byteOffset,
    data.byteOffset + data.byteLength,
  ) as ArrayBuffer;
}

function slideXml(text: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:sp>
        <p:txBody>
          <a:p><a:r><a:t>${text}</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:sld>`;
}

describe("parsePptx", () => {
  it("按 slide 编号还原页序并提取文本", () => {
    const zipped = zipSync({
      "ppt/slides/slide2.xml": strToU8(slideXml("第二个概念")),
      "ppt/slides/slide10.xml": strToU8(slideXml("第十页概念")),
      "ppt/slides/slide1.xml": strToU8(slideXml("动态规划")),
      "ppt/slides/_rels/slide1.xml.rels": strToU8("<Relationships />"),
    });

    const pages = parsePptx(toArrayBuffer(zipped));

    expect(pages.map((page) => page.pageNumber)).toEqual([1, 2, 10]);
    expect(pages[0].title).toBe("动态规划");
    expect(pages[1].text).toContain("第二个概念");
    expect(pages[2].text).toContain("第十页概念");
  });
});
