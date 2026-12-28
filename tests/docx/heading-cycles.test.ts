/**
 * `w:basedOn` cycles in the heading-level walk of docxToOdt.
 *
 * ECMA-376 Part 1 §17.7.1 has a consumer "trace the hierarchy (following
 * each basedOn value) back to a style which has no basedOn element"; it says
 * nothing of a hierarchy that never reaches one. The narrow fix ships first
 * (DS4-2): the heading walk stops at the first style id it has already met,
 * as getStyleChain does (DS4-11), and adds no warning (DS4-18). What a
 * cycle should resolve to is ruled with the rebuild of the DOCX style code.
 *
 * Every case runs first in a child process on the built dist/, then
 * in-process (tests/hostile-case.ts; DS4-19, DS4-23).
 */

import { describe, test } from "@jest/globals";
import * as fflate from "fflate";
import * as docxModule from "../../src/docx/to-odt/index.js";
import { HOSTILE_TIMEOUT_MS, runHostile } from "../hostile-case.js";

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';

/** A .docx whose one paragraph has paragraph style A, its run `rPr`; base64. */
function docx(styles: string, rPr = ""): string {
  const parts: Record<string, string> = {
    "[Content_Types].xml":
      '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
      "</Types>",
    "_rels/.rels":
      '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      "</Relationships>",
    "word/_rels/document.xml.rels":
      '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      "</Relationships>",
    "word/document.xml":
      `<?xml version="1.0" encoding="UTF-8"?><w:document ${W}><w:body>` +
      `<w:p><w:pPr><w:pStyle w:val="A"/></w:pPr><w:r>${rPr}<w:t>x</w:t></w:r></w:p>` +
      "</w:body></w:document>",
    "word/styles.xml": `<?xml version="1.0" encoding="UTF-8"?><w:styles ${W}>${styles}</w:styles>`,
  };
  const files: Record<string, Uint8Array> = {};
  for (const [path, content] of Object.entries(parts)) files[path] = fflate.strToU8(content);
  return Buffer.from(fflate.zipSync(files)).toString("base64");
}

/** A style of `type` (paragraph unless given), its `w:basedOn` when `basedOn` is set, and `w:name` (its id unless given). */
const style = (id: string, basedOn: string | null, name = id, type = "paragraph") =>
  `<w:style w:type="${type}" w:styleId="${id}"><w:name w:val="${name}"/>` +
  (basedOn === null ? "" : `<w:basedOn w:val="${basedOn}"/>`) +
  "</w:style>";

const MODULES = {
  docx: ["docx/to-odt/index", docxModule],
  fflate: ["package:fflate", fflate],
} as const;

/**
 * The outline levels of the `text:h` elements in content.xml, the number of
 * `text:p`, and the warnings; or, with `input.compare`, whether two
 * conversions' content.xml and styles.xml are the same.
 */
const PROBE = String.raw`async ({ docx, fflate }, input) => {
  const convert = async (b64) => {
    const { bytes, warnings } = await docx.docxToOdt(Uint8Array.from(Buffer.from(b64, "base64")), input.options ?? {});
    const files = fflate.unzipSync(bytes);
    return { content: fflate.strFromU8(files["content.xml"]), styles: fflate.strFromU8(files["styles.xml"]), warnings };
  };
  if (input.compare) {
    const [a, b] = [await convert(input.compare[0]), await convert(input.compare[1])];
    return { content: a.content === b.content, styles: a.styles === b.styles };
  }
  const { content, warnings } = await convert(input.docx);
  return {
    headings: [...content.matchAll(/<text:h\b[^>]*\btext:outline-level="(\d+)"/g)].map((m) => Number(m[1])),
    paragraphs: (content.match(/<text:p\b/g) ?? []).length,
    warnings,
  };
}`;

const run = (name: string, input: Record<string, unknown>, expected: unknown) =>
  runHostile({ name, probe: PROBE, modules: MODULES, input, expected });

const NOT_A_HEADING = { headings: [], paragraphs: 1, warnings: [] };
const heading = (level: number) => ({ headings: [level], paragraphs: 0, warnings: [] });

