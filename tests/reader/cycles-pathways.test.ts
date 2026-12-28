/**
 * Parent-style cycles through every pathway that stands on the ODT style
 * registry: readOdt, odtToHtml, odtToMarkdown and odtToTypst.
 *
 * Each resolves a cycle as DS4-10 says and tells the caller nothing in this
 * unit (DS4-12, DS4-16). The documents are built in the test. Each case runs
 * first in a child process on the built dist/, then in-process
 * (tests/hostile-case.ts; DS4-19, DS4-23).
 */

import { describe, test } from "@jest/globals";
import { strToU8, zipSync } from "fflate";
import * as readModule from "../../src/odt/read/index.js";
import * as htmlModule from "../../src/odt/to-html/index.js";
import * as markdownModule from "../../src/odt/to-markdown/index.js";
import * as typstModule from "../../src/odt/to-typst/index.js";
import { HOSTILE_TIMEOUT_MS, runHostile } from "../hostile-case.js";

const NS =
  ' xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"' +
  ' xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"' +
  ' xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"' +
  ' xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"' +
  ' xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"' +
  ' xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"' +
  ' xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"' +
  ' xmlns:xlink="http://www.w3.org/1999/xlink"';

const MANIFEST =
  '<?xml version="1.0" encoding="UTF-8"?>' +
  '<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.4">' +
  '<manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/>' +
  '<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>' +
  '<manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>' +
  "</manifest:manifest>";

/** An .odt whose common styles (styles.xml office:styles, in this order) are `common`, base64. */
function odt(common: string, body: string, extra: Record<string, Uint8Array> = {}): string {
  const bytes = zipSync({
    mimetype: strToU8("application/vnd.oasis.opendocument.text"),
    "META-INF/manifest.xml": strToU8(MANIFEST),
    "styles.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><office:document-styles${NS} office:version="1.4">` +
        `<office:styles>${common}</office:styles></office:document-styles>`,
    ),
    "content.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><office:document-content${NS} office:version="1.4">` +
        `<office:body><office:text>${body}</office:text></office:body></office:document-content>`,
    ),
    ...extra,
  });
  return Buffer.from(bytes).toString("base64");
}

/** A paragraph style with a parent and text properties. */
const para = (name: string, parent: string, textAttrs: string) =>
  `<style:style style:name="${name}" style:family="paragraph" style:parent-style-name="${parent}">` +
  `<style:text-properties ${textAttrs}/></style:style>`;

// Markers: each style sets one text property that no other style sets.
const A = 'fo:color="#00000a"';
const B = 'fo:font-size="13pt"';
const C = 'fo:text-transform="uppercase"';
const D = 'fo:background-color="#00000d"';
const BODY = '<text:p text:style-name="A">x</text:p>';

/** A→A; A↔B defined A, B; and the lead-in A→B→C↔D defined A, B, C, D. */
const SHAPES: [shape: string, file: string, textStyle: Record<string, unknown>][] = [
  // DS4-10: a style that names itself resolves with no parent.
  ["A→A", odt(para("A", "A", A), BODY), { fontColor: "#00000a" }],
  // DS4-10: B, defined last, loses its parent; A keeps B.
  ["A↔B", odt(para("A", "B", A) + para("B", "A", B), BODY), { fontColor: "#00000a", fontSize: 13 }],
  // DS4-10: D, defined last of C and D, loses its parent; A, B and C keep theirs.
  [
    "A→B→C↔D",
    odt(para("A", "B", A) + para("B", "C", B) + para("C", "D", C) + para("D", "C", D), BODY),
    { fontColor: "#00000a", fontSize: 13, textTransform: "uppercase", highlightColor: "#00000d" },
  ],
];

const MODULES = {
  read: ["odt/read/index", readModule],
  html: ["odt/to-html/index", htmlModule],
  markdown: ["odt/to-markdown/index", markdownModule],
  typst: ["odt/to-typst/index", typstModule],
} as const;

const PROBE = String.raw`async (mods, input) => {
  const bytes = Uint8Array.from(Buffer.from(input.odt, "base64"));
  switch (input.call) {
    case "readOdt": {
      const p = mods.read.readOdt(bytes).body[0];
      return { kind: p.kind, textStyle: p.textStyle ?? null };
    }
    case "odtToHtml":
      return { holdsColour: mods.html.odtToHtml(bytes).includes("#00000a") };
    case "odtToMarkdown":
      return { text: mods.markdown.odtToMarkdown(bytes).trim() };
    case "odtToTypst":
      return { holdsColour: mods.typst.odtToTypst(bytes).includes("00000a") };
    case "families": {
      const body = mods.read.readOdt(bytes).body;
      const p = body.find((n) => n.kind === "paragraph");
      const t = body.find((n) => n.kind === "table");
      const span = p.spans.find((s) => s.text === "span");
      const image = p.spans.find((s) => s.kind === "image");
      return {
        span: span?.style?.fontColor ?? null,
        row: t.rows[0].rowStyle?.backgroundColor ?? null,
        cell: t.rows[0].cells[0].cellStyle?.backgroundColor ?? null,
        column: t.rows[0].cells[1].cellStyle?.columnWidth ?? null,
        frame: image?.wrapMode ?? null,
      };
    }
    case "all": {
      mods.read.readOdt(bytes);
      mods.html.odtToHtml(bytes);
      mods.markdown.odtToMarkdown(bytes);
      mods.typst.odtToTypst(bytes);
      return "returned";
    }
  }
}`;

