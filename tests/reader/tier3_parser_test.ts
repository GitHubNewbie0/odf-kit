import { zipSync, strToU8 } from "fflate";
import { readFileSync } from "node:fs";
import { readOdt } from "../../src/odt/read/parser.js";
import type {
  ParagraphNode,
  HeadingNode,
  SectionNode,
  TrackedChangeNode,
  TableNode,
  ImageNode,
} from "../../src/odt/read/types.js";

// ============================================================
// Minimal ODT builder helpers
// ============================================================

/**
 * Build a minimal content.xml string.
 *
 * @param autoStyles - XML for office:automatic-styles children (styles).
 * @param body       - XML for office:text children (body nodes).
 */
function contentXml(autoStyles: string, body: string): string {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    "<office:document-content" +
    ' xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"' +
    ' xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"' +
    ' xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"' +
    ' xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"' +
    ' xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"' +
    ' xmlns:dc="http://purl.org/dc/elements/1.1/">' +
    `<office:automatic-styles>${autoStyles}</office:automatic-styles>` +
    "<office:body>" +
    `<office:text>${body}</office:text>` +
    "</office:body>" +
    "</office:document-content>"
  );
}

/**
 * Build a minimal styles.xml string with a page layout and master page.
 *
 * @param pageLayoutProps - Attributes for style:page-layout-properties.
 * @param headerBody      - XML for style:header children (body nodes).
 * @param footerBody      - XML for style:footer children (body nodes).
 * @param firstHeaderBody - XML for style:header-first children (or empty).
 * @param firstFooterBody - XML for style:footer-first children (or empty).
 */
function stylesXml(
  pageLayoutProps: string,
  headerBody = "",
  footerBody = "",
  firstHeaderBody = "",
  firstFooterBody = "",
): string {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    "<office:document-styles" +
    ' xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"' +
    ' xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"' +
    ' xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"' +
    ' xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0">' +
    "<office:automatic-styles>" +
    '<style:page-layout style:name="pm1">' +
    `<style:page-layout-properties ${pageLayoutProps}/>` +
    "</style:page-layout>" +
    "</office:automatic-styles>" +
    "<office:master-styles>" +
    '<style:master-page style:name="Standard" style:page-layout-name="pm1">' +
    (headerBody ? `<style:header>${headerBody}</style:header>` : "") +
    (footerBody ? `<style:footer>${footerBody}</style:footer>` : "") +
    (firstHeaderBody ? `<style:header-first>${firstHeaderBody}</style:header-first>` : "") +
    (firstFooterBody ? `<style:footer-first>${firstFooterBody}</style:footer-first>` : "") +
    "</style:master-page>" +
    "</office:master-styles>" +
    "</office:document-styles>"
  );
}

/**
 * Build a minimal ODT ZIP and return it as Uint8Array.
 * content.xml is required; styles.xml is optional.
 */
function makeOdt(content: string, styles?: string): Uint8Array {
  const files: Record<string, Uint8Array> = {
    "content.xml": strToU8(content),
    "META-INF/manifest.xml": strToU8(
      '<?xml version="1.0"?>' +
        '<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0">' +
        '<manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/>' +
        "</manifest:manifest>",
    ),
  };
  if (styles) files["styles.xml"] = strToU8(styles);
  return zipSync(files);
}

// ============================================================
// ParagraphStyle — extraction from paragraph properties
// ============================================================