describe("docxToOdt — a w:basedOn cycle in the heading walk (DS4-2, DS4-11)", () => {
  test(
    "D-1 a style based on itself: returns, and the paragraph is not a heading (DS4-2, DS4-11); no warning (DS4-18)",
    () => run("D-1", { docx: docx(style("A", "A")) }, NOT_A_HEADING),
    HOSTILE_TIMEOUT_MS,
  );

  test(
    "D-2 a cycle of two: returns, not a heading (DS4-2, DS4-11); no warning (DS4-18)",
    () => run("D-2", { docx: docx(style("A", "B") + style("B", "A")) }, NOT_A_HEADING),
    HOSTILE_TIMEOUT_MS,
  );

  test(
    "D-3 a cycle of four: returns, not a heading (DS4-2, DS4-11); no warning (DS4-18)",
    () =>
      run(
        "D-3",
        { docx: docx(style("A", "B") + style("B", "C") + style("C", "D") + style("D", "A")) },
        NOT_A_HEADING,
      ),
    HOSTILE_TIMEOUT_MS,
  );

  test(
    "D-4 a lead-in A→B→C↔D: returns, not a heading (DS4-2, DS4-11); no warning (DS4-18)",
    () =>
      run(
        "D-4",
        { docx: docx(style("A", "B") + style("B", "C") + style("C", "D") + style("D", "C")) },
        NOT_A_HEADING,
      ),
    HOSTILE_TIMEOUT_MS,
  );

  test(
    'D-5 a heading inside the cycle: A↔B, B named "heading 2", gives level 2, found before the repeat (DS4-11)',
    () => run("D-5", { docx: docx(style("A", "B") + style("B", "A", "heading 2")) }, heading(2)),
    HOSTILE_TIMEOUT_MS,
  );

  test(
    'D-6 a heading on a lead-in style: A→B→C↔D, B named "heading 2", gives level 2 (DS4-11)',
    () =>
      run(
        "D-6",
        {
          docx: docx(
            style("A", "B") + style("B", "C", "heading 2") + style("C", "D") + style("D", "C"),
          ),
        },
        heading(2),
      ),
    HOSTILE_TIMEOUT_MS,
  );

  test(
    'D-7 control A→B→C, C named "heading 1": level 1, traced back to the style with no basedOn (ECMA-376 Part 1 §17.7.1)',
    () =>
      run(
        "D-7",
        { docx: docx(style("A", "B") + style("B", "C") + style("C", null, "heading 1")) },
        heading(1),
      ),
    HOSTILE_TIMEOUT_MS,
  );

  test(
    "D-8 the styleMap option names the style: level 2 before the walk is reached (DS4-2: the walk is all that changes)",
    () => run("D-8", { docx: docx(style("A", "A")), options: { styleMap: { A: 2 } } }, heading(2)),
    HOSTILE_TIMEOUT_MS,
  );

  test(
    'D-9 the paragraph\'s own style is a heading: A based on itself, named "heading 1", gives level 1 before the walk (DS4-2)',
    () => run("D-9", { docx: docx(style("A", "A", "heading 1")) }, heading(1)),
    HOSTILE_TIMEOUT_MS,
  );

  test(
    "D-10 the four cycle shapes add no warning (DS4-18)",
    () =>
      Promise.all(
        [
          style("A", "A"),
          style("A", "B") + style("B", "A"),
          style("A", "B") + style("B", "C") + style("C", "D") + style("D", "A"),
          style("A", "B") + style("B", "C") + style("C", "D") + style("D", "C"),
        ].map((s, i) => run(`D-10 shape ${i + 1}`, { docx: docx(s) }, NOT_A_HEADING)),
      ),
    4 * HOSTILE_TIMEOUT_MS,
  );

  test(
    "D-11 a character-style cycle X↔Y converts as the chain getStyleChain stops at, Y then X: content.xml and styles.xml as for X based on Y (DS4-2, DS4-11, DS4-R11)",
    () => {
      const run1 = '<w:rPr><w:rStyle w:val="X"/></w:rPr>';
      const pA = style("A", null);
      const cyclic = docx(
        pA +
          '<w:style w:type="character" w:styleId="X"><w:name w:val="X"/><w:basedOn w:val="Y"/><w:rPr><w:b/></w:rPr></w:style>' +
          '<w:style w:type="character" w:styleId="Y"><w:name w:val="Y"/><w:basedOn w:val="X"/><w:rPr><w:i/></w:rPr></w:style>',
        run1,
      );
      const chain = docx(
        pA +
          '<w:style w:type="character" w:styleId="X"><w:name w:val="X"/><w:basedOn w:val="Y"/><w:rPr><w:b/></w:rPr></w:style>' +
          '<w:style w:type="character" w:styleId="Y"><w:name w:val="Y"/><w:rPr><w:i/></w:rPr></w:style>',
        run1,
      );
      return run("D-11", { compare: [cyclic, chain] }, { content: true, styles: true });
    },
    HOSTILE_TIMEOUT_MS,
  );
});
