import { describe, expect, test } from "@jest/globals";
import { strFromU8, unzipSync } from "fflate";
import { OdtDocument } from "../src/build-or-fill/build-odt/document.js";
import { OdsDocument } from "../src/ods/index.js";
import { markdownToOdt } from "../src/markdown/to-odt/index.js";
import { htmlToOdt } from "../src/html/to-odt/index.js";
import { readOdt } from "../src/odt/read/parser.js";
import { odtToMarkdown } from "../src/odt/to-markdown/index.js";

function contentXml(bytes: Uint8Array): string {
  return strFromU8(unzipSync(bytes)["content.xml"]);
}

function paragraphs(xml: string): string[] {
  return xml.match(/<text:[ph](?:\s[^>]*)?(?:\/>|>[\s\S]*?<\/text:[ph]>)/g) ?? [];
}

describe("issue #107: white space in paragraph content", () => {
  test("repeated, leading and trailing spaces are written as <text:s>", async () => {
    const doc = new OdtDocument();
    doc.addParagraph("a     b");
    doc.addParagraph("   indented");
    doc.addParagraph("trail  ");
    const ps = paragraphs(contentXml(await doc.save()));
    expect(ps).toEqual([
      '<text:p text:style-name="Standard">a<text:s text:c="5"/>b</text:p>',
      '<text:p text:style-name="Standard"><text:s text:c="3"/>indented</text:p>',
      '<text:p text:style-name="Standard">trail<text:s text:c="2"/></text:p>',
    ]);
  });

  test("tabs and line feeds in runs are written as <text:tab/> and <text:line-break/>", async () => {
    const doc = new OdtDocument();
    doc.addParagraph("col1\tcol2");
    doc.addParagraph("line1\nline2");
    const ps = paragraphs(contentXml(await doc.save()));
    expect(ps).toEqual([
      '<text:p text:style-name="Standard">col1<text:tab/>col2</text:p>',
      '<text:p text:style-name="Standard">line1<text:line-break/>line2</text:p>',
    ]);
  });

  test("inline runs are not separated by pretty-printing newlines", async () => {
    const bytes = await htmlToOdt("<p>H<sub>2</sub>O</p>");
    const xml = contentXml(bytes);
    expect(xml).toContain('H<text:span text:style-name="T1">2</text:span>O</text:p>');
    expect(JSON.stringify(await odtToMarkdown(bytes))).not.toContain("\\nH");
  });

  test("a space run split across neighbouring runs is preserved", async () => {
    const doc = new OdtDocument();
    doc.addParagraph((p) => {
      p.addText("a ");
      p.addText(" b", { bold: true });
      p.addText(" c");
    });
    const xml = contentXml(await doc.save());
    expect(paragraphs(xml)[0]).toBe(
      '<text:p text:style-name="Standard">a<text:s/><text:span text:style-name="T1"><text:s/>b</text:span> c</text:p>',
    );
  });

  test("code block indentation from markdownToOdt survives", async () => {
    const bytes = await markdownToOdt("```python\ndef f():\n    return  1\n```\n");
    const xml = contentXml(bytes);
    expect(xml).toContain('<text:s text:c="4"/>return<text:s text:c="2"/>1');
    expect(xml).toContain("<text:line-break/>");
  });

  test("spreadsheet cell text keeps repeated spaces and line feeds", async () => {
    const ods = new OdsDocument();
    ods.addSheet("S").addRow(["a  b", "line\nbreak"]);
    const ps = paragraphs(contentXml(await ods.save()));
    expect(ps).toEqual([
      '<text:p>a<text:s text:c="2"/>b</text:p>',
      "<text:p>line<text:line-break/>break</text:p>",
    ]);
  });

  test("readOdt reads the preserved white space back", async () => {
    const doc = new OdtDocument();
    doc.addParagraph("   indented   text");
    doc.addParagraph("a\tb");
    const bytes = await doc.save();
    expect(contentXml(bytes)).toContain('<text:s text:c="3"/>indented<text:s text:c="3"/>text');
    const model = readOdt(bytes) as unknown as {
      body: { spans?: { text: string }[] }[];
    };
    const texts = model.body.map((b) => (b.spans ?? []).map((s) => s.text).join(""));
    expect(texts).toEqual(["   indented   text", "a\tb"]);
  });
});