describe("readOdt Tier 3 — ParagraphStyle extraction", () => {
  test("fo:text-align is extracted into paragraphStyle.textAlign", () => {
    const content = contentXml(
      '<style:style style:name="P1" style:family="paragraph">' +
        '<style:paragraph-properties fo:text-align="center"/>' +
        "</style:style>",
      '<text:p text:style-name="P1">aligned</text:p>',
    );
    const doc = readOdt(makeOdt(content));
    const para = doc.body.find((n) => n.kind === "paragraph") as ParagraphNode | undefined;
    expect(para?.paragraphStyle?.textAlign).toBe("center");
  });

  test("fo:text-align start and end values are preserved verbatim", () => {
    for (const value of ["start", "end"]) {
      const content = contentXml(
        `<style:style style:name="P1" style:family="paragraph">` +
          `<style:paragraph-properties fo:text-align="${value}"/>` +
          `</style:style>`,
        '<text:p text:style-name="P1">x</text:p>',
      );
      const doc = readOdt(makeOdt(content));
      const para = doc.body.find((n) => n.kind === "paragraph") as ParagraphNode | undefined;
      expect(para?.paragraphStyle?.textAlign).toBe(value);
    }
  });

  test("fo:margin-left is extracted into paragraphStyle.marginLeft", () => {
    const content = contentXml(
      '<style:style style:name="P1" style:family="paragraph">' +
        '<style:paragraph-properties fo:margin-left="1.5cm"/>' +
        "</style:style>",
      '<text:p text:style-name="P1">x</text:p>',
    );
    const doc = readOdt(makeOdt(content));
    const para = doc.body.find((n) => n.kind === "paragraph") as ParagraphNode | undefined;
    expect(para?.paragraphStyle?.marginLeft).toBe("1.5cm");
  });

  test("fo:margin-right is extracted into paragraphStyle.marginRight", () => {
    const content = contentXml(
      '<style:style style:name="P1" style:family="paragraph">' +
        '<style:paragraph-properties fo:margin-right="2cm"/>' +
        "</style:style>",
      '<text:p text:style-name="P1">x</text:p>',
    );
    const doc = readOdt(makeOdt(content));
    const para = doc.body.find((n) => n.kind === "paragraph") as ParagraphNode | undefined;
    expect(para?.paragraphStyle?.marginRight).toBe("2cm");
  });

  test("fo:margin-top is extracted into paragraphStyle.marginTop", () => {
    const content = contentXml(
      '<style:style style:name="P1" style:family="paragraph">' +
        '<style:paragraph-properties fo:margin-top="0.5cm"/>' +
        "</style:style>",
      '<text:p text:style-name="P1">x</text:p>',
    );
    const doc = readOdt(makeOdt(content));
    const para = doc.body.find((n) => n.kind === "paragraph") as ParagraphNode | undefined;
    expect(para?.paragraphStyle?.marginTop).toBe("0.5cm");
  });

  test("fo:space-before maps to paragraphStyle.marginTop", () => {
    const content = contentXml(
      '<style:style style:name="P1" style:family="paragraph">' +
        '<style:paragraph-properties fo:space-before="0.3cm"/>' +
        "</style:style>",
      '<text:p text:style-name="P1">x</text:p>',
    );
    const doc = readOdt(makeOdt(content));
    const para = doc.body.find((n) => n.kind === "paragraph") as ParagraphNode | undefined;
    expect(para?.paragraphStyle?.marginTop).toBe("0.3cm");
  });

  test("fo:margin-top takes precedence over fo:space-before", () => {
    const content = contentXml(
      '<style:style style:name="P1" style:family="paragraph">' +
        '<style:paragraph-properties fo:margin-top="1cm" fo:space-before="0.2cm"/>' +
        "</style:style>",
      '<text:p text:style-name="P1">x</text:p>',
    );
    const doc = readOdt(makeOdt(content));
    const para = doc.body.find((n) => n.kind === "paragraph") as ParagraphNode | undefined;
    expect(para?.paragraphStyle?.marginTop).toBe("1cm");
  });

  test("fo:margin-bottom is extracted into paragraphStyle.marginBottom", () => {
    const content = contentXml(
      '<style:style style:name="P1" style:family="paragraph">' +
        '<style:paragraph-properties fo:margin-bottom="0.5cm"/>' +
        "</style:style>",
      '<text:p text:style-name="P1">x</text:p>',
    );
    const doc = readOdt(makeOdt(content));
    const para = doc.body.find((n) => n.kind === "paragraph") as ParagraphNode | undefined;
    expect(para?.paragraphStyle?.marginBottom).toBe("0.5cm");
  });

  test("fo:space-after maps to paragraphStyle.marginBottom", () => {
    const content = contentXml(
      '<style:style style:name="P1" style:family="paragraph">' +
        '<style:paragraph-properties fo:space-after="0.4cm"/>' +
        "</style:style>",
      '<text:p text:style-name="P1">x</text:p>',
    );
    const doc = readOdt(makeOdt(content));
    const para = doc.body.find((n) => n.kind === "paragraph") as ParagraphNode | undefined;
    expect(para?.paragraphStyle?.marginBottom).toBe("0.4cm");
  });

  test("fo:line-height is extracted into paragraphStyle.lineHeight", () => {
    const content = contentXml(
      '<style:style style:name="P1" style:family="paragraph">' +
        '<style:paragraph-properties fo:line-height="150%"/>' +
        "</style:style>",
      '<text:p text:style-name="P1">x</text:p>',
    );
    const doc = readOdt(makeOdt(content));
    const para = doc.body.find((n) => n.kind === "paragraph") as ParagraphNode | undefined;
    expect(para?.paragraphStyle?.lineHeight).toBe("150%");
  });

  test("paragraphStyle is absent when no paragraph properties are set", () => {
    const content = contentXml(
      '<style:style style:name="P1" style:family="paragraph">' +
        '<style:text-properties fo:font-size="12pt"/>' +
        "</style:style>",
      '<text:p text:style-name="P1">x</text:p>',
    );
    const doc = readOdt(makeOdt(content));
    const para = doc.body.find((n) => n.kind === "paragraph") as ParagraphNode | undefined;
    expect(para?.paragraphStyle).toBeUndefined();
  });

  test("paragraphStyle is set on headings too", () => {
    const content = contentXml(
      '<style:style style:name="H1" style:family="paragraph">' +
        '<style:paragraph-properties fo:text-align="center"/>' +
        "</style:style>",
      '<text:h text:outline-level="1" text:style-name="H1">Title</text:h>',
    );
    const doc = readOdt(makeOdt(content));
    const heading = doc.body.find((n) => n.kind === "heading") as HeadingNode | undefined;
    expect(heading?.paragraphStyle?.textAlign).toBe("center");
  });

  test("style:writing-mode is extracted into paragraphStyle.writingMode", () => {
    const content = contentXml(
      '<style:style style:name="P1" style:family="paragraph">' +
        '<style:paragraph-properties style:writing-mode="rl-tb"/>' +
        "</style:style>",
      '<text:p text:style-name="P1">rtl</text:p>',
    );
    const doc = readOdt(makeOdt(content));
    const para = doc.body.find((n) => n.kind === "paragraph") as ParagraphNode | undefined;
    expect(para?.paragraphStyle?.writingMode).toBe("rl-tb");
  });

  test("writing-mode is read when no alignment is present (the RTL default case)", () => {
    // LibreOffice omits fo:text-align entirely at default alignment and lets
    // direction imply it. Dropping writing-mode here left-aligns the paragraph
    // even though no alignment value was lost, because none existed.
    const content = contentXml(
      '<style:style style:name="P1" style:family="paragraph">' +
        '<style:paragraph-properties style:writing-mode="rl-tb"/>' +
        "</style:style>",
      '<text:p text:style-name="P1">rtl</text:p>',
    );
    const doc = readOdt(makeOdt(content));
    const para = doc.body.find((n) => n.kind === "paragraph") as ParagraphNode | undefined;
    expect(para?.paragraphStyle?.textAlign).toBeUndefined();
    expect(para?.paragraphStyle?.writingMode).toBe("rl-tb");
  });

  test("writing-mode and alignment are independent", () => {
    const content = contentXml(
      '<style:style style:name="P1" style:family="paragraph">' +
        '<style:paragraph-properties style:writing-mode="rl-tb" fo:text-align="left"/>' +
        "</style:style>",
      '<text:p text:style-name="P1">rtl but left</text:p>',
    );
    const doc = readOdt(makeOdt(content));
    const para = doc.body.find((n) => n.kind === "paragraph") as ParagraphNode | undefined;
    expect(para?.paragraphStyle?.writingMode).toBe("rl-tb");
    expect(para?.paragraphStyle?.textAlign).toBe("left");
  });

  test("writing-mode from a real LibreOffice RTL document", () => {
    // Tier 1: a real LibreOffice file, not reconstructed XML. The inline
    // tests above assert what we believe LibreOffice writes; this one
    // asserts what it actually wrote.
    const bytes = readFileSync(new URL("./fixtures/alignment-rtl.odt", import.meta.url));
    const doc = readOdt(new Uint8Array(bytes));
    const paras = (doc.body.filter((n) => n.kind === "paragraph") as ParagraphNode[]).filter(
      (p) => p.spans.length > 0,
    );
    // Every paragraph in the document is right-to-left.
    for (const p of paras) {
      expect(p.paragraphStyle?.writingMode).toBe("rl-tb");
    }
    // First: default alignment — LibreOffice writes NO fo:text-align at all
    // and lets direction imply it. This is the case behind #82: a reader that
    // ignores writing-mode left-aligns it without any alignment having been lost.
    expect(paras[0]?.paragraphStyle?.textAlign).toBeUndefined();
    // Second and third: explicit right and left, proving direction and
    // alignment are orthogonal.
    expect(paras[1]?.paragraphStyle?.textAlign).toBe("right");
    expect(paras[2]?.paragraphStyle?.textAlign).toBe("left");
  });
});

// ============================================================
// Page layout — parsePageLayout
// ============================================================