const run = (name: string, input: Record<string, unknown>, expected: unknown) =>
  runHostile({ name, probe: PROBE, modules: MODULES, input, expected });

describe.each(SHAPES)(
  "ODT pathways on a parent cycle, %s (DS4-10, DS4-16)",
  (shape, file, textStyle) => {
    test(
      "W-1 readOdt returns; the paragraph's text style holds what DS4-10 says each style inherits",
      () => run(`W-1 ${shape}`, { call: "readOdt", odt: file }, { kind: "paragraph", textStyle }),
      HOSTILE_TIMEOUT_MS,
    );

    test(
      "W-2 odtToHtml returns, and the HTML holds A's colour (DS4-10, DS4-16)",
      () => run(`W-2 ${shape}`, { call: "odtToHtml", odt: file }, { holdsColour: true }),
      HOSTILE_TIMEOUT_MS,
    );

    test(
      "W-3 odtToMarkdown returns (DS4-10, DS4-16)",
      () => run(`W-3 ${shape}`, { call: "odtToMarkdown", odt: file }, { text: "x" }),
      HOSTILE_TIMEOUT_MS,
    );

    test(
      "W-4 odtToTypst returns, and the source holds A's colour (DS4-10, DS4-16)",
      () => run(`W-4 ${shape}`, { call: "odtToTypst", odt: file }, { holdsColour: true }),
      HOSTILE_TIMEOUT_MS,
    );
  },
);

describe("ODT pathways — every family (DS4-10)", () => {
  test(
    "W-5 readOdt returns when each family's style names itself, and each body node carries its own style's value (DS4-10: no parent, own properties)",
    () => {
      const self = (name: string, family: string, props: string) =>
        `<style:style style:name="${name}" style:family="${family}" style:parent-style-name="${name}">${props}</style:style>`;
      const common =
        self("T", "text", '<style:text-properties fo:color="#00000e"/>') +
        self("Row", "table-row", '<style:table-row-properties fo:background-color="#0000a1"/>') +
        self("Cell", "table-cell", '<style:table-cell-properties fo:background-color="#0000c1"/>') +
        self("Col", "table-column", '<style:table-column-properties style:column-width="2cm"/>') +
        self("G", "graphic", '<style:graphic-properties style:wrap="left"/>');
      const body =
        '<text:p><text:span text:style-name="T">span</text:span>' +
        '<draw:frame draw:style-name="G" draw:name="F" text:anchor-type="as-char" svg:width="1cm" svg:height="1cm">' +
        '<draw:image xlink:href="Pictures/p.png"/></draw:frame></text:p>' +
        '<table:table table:name="T1"><table:table-column/><table:table-column table:style-name="Col"/>' +
        '<table:table-row table:style-name="Row">' +
        '<table:table-cell table:style-name="Cell"><text:p>c</text:p></table:table-cell>' +
        "<table:table-cell><text:p>d</text:p></table:table-cell>" +
        "</table:table-row></table:table>";
      const file = odt(common, body, {
        "Pictures/p.png": new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
      });
      return run(
        "W-5",
        { call: "families", odt: file },
        { span: "#00000e", row: "#0000a1", cell: "#0000c1", column: "2cm", frame: "left" },
      );
    },
    HOSTILE_TIMEOUT_MS,
  );

  test.each([
    // The advisory's shape, rebuilt here: two parts with no namespace declarations and no
    // manifest; paragraph styles with no properties; the body's one paragraph uses A.
    [
      "a style that names itself",
      '<style:style style:name="A" style:family="paragraph" style:parent-style-name="A"/>',
    ],
    [
      "two styles that name each other",
      '<style:style style:name="A" style:family="paragraph" style:parent-style-name="B"/>' +
        '<style:style style:name="B" style:family="paragraph" style:parent-style-name="A"/>',
    ],
  ])(
    "W-6 the reported input shape, %s: all four functions return (DS4-1, DS4-3)",
    (shape, styles) => {
      const file = Buffer.from(
        zipSync({
          "content.xml": strToU8(
            '<office:document-content><office:body><office:text><text:p text:style-name="A">x</text:p></office:text></office:body></office:document-content>',
          ),
          "styles.xml": strToU8(
            `<office:document-styles><office:styles>${styles}</office:styles></office:document-styles>`,
          ),
        }),
      ).toString("base64");
      return run(`W-6 ${shape}`, { call: "all", odt: file }, "returned");
    },
    HOSTILE_TIMEOUT_MS,
  );
});