describe("readOdt Tier 3 — page layout", () => {
  test("pageLayout is undefined when no styles.xml present", () => {
    const content = contentXml("", "<text:p>x</text:p>");
    const doc = readOdt(makeOdt(content)); // no styles.xml
    expect(doc.pageLayout).toBeUndefined();
  });

  test("parses fo:page-width into pageLayout.width", () => {
    const doc = readOdt(
      makeOdt(contentXml("", "<text:p>x</text:p>"), stylesXml('fo:page-width="21cm"')),
    );
    expect(doc.pageLayout?.width).toBe("21cm");
  });

  test("parses fo:page-height into pageLayout.height", () => {
    const doc = readOdt(
      makeOdt(contentXml("", "<text:p>x</text:p>"), stylesXml('fo:page-height="29.7cm"')),
    );
    expect(doc.pageLayout?.height).toBe("29.7cm");
  });

  test("parses all four margin properties", () => {
    const doc = readOdt(
      makeOdt(
        contentXml("", "<text:p>x</text:p>"),
        stylesXml(
          'fo:margin-top="2cm" fo:margin-bottom="2cm" fo:margin-left="2.5cm" fo:margin-right="2.5cm"',
        ),
      ),
    );
    expect(doc.pageLayout?.marginTop).toBe("2cm");
    expect(doc.pageLayout?.marginBottom).toBe("2cm");
    expect(doc.pageLayout?.marginLeft).toBe("2.5cm");
    expect(doc.pageLayout?.marginRight).toBe("2.5cm");
  });

  test("orientation is portrait when height > width", () => {
    const doc = readOdt(
      makeOdt(
        contentXml("", "<text:p>x</text:p>"),
        stylesXml('fo:page-width="21cm" fo:page-height="29.7cm"'),
      ),
    );
    expect(doc.pageLayout?.orientation).toBe("portrait");
  });

  test("orientation is landscape when width > height", () => {
    const doc = readOdt(
      makeOdt(
        contentXml("", "<text:p>x</text:p>"),
        stylesXml('fo:page-width="29.7cm" fo:page-height="21cm"'),
      ),
    );
    expect(doc.pageLayout?.orientation).toBe("landscape");
  });

  test("full A4 portrait page layout", () => {
    const doc = readOdt(
      makeOdt(
        contentXml("", "<text:p>x</text:p>"),
        stylesXml(
          'fo:page-width="21cm" fo:page-height="29.7cm" fo:margin-top="2.54cm" fo:margin-bottom="2.54cm" fo:margin-left="2.54cm" fo:margin-right="2.54cm"',
        ),
      ),
    );
    expect(doc.pageLayout?.width).toBe("21cm");
    expect(doc.pageLayout?.height).toBe("29.7cm");
    expect(doc.pageLayout?.marginTop).toBe("2.54cm");
    expect(doc.pageLayout?.orientation).toBe("portrait");
  });

  test("orientation is unit-aware: 11in wide × 21cm high is landscape (B1)", () => {
    // parseFloat compared bare numbers: 11 < 21 → portrait, for a page
    // that is physically 27.94cm wide × 21cm high. compareLengths is exact.
    const doc = readOdt(
      makeOdt(
        contentXml("", "<text:p>x</text:p>"),
        stylesXml('fo:page-width="11in" fo:page-height="21cm"'),
      ),
    );
    expect(doc.pageLayout?.orientation).toBe("landscape");
  });

  test("orientation: mixed units the other way is portrait", () => {
    const doc = readOdt(
      makeOdt(
        contentXml("", "<text:p>x</text:p>"),
        stylesXml('fo:page-width="21cm" fo:page-height="11in"'),
      ),
    );
    expect(doc.pageLayout?.orientation).toBe("portrait");
  });

  test("square page reports portrait (equal dimensions)", () => {
    const doc = readOdt(
      makeOdt(
        contentXml("", "<text:p>x</text:p>"),
        stylesXml('fo:page-width="21cm" fo:page-height="21cm"'),
      ),
    );
    expect(doc.pageLayout?.orientation).toBe("portrait");
  });
});

// ============================================================
// Headers and footers
// ============================================================

describe("readOdt Tier 3 — headers and footers", () => {
  test("header is undefined when no header in master page", () => {
    const doc = readOdt(
      makeOdt(contentXml("", "<text:p>x</text:p>"), stylesXml('fo:page-width="21cm"')),
    );
    expect(doc.header).toBeUndefined();
  });

  test("footer is undefined when no footer in master page", () => {
    const doc = readOdt(
      makeOdt(contentXml("", "<text:p>x</text:p>"), stylesXml('fo:page-width="21cm"')),
    );
    expect(doc.footer).toBeUndefined();
  });

  test("parses default header content as BodyNode[]", () => {
    const doc = readOdt(
      makeOdt(
        contentXml("", "<text:p>body</text:p>"),
        stylesXml('fo:page-width="21cm"', "<text:p>header text</text:p>"),
      ),
    );
    expect(doc.header).toBeDefined();
    expect(doc.header).toHaveLength(1);
    const para = doc.header![0] as ParagraphNode;
    expect(para.kind).toBe("paragraph");
    const textNode = para.spans.find((s) => !("kind" in s)) as { text: string } | undefined;
    expect(textNode?.text).toBe("header text");
  });

  test("parses default footer content as BodyNode[]", () => {
    const doc = readOdt(
      makeOdt(
        contentXml("", "<text:p>body</text:p>"),
        stylesXml('fo:page-width="21cm"', "", "<text:p>footer text</text:p>"),
      ),
    );
    expect(doc.footer).toBeDefined();
    expect(doc.footer).toHaveLength(1);
    const para = doc.footer![0] as ParagraphNode;
    const textNode = para.spans.find((s) => !("kind" in s)) as { text: string } | undefined;
    expect(textNode?.text).toBe("footer text");
  });

  test("parses first-page header content", () => {
    const doc = readOdt(
      makeOdt(
        contentXml("", "<text:p>body</text:p>"),
        stylesXml(
          'fo:page-width="21cm"',
          "<text:p>default header</text:p>",
          "",
          "<text:p>first page header</text:p>",
        ),
      ),
    );
    expect(doc.firstPageHeader).toBeDefined();
    const para = doc.firstPageHeader![0] as ParagraphNode;
    const textNode = para.spans.find((s) => !("kind" in s)) as { text: string } | undefined;
    expect(textNode?.text).toBe("first page header");
  });

  test("parses first-page footer content", () => {
    const doc = readOdt(
      makeOdt(
        contentXml("", "<text:p>body</text:p>"),
        stylesXml(
          'fo:page-width="21cm"',
          "",
          "<text:p>default footer</text:p>",
          "",
          "<text:p>first page footer</text:p>",
        ),
      ),
    );
    expect(doc.firstPageFooter).toBeDefined();
    const para = doc.firstPageFooter![0] as ParagraphNode;
    const textNode = para.spans.find((s) => !("kind" in s)) as { text: string } | undefined;
    expect(textNode?.text).toBe("first page footer");
  });

  test("header and footer are independent", () => {
    const doc = readOdt(
      makeOdt(
        contentXml("", "<text:p>body</text:p>"),
        stylesXml(
          'fo:page-width="21cm"',
          "<text:p>the header</text:p>",
          "<text:p>the footer</text:p>",
        ),
      ),
    );
    expect(doc.header).toBeDefined();
    expect(doc.footer).toBeDefined();
    const headerText = (doc.header![0] as ParagraphNode).spans.find((s) => !("kind" in s)) as
      { text: string } | undefined;
    const footerText = (doc.footer![0] as ParagraphNode).spans.find((s) => !("kind" in s)) as
      { text: string } | undefined;
    expect(headerText?.text).toBe("the header");
    expect(footerText?.text).toBe("the footer");
  });
});

// ============================================================
// SectionNode
// ============================================================

describe("readOdt Tier 3 — SectionNode", () => {
  test("text:section is surfaced as SectionNode in body", () => {
    const content = contentXml(
      "",
      '<text:section text:name="MySection"><text:p>section content</text:p></text:section>',
    );
    const doc = readOdt(makeOdt(content));
    const section = doc.body.find((n) => n.kind === "section") as SectionNode | undefined;
    expect(section).toBeDefined();
    expect(section?.kind).toBe("section");
  });

  test("section name is preserved on SectionNode", () => {
    const content = contentXml(
      "",
      '<text:section text:name="Introduction"><text:p>x</text:p></text:section>',
    );
    const doc = readOdt(makeOdt(content));
    const section = doc.body.find((n) => n.kind === "section") as SectionNode | undefined;
    expect(section?.name).toBe("Introduction");
  });

  test("section body contains its child paragraphs", () => {
    const content = contentXml(
      "",
      '<text:section text:name="S1">' +
        "<text:p>first</text:p>" +
        "<text:p>second</text:p>" +
        "</text:section>",
    );
    const doc = readOdt(makeOdt(content));
    const section = doc.body.find((n) => n.kind === "section") as SectionNode | undefined;
    expect(section?.body).toHaveLength(2);
    expect(section?.body[0].kind).toBe("paragraph");
    expect(section?.body[1].kind).toBe("paragraph");
  });

  test("section without a name has undefined name", () => {
    const content = contentXml("", "<text:section><text:p>x</text:p></text:section>");
    const doc = readOdt(makeOdt(content));
    const section = doc.body.find((n) => n.kind === "section") as SectionNode | undefined;
    expect(section?.name).toBeUndefined();
  });

  test("nodes before and after a section are preserved at body level", () => {
    const content = contentXml(
      "",
      "<text:p>before</text:p>" +
        '<text:section text:name="S1"><text:p>inside</text:p></text:section>' +
        "<text:p>after</text:p>",
    );
    const doc = readOdt(makeOdt(content));
    expect(doc.body[0].kind).toBe("paragraph");
    expect(doc.body[1].kind).toBe("section");
    expect(doc.body[2].kind).toBe("paragraph");
  });
});

// ============================================================
// Tracked changes — "final" mode (default)
// ============================================================

describe("readOdt Tier 3 — tracked changes final mode", () => {
  test("default mode includes insertion content as normal body nodes", () => {
    const content = contentXml(
      "",
      "<text:tracked-changes>" +
        '<text:changed-region text:id="ct1">' +
        "<text:insertion><dc:creator>Alice</dc:creator></text:insertion>" +
        "</text:changed-region>" +
        "</text:tracked-changes>" +
        '<text:change-start text:change-id="ct1"/>' +
        "<text:p>inserted paragraph</text:p>" +
        '<text:change-end text:change-id="ct1"/>',
    );
    const doc = readOdt(makeOdt(content));
    // Insertion content included normally, no TrackedChangeNode emitted
    const tc = doc.body.find((n) => n.kind === "tracked-change");
    expect(tc).toBeUndefined();
    const para = doc.body.find((n) => n.kind === "paragraph") as ParagraphNode | undefined;
    expect(para).toBeDefined();
  });

  test("default mode suppresses deletion content", () => {
    const content = contentXml(
      "",
      "<text:tracked-changes>" +
        '<text:changed-region text:id="ct2">' +
        "<text:deletion>" +
        "<dc:creator>Bob</dc:creator>" +
        "<text:p>deleted paragraph</text:p>" +
        "</text:deletion>" +
        "</text:changed-region>" +
        "</text:tracked-changes>" +
        "<text:p>kept paragraph</text:p>" +
        '<text:change text:change-id="ct2"/>',
    );
    const doc = readOdt(makeOdt(content));
    // Only the kept paragraph; deleted content not in body
    const paras = doc.body.filter((n) => n.kind === "paragraph") as ParagraphNode[];
    const texts = paras.map((p) =>
      p.spans
        .filter((s) => !("kind" in s))
        .map((s) => (s as { text: string }).text)
        .join(""),
    );
    expect(texts).toContain("kept paragraph");
    expect(texts).not.toContain("deleted paragraph");
  });

  test("explicit final mode behaves identically to default", () => {
    const content = contentXml(
      "",
      "<text:tracked-changes>" +
        '<text:changed-region text:id="ct3">' +
        "<text:deletion>" +
        "<dc:creator>Carol</dc:creator>" +
        "<text:p>deleted</text:p>" +
        "</text:deletion>" +
        "</text:changed-region>" +
        "</text:tracked-changes>" +
        "<text:p>kept</text:p>" +
        '<text:change text:change-id="ct3"/>',
    );
    const defaultDoc = readOdt(makeOdt(content));
    const explicitDoc = readOdt(makeOdt(content), { trackedChanges: "final" });
    expect(defaultDoc.body.length).toBe(explicitDoc.body.length);
  });
});

// ============================================================
// Tracked changes — "original" mode
// ============================================================

describe("readOdt Tier 3 — tracked changes original mode", () => {
  test("original mode suppresses insertion content", () => {
    const content = contentXml(
      "",
      "<text:tracked-changes>" +
        '<text:changed-region text:id="ct1">' +
        "<text:insertion><dc:creator>Alice</dc:creator></text:insertion>" +
        "</text:changed-region>" +
        "</text:tracked-changes>" +
        "<text:p>before</text:p>" +
        '<text:change-start text:change-id="ct1"/>' +
        "<text:p>inserted — should be suppressed</text:p>" +
        '<text:change-end text:change-id="ct1"/>' +
        "<text:p>after</text:p>",
    );
    const doc = readOdt(makeOdt(content), { trackedChanges: "original" });
    const paras = doc.body.filter((n) => n.kind === "paragraph") as ParagraphNode[];
    const texts = paras.map((p) =>
      p.spans
        .filter((s) => !("kind" in s))
        .map((s) => (s as { text: string }).text)
        .join(""),
    );
    expect(texts).toContain("before");
    expect(texts).toContain("after");
    expect(texts).not.toContain("inserted — should be suppressed");
  });

  test("original mode restores deletion content at change marker position", () => {
    const content = contentXml(
      "",
      "<text:tracked-changes>" +
        '<text:changed-region text:id="ct2">' +
        "<text:deletion>" +
        "<dc:creator>Bob</dc:creator>" +
        "<text:p>restored deletion</text:p>" +
        "</text:deletion>" +
        "</text:changed-region>" +
        "</text:tracked-changes>" +
        "<text:p>kept</text:p>" +
        '<text:change text:change-id="ct2"/>',
    );
    const doc = readOdt(makeOdt(content), { trackedChanges: "original" });
    const paras = doc.body.filter((n) => n.kind === "paragraph") as ParagraphNode[];
    const texts = paras.map((p) =>
      p.spans
        .filter((s) => !("kind" in s))
        .map((s) => (s as { text: string }).text)
        .join(""),
    );
    expect(texts).toContain("kept");
    expect(texts).toContain("restored deletion");
  });

  test("original mode emits no TrackedChangeNode values", () => {
    const content = contentXml(
      "",
      "<text:tracked-changes>" +
        '<text:changed-region text:id="ct3">' +
        "<text:insertion><dc:creator>X</dc:creator></text:insertion>" +
        "</text:changed-region>" +
        "</text:tracked-changes>" +
        '<text:change-start text:change-id="ct3"/>' +
        "<text:p>inserted</text:p>" +
        '<text:change-end text:change-id="ct3"/>',
    );
    const doc = readOdt(makeOdt(content), { trackedChanges: "original" });
    expect(doc.body.find((n) => n.kind === "tracked-change")).toBeUndefined();
  });
});

// ============================================================
// Tracked changes — "changes" mode
// ============================================================

describe("readOdt Tier 3 — tracked changes changes mode", () => {
  test("changes mode emits TrackedChangeNode for deletion at text:change position", () => {
    const content = contentXml(
      "",
      "<text:tracked-changes>" +
        '<text:changed-region text:id="ct1">' +
        "<text:deletion>" +
        "<dc:creator>Alice</dc:creator>" +
        "<dc:date>2026-01-15T10:00:00</dc:date>" +
        "<text:p>deleted content</text:p>" +
        "</text:deletion>" +
        "</text:changed-region>" +
        "</text:tracked-changes>" +
        "<text:p>normal paragraph</text:p>" +
        '<text:change text:change-id="ct1"/>',
    );
    const doc = readOdt(makeOdt(content), { trackedChanges: "changes" });
    const tc = doc.body.find((n) => n.kind === "tracked-change") as TrackedChangeNode | undefined;
    expect(tc).toBeDefined();
    expect(tc?.changeType).toBe("deletion");
    expect(tc?.changeId).toBe("ct1");
    expect(tc?.author).toBe("Alice");
    expect(tc?.date).toBe("2026-01-15T10:00:00");
  });

  test("deletion TrackedChangeNode contains the deleted body content", () => {
    const content = contentXml(
      "",
      "<text:tracked-changes>" +
        '<text:changed-region text:id="ct2">' +
        "<text:deletion>" +
        "<dc:creator>Bob</dc:creator>" +
        "<text:p>deleted paragraph</text:p>" +
        "</text:deletion>" +
        "</text:changed-region>" +
        "</text:tracked-changes>" +
        '<text:change text:change-id="ct2"/>',
    );
    const doc = readOdt(makeOdt(content), { trackedChanges: "changes" });
    const tc = doc.body.find((n) => n.kind === "tracked-change") as TrackedChangeNode | undefined;
    expect(tc?.body).toHaveLength(1);
    expect(tc?.body[0].kind).toBe("paragraph");
  });

  test("changes mode emits TrackedChangeNode for block-spanning insertion", () => {
    const content = contentXml(
      "",
      "<text:tracked-changes>" +
        '<text:changed-region text:id="ct3">' +
        "<text:insertion><dc:creator>Carol</dc:creator></text:insertion>" +
        "</text:changed-region>" +
        "</text:tracked-changes>" +
        '<text:change-start text:change-id="ct3"/>' +
        "<text:p>inserted paragraph</text:p>" +
        '<text:change-end text:change-id="ct3"/>',
    );
    const doc = readOdt(makeOdt(content), { trackedChanges: "changes" });
    const tc = doc.body.find((n) => n.kind === "tracked-change") as TrackedChangeNode | undefined;
    expect(tc).toBeDefined();
    expect(tc?.changeType).toBe("insertion");
    expect(tc?.changeId).toBe("ct3");
    expect(tc?.author).toBe("Carol");
  });

  test("insertion TrackedChangeNode body contains the inserted paragraphs", () => {
    const content = contentXml(
      "",
      "<text:tracked-changes>" +
        '<text:changed-region text:id="ct4">' +
        "<text:insertion><dc:creator>Dave</dc:creator></text:insertion>" +
        "</text:changed-region>" +
        "</text:tracked-changes>" +
        '<text:change-start text:change-id="ct4"/>' +
        "<text:p>first inserted</text:p>" +
        "<text:p>second inserted</text:p>" +
        '<text:change-end text:change-id="ct4"/>',
    );
    const doc = readOdt(makeOdt(content), { trackedChanges: "changes" });
    const tc = doc.body.find((n) => n.kind === "tracked-change") as TrackedChangeNode | undefined;
    expect(tc?.body).toHaveLength(2);
    expect(tc?.body[0].kind).toBe("paragraph");
    expect(tc?.body[1].kind).toBe("paragraph");
  });

  test("insertion content not duplicated as separate body nodes", () => {
    const content = contentXml(
      "",
      "<text:tracked-changes>" +
        '<text:changed-region text:id="ct5">' +
        "<text:insertion><dc:creator>Eve</dc:creator></text:insertion>" +
        "</text:changed-region>" +
        "</text:tracked-changes>" +
        '<text:change-start text:change-id="ct5"/>' +
        "<text:p>only inside tc node</text:p>" +
        '<text:change-end text:change-id="ct5"/>',
    );
    const doc = readOdt(makeOdt(content), { trackedChanges: "changes" });
    // The inserted paragraph should be inside the TrackedChangeNode body,
    // not also as a standalone paragraph in doc.body
    const standaloneParagraphs = doc.body.filter((n) => n.kind === "paragraph");
    expect(standaloneParagraphs).toHaveLength(0);
    const tc = doc.body.find((n) => n.kind === "tracked-change") as TrackedChangeNode;
    expect(tc?.body).toHaveLength(1);
  });

  test("format-change TrackedChangeNode has empty body", () => {
    const content = contentXml(
      "",
      "<text:tracked-changes>" +
        '<text:changed-region text:id="ct6">' +
        "<text:format-change><dc:creator>Frank</dc:creator></text:format-change>" +
        "</text:changed-region>" +
        "</text:tracked-changes>" +
        "<text:p>paragraph</text:p>" +
        '<text:change text:change-id="ct6"/>',
    );
    const doc = readOdt(makeOdt(content), { trackedChanges: "changes" });
    const tc = doc.body.find((n) => n.kind === "tracked-change") as TrackedChangeNode | undefined;
    expect(tc?.changeType).toBe("format-change");
    expect(tc?.body).toHaveLength(0);
  });

  test("normal body nodes coexist with TrackedChangeNode values", () => {
    const content = contentXml(
      "",
      "<text:tracked-changes>" +
        '<text:changed-region text:id="ct7">' +
        "<text:deletion><dc:creator>G</dc:creator><text:p>deleted</text:p></text:deletion>" +
        "</text:changed-region>" +
        "</text:tracked-changes>" +
        "<text:p>before</text:p>" +
        '<text:change text:change-id="ct7"/>' +
        "<text:p>after</text:p>",
    );
    const doc = readOdt(makeOdt(content), { trackedChanges: "changes" });
    expect(doc.body).toHaveLength(3); // before para + TrackedChangeNode + after para
    expect(doc.body[0].kind).toBe("paragraph");
    expect(doc.body[1].kind).toBe("tracked-change");
    expect(doc.body[2].kind).toBe("paragraph");
  });
});

// ============================================================
// registry.ts Tier 3 — graphicProps bag
// ============================================================

describe("buildRegistry Tier 3 — graphicProps", () => {
  // Import dynamically to keep the test focused on the public registry API
  test("style:graphic-properties attributes land in graphicProps", async () => {
    const { buildRegistry, resolve } = await import("../../src/odt/read/registry.js");
    const { parseXml } = await import("../../src/odt/read/xml-parser.js");

    const root = parseXml(
      "<office:document-content>" +
        "<office:automatic-styles>" +
        '<style:style style:name="fr1" style:family="graphic">' +
        '<style:graphic-properties style:wrap="left" style:run-through="foreground"/>' +
        "</style:style>" +
        "</office:automatic-styles>" +
        "</office:document-content>",
    );

    const registry = buildRegistry(root);
    const resolved = resolve(registry, "graphic", "fr1");
    expect(resolved.graphicProps.get("style:wrap")).toBe("left");
    expect(resolved.graphicProps.get("style:run-through")).toBe("foreground");
  });

  test("graphicProps is empty for styles with no graphic-properties element", async () => {
    const { buildRegistry, resolve } = await import("../../src/odt/read/registry.js");
    const { parseXml } = await import("../../src/odt/read/xml-parser.js");

    const root = parseXml(
      "<office:document-content>" +
        "<office:automatic-styles>" +
        '<style:style style:name="T1" style:family="text">' +
        '<style:text-properties fo:font-size="12pt"/>' +
        "</style:style>" +
        "</office:automatic-styles>" +
        "</office:document-content>",
    );

    const registry = buildRegistry(root);
    const resolved = resolve(registry, "text", "T1");
    // T4: DS4-14 — a resolved style answers per property and is not a Map, so
    // this asks the key the reader reads from graphicProps instead of a size.
    expect(resolved.graphicProps.has("style:wrap")).toBe(false);
    expect(resolved.graphicProps.get("style:wrap")).toBeUndefined();
  });

  test("graphicProps is inherited through style chain", async () => {
    const { buildRegistry, resolve } = await import("../../src/odt/read/registry.js");
    const { parseXml } = await import("../../src/odt/read/xml-parser.js");

    const root = parseXml(
      "<office:document-content>" +
        "<office:styles>" +
        '<style:style style:name="GraphicsBase" style:family="graphic">' +
        '<style:graphic-properties style:wrap="none"/>' +
        "</style:style>" +
        "</office:styles>" +
        "<office:automatic-styles>" +
        '<style:style style:name="fr1" style:family="graphic" style:parent-style-name="GraphicsBase">' +
        "</style:style>" +
        "</office:automatic-styles>" +
        "</office:document-content>",
    );

    const registry = buildRegistry(root);
    const resolved = resolve(registry, "graphic", "fr1");
    expect(resolved.graphicProps.get("style:wrap")).toBe("none");
  });
});

// ============================================================
// Table header rows (#51) — table:table-header-rows and row /
// column grouping wrappers
// ============================================================

describe("readOdt — table header rows (#51)", () => {
  // Read the first inline span's text from a cell, or undefined.
  const cellText = (table: TableNode | undefined, r: number, c: number): string | undefined => {
    const span = table?.rows?.[r]?.cells?.[c]?.spans?.[0];
    return span && "text" in span ? span.text : undefined;
  };

  const findTable = (content: string): TableNode | undefined =>
    readOdt(makeOdt(content)).body.find((n) => n.kind === "table") as TableNode | undefined;

  test("rows inside table:table-header-rows are flagged isHeader; following rows are not", () => {
    // Before #51, the wrapped heading row was dropped entirely (rows.length === 1).
    const content = contentXml(
      "",
      '<table:table table:name="T1">' +
        "<table:table-column/>" +
        "<table:table-header-rows>" +
        "<table:table-row><table:table-cell><text:p>Head</text:p></table:table-cell></table:table-row>" +
        "</table:table-header-rows>" +
        "<table:table-row><table:table-cell><text:p>Body</text:p></table:table-cell></table:table-row>" +
        "</table:table>",
    );
    const table = findTable(content);
    expect(table?.rows).toHaveLength(2);
    expect(table?.rows?.[0]?.isHeader).toBe(true);
    expect(table?.rows?.[1]?.isHeader).toBe(false);
    expect(cellText(table, 0, 0)).toBe("Head");
    expect(cellText(table, 1, 0)).toBe("Body");
  });

  test("multiple rows in a single header-rows wrapper are all flagged", () => {
    const content = contentXml(
      "",
      "<table:table>" +
        "<table:table-header-rows>" +
        "<table:table-row><table:table-cell><text:p>H1</text:p></table:table-cell></table:table-row>" +
        "<table:table-row><table:table-cell><text:p>H2</text:p></table:table-cell></table:table-row>" +
        "</table:table-header-rows>" +
        "<table:table-row><table:table-cell><text:p>B</text:p></table:table-cell></table:table-row>" +
        "</table:table>",
    );
    const table = findTable(content);
    expect(table?.rows?.map((r) => r.isHeader)).toEqual([true, true, false]);
  });

  test("plain tables with no header-rows wrapper have all rows isHeader=false", () => {
    const content = contentXml(
      "",
      "<table:table>" +
        "<table:table-row><table:table-cell><text:p>A</text:p></table:table-cell></table:table-row>" +
        "<table:table-row><table:table-cell><text:p>B</text:p></table:table-cell></table:table-row>" +
        "</table:table>",
    );
    const table = findTable(content);
    expect(table?.rows?.map((r) => r.isHeader)).toEqual([false, false]);
  });

  test("table:table-row-group is a transparent wrapper: rows parsed, not flagged", () => {
    const content = contentXml(
      "",
      "<table:table>" +
        "<table:table-row-group>" +
        "<table:table-row><table:table-cell><text:p>G</text:p></table:table-cell></table:table-row>" +
        "</table:table-row-group>" +
        "</table:table>",
    );
    const table = findTable(content);
    expect(table?.rows).toHaveLength(1);
    expect(table?.rows?.[0]?.isHeader).toBe(false);
    expect(cellText(table, 0, 0)).toBe("G");
  });

  test("header-rows nested inside a row-group are still flagged isHeader", () => {
    const content = contentXml(
      "",
      "<table:table>" +
        "<table:table-row-group>" +
        "<table:table-header-rows>" +
        "<table:table-row><table:table-cell><text:p>NestedHead</text:p></table:table-cell></table:table-row>" +
        "</table:table-header-rows>" +
        "<table:table-row><table:table-cell><text:p>NestedBody</text:p></table:table-cell></table:table-row>" +
        "</table:table-row-group>" +
        "</table:table>",
    );
    const table = findTable(content);
    expect(table?.rows?.map((r) => r.isHeader)).toEqual([true, false]);
    expect(cellText(table, 0, 0)).toBe("NestedHead");
    expect(cellText(table, 1, 0)).toBe("NestedBody");
  });

  test("columns wrapped in table:table-columns still resolve column width onto cells", () => {
    const content = contentXml(
      '<style:style style:name="co1" style:family="table-column">' +
        '<style:table-column-properties style:column-width="5cm"/>' +
        "</style:style>",
      "<table:table>" +
        "<table:table-columns>" +
        '<table:table-column table:style-name="co1"/>' +
        "</table:table-columns>" +
        "<table:table-row><table:table-cell><text:p>X</text:p></table:table-cell></table:table-row>" +
        "</table:table>",
    );
    const table = findTable(content);
    expect(table?.rows?.[0]?.cells?.[0]?.cellStyle?.columnWidth).toBe("5cm");
  });
});

// ============================================================
// draw:frame text content (#94) — a frame with no draw:image
// degrades to its draw:text-box's text
// ============================================================

describe("readOdt — draw:frame text content (#94)", () => {
  // Namespaces contentXml() does not declare, put on the frame element itself
  // (precedent: tests/markdown/odt-to-markdown.test.ts).
  const FRAME_NS =
    ' xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"' +
    ' xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"' +
    ' xmlns:xlink="http://www.w3.org/1999/xlink"';

  const firstParagraph = (body: string): ParagraphNode | undefined =>
    readOdt(makeOdt(contentXml("", body))).body.find((n) => n.kind === "paragraph") as
      ParagraphNode | undefined;

  test("text in draw:text-box reaches the paragraph's spans (#94)", () => {
    // #94: the frame was discarded whole when it held no draw:image, so the
    // reporter's text box rendered as an empty paragraph.
    const para = firstParagraph(
      `<text:p><draw:frame${FRAME_NS} draw:name="Box1" svg:width="5cm" svg:height="2cm">` +
        "<draw:text-box><text:p>Text inside a text box</text:p></draw:text-box>" +
        "</draw:frame></text:p>",
    );
    expect(para?.spans?.map((s) => ("text" in s ? s.text : undefined))).toEqual([
      "Text inside a text box",
    ]);
  });

  test("draw:image is still read as an ImageNode (#94 regression guard)", () => {
    const para = firstParagraph(
      `<text:p><draw:frame${FRAME_NS} draw:name="photo.png" svg:width="5cm" svg:height="3cm">` +
        '<draw:image xlink:href="Pictures/photo.png"/>' +
        "</draw:frame></text:p>",
    );
    expect(para?.spans).toHaveLength(1);
    const span = para?.spans?.[0];
    expect(span && "kind" in span ? span.kind : undefined).toBe("image");
    expect(span && "kind" in span && span.kind === "image" ? span.name : undefined).toBe(
      "photo.png",
    );
  });

  test("image before text box yields the image — the first supported child", () => {
    // T2 (ODF 1.4 Part 3 §10.4.1): "consumers should render the first child
    // element that they support." The image is first here, so the image is what
    // renders — and the text box, being an alternative rendition of the same
    // content and not additional content, must not also be emitted.
    //
    // This test passed before the selection rule changed, for a different
    // reason: the reader preferred draw:image wherever it sat. The expectation
    // is unchanged; what it proves is not.
    const para = firstParagraph(
      `<text:p><draw:frame${FRAME_NS} draw:name="Box5">` +
        '<draw:image xlink:href="Pictures/photo.png"/>' +
        "<draw:text-box><text:p>Should not appear</text:p></draw:text-box>" +
        "</draw:frame></text:p>",
    );
    expect(para?.spans).toHaveLength(1);
    const span = para?.spans?.[0];
    expect(span && "kind" in span ? span.kind : undefined).toBe("image");
  });

  test("text box before image yields the text — the first supported child", () => {
    // T2 (ODF 1.4 Part 3 §10.4.1): "The order of content elements reflects the
    // document author's preference for rendering, with the first child element
    // being preferred. That means that consumers should render the first child
    // element that they support."
    //
    // This is the case the old fixed draw:image preference got wrong, and the
    // only behavioural change in this commit. T1 hand-built, deliberately:
    // LibreOffice writes no frame with a draw:text-box beside a draw:image
    // (state93 §A1), so there is no fixture to be had and none is implied.
    const para = firstParagraph(
      `<text:p><draw:frame${FRAME_NS} draw:name="Box6">` +
        "<draw:text-box><text:p>The author's preference</text:p></draw:text-box>" +
        '<draw:image xlink:href="Pictures/photo.png"/>' +
        "</draw:frame></text:p>",
    );
    expect(para?.spans?.map((s) => ("text" in s ? s.text : undefined))).toEqual([
      "The author's preference",
    ]);
    expect(para?.spans?.some((s) => "kind" in s && s.kind === "image")).toBe(false);
  });

  test("an unsupported representation is skipped to the next supported child", () => {
    // T2 (§10.4.1): the first child element that they *support* — so a
    // rendition we cannot render is passed over, not treated as the answer.
    // T1 (OpenDocument-v1.4-schema.rng:5096-5107; spec/odf-elements.json
    // draw:frame): draw:object is one of the eight permitted representations;
    // this reader has no branch for it.
    //
    // This is the shape LibreOffice writes for an embedded chart, formula or
    // spreadsheet: the object first, its replacement image second. Evidence is
    // the producer's export source (xmloff/.../xmltexte.cxx, state93 §A1) —
    // read, not fixtured, so this test is T1/T2 and NOT T3. The T3 fixture is
    // owed; see the handoff note.
    const para = firstParagraph(
      `<text:p><draw:frame${FRAME_NS} draw:name="Object1">` +
        '<draw:object xlink:href="./Object 1"/>' +
        '<draw:image xlink:href="Pictures/replacement.png"/>' +
        "</draw:frame></text:p>",
    );
    expect(para?.spans).toHaveLength(1);
    const span = para?.spans?.[0];
    expect(span && "kind" in span ? span.kind : undefined).toBe("image");
  });

  test("a frame whose only representation is unsupported yields nothing (LEAD-046)", () => {
    // T1 (OpenDocument-v1.4-schema.rng:5096-5107; spec/odf-elements.json
    // draw:frame): six of the eight representations have no branch in this
    // reader — draw:object,
    // draw:object-ole, draw:applet, draw:floating-frame, draw:plugin and
    // table:table. A frame holding only those yields nothing, silently, as it
    // did before this change. Pinned so the gap stays visible: LEAD-046 is
    // open, and this commit does not close it.
    const para = firstParagraph(
      `<text:p><draw:frame${FRAME_NS} draw:name="Object2">` +
        '<draw:object-ole xlink:href="./Object 2"/>' +
        "</draw:frame></text:p>",
    );
    expect(para?.spans).toEqual([]);
  });

  test("a frame with no children at all yields nothing", () => {
    // T2 (§10.4.1): "A frame may contain multiple content elements, but shall
    // contain at least one content element." An empty frame is therefore
    // non-conformant input. The reader accepts it and yields nothing rather
    // than throwing; that the `shall` is not enforced or disclosed anywhere is
    // recorded, not fixed here.
    const para = firstParagraph(
      `<text:p><draw:frame${FRAME_NS} draw:name="Box7"></draw:frame></text:p>`,
    );
    expect(para?.spans).toEqual([]);
  });

  test("svg:title and svg:desc never become body text", () => {
    // T1 (OpenDocument-v1.4-schema.rng:5096-5107 plus :5118, which refs
    // common-draw-shape-accessibility at :1756-1764; spec/odf-elements.json
    // draw:frame): svg:title and svg:desc are permitted children of draw:frame
    // through that define, outside the eight representations, and
    // parseSpans pushes any text child as a span. Recursing the frame rather
    // than its text box would surface accessibility metadata as document
    // content — a silent insertion in place of a silent drop.
    //
    // T2 (§10.4.2's child-element list): they are not among the eight content
    // representations, so they are not candidates for "the first child element
    // that they support" either. §10.4.1 says as much from the other side —
    // multiple representations may *share* an svg:title and svg:desc, which
    // only makes sense if those are metadata about the frame's content rather
    // than renditions of it.
    const para = firstParagraph(
      `<text:p><draw:frame${FRAME_NS} draw:name="Box2">` +
        "<svg:title>Frame title</svg:title><svg:desc>Frame description</svg:desc>" +
        "</draw:frame></text:p>",
    );
    expect(para?.spans).toEqual([]);
  });

  test("a frame with a text box and an svg:title yields the text only", () => {
    // Same T1 citation as above: the title is metadata, the text box is content.
    const para = firstParagraph(
      `<text:p><draw:frame${FRAME_NS} draw:name="Box3">` +
        "<draw:text-box><text:p>Visible text</text:p></draw:text-box>" +
        "<svg:title>Frame title</svg:title>" +
        "</draw:frame></text:p>",
    );
    expect(para?.spans?.map((s) => ("text" in s ? s.text : undefined))).toEqual(["Visible text"]);
  });

  test("KNOWN LIMITATION: text-box paragraphs concatenate with no separator", () => {
    // T4 (ruled 2026-09-19, reviewing #94's Move 1): a draw:text-box holds
    // BLOCK content, but parseSpans can only return InlineNode[], so each
    // text:p contributes its text and nothing marks the boundary between
    // them — "First para" + "Second para" renders as "First paraSecond para".
    // Shipped deliberately, because present-and-run-together beats absent.
    // This test exists so the concatenation is never mistaken for intended
    // output: pinning it is what makes a later fix a visible change rather
    // than a silent one.
    const para = firstParagraph(
      `<text:p><draw:frame${FRAME_NS} draw:name="Box4"><draw:text-box>` +
        "<text:p>First para</text:p><text:p>Second para</text:p>" +
        "</draw:text-box></draw:frame></text:p>",
    );
    // Two spans, and NOTHING between them: no line break, no space, no
    // paragraph marker. That absence is the limitation.
    expect(para?.spans).toHaveLength(2);
    expect(para?.spans?.map((s) => ("text" in s ? s.text : undefined))).toEqual([
      "First para",
      "Second para",
    ]);
    expect(para?.spans?.some((s) => "lineBreak" in s && s.lineBreak)).toBe(false);
    expect(para?.spans?.map((s) => ("text" in s ? s.text : "")).join("")).toBe(
      "First paraSecond para",
    );
  });

  // ── T3: the same two cases as real producer output ──────────────────────
  //
  // The inline tests above assert what we believe LibreOffice writes; these
  // two assert what it actually wrote. Both fixtures carry an intact
  // meta:generator and are documented in fixtures/README.md.

  const fixtureParagraphs = (file: string): ParagraphNode[] => {
    const bytes = readFileSync(new URL(`./fixtures/${file}`, import.meta.url));
    return readOdt(new Uint8Array(bytes)).body.filter(
      (n) => n.kind === "paragraph",
    ) as ParagraphNode[];
  };

  test("real LibreOffice text box saved natively as .odt (#94 defect case)", () => {
    // T3: LibreOffice/26.2.5.2$Windows_X86_64 writes
    // text:p > draw:frame[text:anchor-type="paragraph"] > draw:text-box > text:p
    // for Insert -> Text Box followed by a native .odt save. This is the
    // producer behind #94; before the fix this paragraph read as empty.
    const paras = fixtureParagraphs("text-box-frame-libreoffice.odt");
    const text = paras
      .flatMap((p) => p.spans)
      .map((s) => ("text" in s ? s.text : ""))
      .join("");
    expect(text).toBe("This is a text box saved as odt.");
  });

  test("the same text box after a .docx round trip still reads (#94 control)", () => {
    // T3: the same box saved as .docx and converted back by LibreOffice
    // headless returns as draw:custom-shape, NOT draw:frame — it has no case
    // in parseSpans and its text arrives through the default: recursion.
    // This path already worked; the fixture guards it against a regression
    // from the frame work, and records that the two producers differ.
    const paras = fixtureParagraphs("text-box-custom-shape-docx-roundtrip.odt");
    const text = paras
      .flatMap((p) => p.spans)
      .map((s) => ("text" in s ? s.text : ""))
      .join("");
    expect(text).toBe("This is a text box.");
  });

  test("an embedded object's replacement image is selected past the object (§10.4.1)", () => {
    // T3: LibreOffice/26.8.0.3$Windows_X86_64 writes, for
    // Insert -> OLE Object -> Create new -> LibreOffice Spreadsheet:
    //
    //   text:p > draw:frame[draw:name="Object1"]
    //              > draw:object[xlink:href="./Object 1"]
    //              > draw:image[xlink:href="./ObjectReplacements/Object 1"]
    //
    // Two content children, the preferred rendition first — the producer's own
    // export filter comments the decision as "put preferred image first above,
    // followed by fallback here" (fdo#62461). This is the T3 evidence for
    // §10.4.1's ordering rule, and for skipping a rendition we do not support:
    // draw:object is one of the eight permitted representations and has no
    // branch in parseSpans, so the reader passes over child 1 and renders
    // child 2. Note the producer version — every other fixture here is 26.2.x.
    //
    // This asserts the SELECTION, not that the image is usable — and the
    // fixture turned out to prove the selection is the only part that works.
    //
    // TWO PRE-EXISTING DEFECTS, found by this fixture, recorded not fixed:
    //
    //  1. `data` is EMPTY. readOdt collects image bytes only from ZIP entries
    //     under "Pictures/" (parser.ts:1777-1781). This replacement lives at
    //     "ObjectReplacements/Object 1", so its 409 bytes are never collected.
    //  2. `mediaType` is ABSENT. The manifest is authoritative and does carry
    //     the type — full-path "ObjectReplacements/Object 1", media-type
    //     'application/x-openoffice-gdimetafile;windows_formatname="GDIMetaFile"'
    //     — but the lookup (parser.ts:961-963) uses the raw xlink:href, which
    //     LibreOffice writes as "./ObjectReplacements/Object 1". The leading
    //     "./" is never stripped, so the key misses. Ordinary images are
    //     unaffected because LibreOffice writes those hrefs as "Pictures/…"
    //     with no prefix, which is why this has never surfaced.
    //
    // So a caller gets an image node with no bytes and no type. Both are
    // out of scope here — each is an unmade decision about where href
    // normalisation and package-entry collection belong — and both are
    // pinned below so the gap is visible and a later fix is a visible change.
    const paras = fixtureParagraphs("frame-embedded-object-then-image-libreoffice.odt");
    const images = paras
      .flatMap((p) => p.spans)
      .filter((s): s is ImageNode => "kind" in s && s.kind === "image");

    // THE SELECTION, which is what this commit changed and what works: exactly
    // one rendition reaches the model, and it is an image. draw:object has no
    // branch in parseSpans, so an ImageNode existing at all proves child 2 was
    // selected by skipping child 1.
    expect(images).toHaveLength(1);
    // Frame-level attributes come through, so the frame really was read.
    expect(images[0]?.width).toBe("9.033cm");
    expect(images[0]?.height).toBe("2.26cm");
    expect(images[0]?.anchorType).toBe("char");

    // THE TWO DEFECTS, pinned. These assertions are expected to CHANGE when
    // either is fixed — that is their purpose.
    expect(images[0]?.data).toBe("");
    expect(images[0]?.mediaType).toBeUndefined();

    // The object itself contributes nothing — no text, no node. LEAD-046.
    const text = paras
      .flatMap((p) => p.spans)
      .map((s) => ("text" in s ? s.text : ""))
      .join("");
    expect(text).toBe("Typing a line of text before the OLE object, which is a spreadsheet.");
  });
});
