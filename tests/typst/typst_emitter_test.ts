/**
 * The Typst emitter, src/odt/to-typst/emitter.ts: the mapping from the ODT
 * reader's model to the Typst write engine's tree.
 *
 * T3: Typst's implementation at v0.15.1, as the rows of spec/typst-syntax.json
 * record it (canon FA-1). Every expected text is derived by hand from the row
 * or the ruling its test name or comment cites, or from a line of
 * typst-emitter-construction.md part 8 that DS2-24 fixes.
 *
 * T4: DS2-1 — the mapping builds the engine's tree and writes no Typst text;
 * DS2-30 — the 71 tests of the emitter as it was are kept, each re-cited, and
 * six of them change by ruling (typst-emitter-construction.md 9.2); MR-1 — the emitter and
 * the reader's types are imported through their barrels, except that
 * mapDocument is imported from the definer, a recorded exception until the
 * warnings channel exists (T4: DS2-P24; LEAD-070).
 */
import { createRequire } from "node:module";
import fc from "fast-check";
import { strToU8, zipSync } from "fflate";
import type { NodeCompiler as Compiler } from "@myriaddreamin/typst-ts-node-compiler";
import { modelToTypst, odtToTypst } from "../../src/odt/to-typst/index.js";
// The mapping's tree and the engine's losses are internal: the pathway's barrel
// publishes modelToTypst and odtToTypst only (T4: DS2-3, losses wait for LEAD-070).
import { mapDocument } from "../../src/odt/to-typst/emitter.js";
import { serialize } from "../../src/odt/to-typst/typst/index.js";
import type {
  OdtDocumentModel,
  BodyNode,
  InlineNode,
  SectionNode,
  TableCellNode,
  TableRowNode,
  TrackedChangeNode,
  PageLayout,
} from "../../src/odt/read/index.js";

// ─── Seed ──────────────────────────────────────────────────────────────
//
// T4: DS1-22 — the gate runs a pinned seed, so a failure reproduces on every
// run; an environment variable overrides it for soak runs.
// ODF_KIT_PROPERTY_SEED unset: the pinned seed below. Set to an integer: that
// seed. Set to "random": a fresh seed each run, printed so a failing soak run
// can be replayed. The pinned value is the date of this file; any fixed
// integer serves.
const PINNED_SEED = 20261128;
const seedSetting = process.env.ODF_KIT_PROPERTY_SEED;
const seed =
  seedSetting === undefined || seedSetting === ""
    ? PINNED_SEED
    : seedSetting === "random"
      ? Math.floor(Math.random() * 2 ** 31) // any non-negative 31-bit integer
      : Number.parseInt(seedSetting, 10);
if (!Number.isSafeInteger(seed)) {
  throw new Error(
    `ODF_KIT_PROPERTY_SEED must be an integer or "random", got ${JSON.stringify(seedSetting)}`,
  );
}
if (seedSetting !== undefined && seedSetting !== "")
  console.log(`typst emitter property seed: ${seed}`);
fc.configureGlobal({ seed });

// ============================================================
// Helpers
// ============================================================

/** Minimal OdtDocumentModel with just a body array. */
function doc(body: BodyNode[], pageLayout?: PageLayout): OdtDocumentModel {
  return {
    metadata: {},
    body,
    pageLayout,
    toHtml: () => "",
  };
}

/** Paragraph body node. */
function para(text: string): BodyNode {
  return { kind: "paragraph", spans: [{ text }] };
}

/** Heading body node. */
function heading(text: string, level: 1 | 2 | 3 | 4 | 5 | 6): BodyNode {
  return { kind: "heading", level, spans: [{ text }] };
}

/** A paragraph of the given inline nodes. */
function p(...spans: InlineNode[]): BodyNode {
  return { kind: "paragraph", spans };
}

/** The text and the losses the engine gives for a model (T4: DS2-3, DS2-R18 (3)). */
function emitted(model: OdtDocumentModel): ReturnType<typeof serialize> {
  return serialize(mapDocument(model));
}

/** The output for one paragraph of the given inline nodes. */
function inline(...spans: InlineNode[]): string {
  return modelToTypst(doc([p(...spans)]));
}

/** A table cell holding one text, as the reader gives it in `spans`. */
function cell(text: string, extra: Partial<TableCellNode> = {}): TableCellNode {
  return { spans: [{ text }], ...extra };
}

function row(...cells: TableCellNode[]): TableRowNode {
  return { cells, isHeader: false };
}

function table(...rows: TableRowNode[]): BodyNode {
  return { kind: "table", rows };
}

function list(ordered: boolean, ...texts: string[]): BodyNode {
  return { kind: "list", ordered, items: texts.map((text) => ({ spans: [{ text }] })) };
}

function change(changeType: TrackedChangeNode["changeType"], body: BodyNode[]): TrackedChangeNode {
  return { kind: "tracked-change", changeType, changeId: "c", body };
}

/** A bookmark whose name the label writer leaves out (label.empty-name): it writes nothing. */
const BOOKMARK_EMPTY: InlineNode = { kind: "bookmark", name: "", position: "point" };

// ============================================================
// Escaping
// ============================================================

describe("modelToTypst — Typst escaping", () => {
  // T3: markup.backslash
  test("backslash in text is escaped", () => {
    const typ = modelToTypst(doc([para("a\\b")]));
    expect(typ).toContain("a\\\\b");
  });

  // T3: markup.star (T4: DS2-R1 — escaped everywhere)
  test("asterisk in text is escaped", () => {
    const typ = modelToTypst(doc([para("a*b")]));
    expect(typ).toContain("a\\*b");
  });

  // T3: markup.hash
  test("hash in text is escaped", () => {
    const typ = modelToTypst(doc([para("a#b")]));
    expect(typ).toContain("a\\#b");
  });

  // T3: markup.underscore (T4: DS2-R1)
  test("underscore in text is escaped", () => {
    const typ = modelToTypst(doc([para("a_b")]));
    expect(typ).toContain("a\\_b");
  });

  // T3: markup.dollar
  test("dollar sign in text is escaped", () => {
    const typ = modelToTypst(doc([para("$100")]));
    expect(typ).toContain("\\$100");
  });

  // T3: markup.at (T4: DS2-R1)
  test("at sign in text is escaped", () => {
    const typ = modelToTypst(doc([para("@mention")]));
    expect(typ).toContain("\\@mention");
  });

  // T3: markup.brackets
  test("square brackets in text are escaped", () => {
    const typ = modelToTypst(doc([para("[note]")]));
    expect(typ).toContain("\\[note\\]");
  });

  // T3: markup.equals (T4: DS2-R11 — escaped at line start)
  test("leading = on a line is escaped to prevent heading", () => {
    const typ = modelToTypst(doc([para("= not a heading")]));
    expect(typ).toContain("\\= not a heading");
  });

  // T3: markup.other
  test("plain text with no special characters is passed through unchanged", () => {
    const typ = modelToTypst(doc([para("Hello, world!")]));
    expect(typ).toContain("Hello, world!");
  });
});

// ============================================================
// Headings
// ============================================================

describe("modelToTypst — headings", () => {
  // T3: heading.marker (T4: DS2-22, DS2-41 — the marker for depths 1 to 6)
  test("level 1 heading emits = prefix", () => {
    const typ = modelToTypst(doc([heading("Title", 1)]));
    expect(typ).toContain("= Title");
  });

  // T3: heading.marker
  test("level 2 heading emits == prefix", () => {
    const typ = modelToTypst(doc([heading("Section", 2)]));
    expect(typ).toContain("== Section");
  });

  // T3: heading.marker
  test("level 3 heading emits === prefix", () => {
    const typ = modelToTypst(doc([heading("Sub", 3)]));
    expect(typ).toContain("=== Sub");
  });

  // T3: heading.marker (T4: DS2-41 — six is the deepest marker)
  test("level 6 heading emits ====== prefix", () => {
    const typ = modelToTypst(doc([heading("Deep", 6)]));
    expect(typ).toContain("====== Deep");
  });

  // T3: markup.other
  test("heading content is preserved", () => {
    const typ = modelToTypst(doc([heading("My Document", 1)]));
    expect(typ).toContain("My Document");
  });
});

// ============================================================
// Paragraphs
// ============================================================

describe("modelToTypst — paragraphs", () => {
  // T3: markup.other
  test("plain paragraph emits text content", () => {
    const typ = modelToTypst(doc([para("Hello world")]));
    expect(typ).toContain("Hello world");
  });

  // T4: typst-emitter-construction.md part 6 — blocks are joined by a blank line (lexer.rs:143-144); DS2-R19 (4)
  test("two paragraphs are separated by a blank line", () => {
    const typ = modelToTypst(doc([para("First"), para("Second")]));
    expect(typ).toContain("First\n\nSecond");
  });

  // T3: identifier.alignment
  test("paragraph with textAlign center wraps in #align(center)", () => {
    const body: BodyNode[] = [
      { kind: "paragraph", spans: [{ text: "centered" }], paragraphStyle: { textAlign: "center" } },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("#align(center)[centered]");
  });

  // T3: identifier.alignment
  test("paragraph with textAlign right wraps in #align(right)", () => {
    const body: BodyNode[] = [
      { kind: "paragraph", spans: [{ text: "right" }], paragraphStyle: { textAlign: "right" } },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("#align(right)[right]");
  });

  // T4: typst-emitter-construction.md line 8.3 (DS2-24) — justify is not an alignment word;
  // the paragraph is written #par(justify: true)[…]. This expected value
  // changed from #align(justify)[justified].
  test("paragraph with textAlign justify wraps in #par(justify: true) (line 8.3)", () => {
    const body: BodyNode[] = [
      {
        kind: "paragraph",
        spans: [{ text: "justified" }],
        paragraphStyle: { textAlign: "justify" },
      },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("#par(justify: true)[justified]");
  });

  // T3: identifier.alignment
  test("paragraph with textAlign start wraps in #align(start)", () => {
    const body: BodyNode[] = [
      { kind: "paragraph", spans: [{ text: "x" }], paragraphStyle: { textAlign: "start" } },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("#align(start)[x]");
  });

  // T4: typst-emitter-construction.md part 4 — no textAlign, no wrapper
  test("paragraph with no paragraphStyle emits plain text", () => {
    const typ = modelToTypst(doc([para("plain")]));
    expect(typ).not.toContain("#align");
  });
});

// ============================================================
// Inline formatting — TextSpan
// ============================================================

describe("modelToTypst — inline formatting", () => {
  // T4: DS2-7 — strong is always the function form. This expected value
  // changed from *bold*.
  test("bold span emits #strong[text] (DS2-7)", () => {
    const body: BodyNode[] = [{ kind: "paragraph", spans: [{ text: "bold", bold: true }] }];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("#strong[bold]");
  });

  // T4: DS2-7 — emphasis is always the function form. This expected value
  // changed from _italic_.
  test("italic span emits #emph[text] (DS2-7)", () => {
    const body: BodyNode[] = [{ kind: "paragraph", spans: [{ text: "italic", italic: true }] }];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("#emph[italic]");
  });

  // T4: DS2-R5 — the wrapping order of the emitter as it was
  test("underline span emits #underline[text]", () => {
    const body: BodyNode[] = [
      { kind: "paragraph", spans: [{ text: "underlined", underline: true }] },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("#underline[underlined]");
  });

  // T4: DS2-R5
  test("strikethrough span emits #strike[text]", () => {
    const body: BodyNode[] = [
      { kind: "paragraph", spans: [{ text: "struck", strikethrough: true }] },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("#strike[struck]");
  });

  // T4: DS2-R5
  test("superscript span emits #super[text]", () => {
    const body: BodyNode[] = [{ kind: "paragraph", spans: [{ text: "2", superscript: true }] }];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("#super[2]");
  });

  // T4: DS2-R5
  test("subscript span emits #sub[text]", () => {
    const body: BodyNode[] = [{ kind: "paragraph", spans: [{ text: "2", subscript: true }] }];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("#sub[2]");
  });

  // T3: string.end-and-escape, string.link-target
  test("hyperlink emits #link(href)[text]", () => {
    const body: BodyNode[] = [
      { kind: "paragraph", spans: [{ text: "click", href: "https://example.com" }] },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain('#link("https://example.com")[click]');
  });

  // T4: typst-emitter-construction.md line 8.5 (DS2-24) — a line break is written \ and a
  // space (lexer.rs:542-543), never a newline. This expected value changed
  // from a backslash and a newline.
  test("hard line break emits backslash space (line 8.5)", () => {
    const body: BodyNode[] = [
      {
        kind: "paragraph",
        spans: [{ text: "before" }, { text: "", lineBreak: true }, { text: "after" }],
      },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("before\\ after");
    expect(typ).not.toContain("\n");
  });

  // T4: typst-emitter-construction.md part 4 — hidden → nothing
  test("hidden span produces no output", () => {
    const body: BodyNode[] = [
      { kind: "paragraph", spans: [{ text: "visible" }, { text: "hidden", hidden: true }] },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("visible");
    expect(typ).not.toContain("hidden");
  });
});

// ============================================================
// SpanStyle — Tier 2 character styling
// ============================================================

describe("modelToTypst — SpanStyle (Tier 2)", () => {
  // T3: string.rgb-hex
  test("fontColor emits #text(fill: rgb(...))[text]", () => {
    const body: BodyNode[] = [
      { kind: "paragraph", spans: [{ text: "red", style: { fontColor: "#ff0000" } }] },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain('#text(fill: rgb("#ff0000"))[red]');
  });

  // T3: font-size.number
  test("fontSize emits #text(size: Npt)[text]", () => {
    const body: BodyNode[] = [
      { kind: "paragraph", spans: [{ text: "big", style: { fontSize: 18 } }] },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("#text(size: 18pt)[big]");
  });

  // T3: string.end-and-escape (T4: typst-emitter-construction.md line 8.11, carried — one font name)
  test("fontFamily emits #text(font: ...)[text]", () => {
    const body: BodyNode[] = [
      { kind: "paragraph", spans: [{ text: "serif", style: { fontFamily: "Times New Roman" } }] },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain('#text(font: "Times New Roman")[serif]');
  });

  // T3: string.rgb-hex
  test("highlightColor emits #highlight(fill: rgb(...))[text]", () => {
    const body: BodyNode[] = [
      { kind: "paragraph", spans: [{ text: "hi", style: { highlightColor: "#ffff00" } }] },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain('#highlight(fill: rgb("#ffff00"))[hi]');
  });

  // T3: string.rgb-hex, font-size.number (T4: DS2-R19 (4) — arguments joined by a comma and a space)
  test("multiple SpanStyle properties combine on one span", () => {
    const body: BodyNode[] = [
      {
        kind: "paragraph",
        spans: [{ text: "styled", style: { fontColor: "#ff0000", fontSize: 14 } }],
      },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain('fill: rgb("#ff0000")');
    expect(typ).toContain("size: 14pt");
  });

  // T4: typst-emitter-construction.md part 4 — text(…) only when a style field is present
  test("span with no style produces no #text wrapper", () => {
    const body: BodyNode[] = [{ kind: "paragraph", spans: [{ text: "plain" }] }];
    const typ = modelToTypst(doc(body));
    expect(typ).not.toContain("#text(");
  });
});

// ============================================================
// Lists
// ============================================================

describe("modelToTypst — lists", () => {
  // T3: markup.list-item-end
  test("unordered list emits - markers", () => {
    const body: BodyNode[] = [
      {
        kind: "list",
        ordered: false,
        items: [{ spans: [{ text: "Apple" }] }, { spans: [{ text: "Banana" }] }],
      },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("- Apple");
    expect(typ).toContain("- Banana");
  });

  // T3: markup.list-item-end
  test("ordered list emits + markers", () => {
    const body: BodyNode[] = [
      {
        kind: "list",
        ordered: true,
        items: [{ spans: [{ text: "First" }] }, { spans: [{ text: "Second" }] }],
      },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("+ First");
    expect(typ).toContain("+ Second");
  });

  // T3: markup.list-item-end — two spaces per level
  test("nested list indents sub-items with two spaces", () => {
    const body: BodyNode[] = [
      {
        kind: "list",
        ordered: false,
        items: [
          {
            spans: [{ text: "Parent" }],
            children: {
              kind: "list",
              ordered: false,
              items: [{ spans: [{ text: "Child" }] }],
            },
          },
        ],
      },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("- Parent");
    expect(typ).toContain("  - Child");
  });
});

// ============================================================
// Tables
// ============================================================

describe("modelToTypst — tables", () => {
  // T4: DS2-R19 (4) — the table call on several lines
  test("table emits #table() call", () => {
    const body: BodyNode[] = [
      {
        kind: "table",
        rows: [{ cells: [{ spans: [{ text: "A" }] }, { spans: [{ text: "B" }] }] }],
      },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("#table(");
  });

  // T4: typst-emitter-construction.md line 8.9 — the widest row's count; T3: integer.decimal
  test("table emits columns: N when no widths set", () => {
    const body: BodyNode[] = [
      {
        kind: "table",
        rows: [{ cells: [{ spans: [{ text: "A" }] }, { spans: [{ text: "B" }] }] }],
      },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("columns: 2");
  });

  // T3: length.table-column (T4: DS2-R22 (3))
  test("table emits columns tuple when column widths are set", () => {
    const body: BodyNode[] = [
      {
        kind: "table",
        rows: [
          {
            cells: [
              { spans: [{ text: "A" }], cellStyle: { columnWidth: "5cm" } },
              { spans: [{ text: "B" }], cellStyle: { columnWidth: "10cm" } },
            ],
          },
        ],
      },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("columns: (5cm, 10cm)");
  });

  // T4: typst-emitter-construction.md line 8.10 — spans as one paragraph when there is no body
  test("table cell content is emitted inside brackets", () => {
    const body: BodyNode[] = [
      {
        kind: "table",
        rows: [{ cells: [{ spans: [{ text: "Hello" }] }] }],
      },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("[Hello]");
  });

  // T4: DS2-30, DS2-R19 (3) — a table with no rows is a block that writes nothing
  test("empty table emits empty string", () => {
    const body: BodyNode[] = [{ kind: "table", rows: [] }];
    const typ = modelToTypst(doc(body));
    expect(typ.trim()).toBe("");
  });
});

// ============================================================
// Images
// ============================================================

describe("modelToTypst — images", () => {
  // T4: DS2-8 — the placeholder; T3: block-comment.delimiters
  test("image emits a comment placeholder", () => {
    const body: BodyNode[] = [
      {
        kind: "paragraph",
        spans: [
          {
            kind: "image",
            data: "base64data",
            width: "10cm",
            height: "5cm",
            name: "logo",
          },
        ],
      },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("/* [image: logo 10cm");
    expect(typ).toContain("5cm] */");
  });

  // T4: DS2-8
  test("image placeholder uses title when name is absent", () => {
    const body: BodyNode[] = [
      {
        kind: "paragraph",
        spans: [{ kind: "image", data: "x", title: "My Photo" }],
      },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("/* [image: My Photo] */");
  });

  // T4: DS2-8
  test("image placeholder uses fallback label when name and title absent", () => {
    const body: BodyNode[] = [{ kind: "paragraph", spans: [{ kind: "image", data: "x" }] }];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("/* [image: image] */");
  });
});

// ============================================================
// Footnotes and bookmarks
// ============================================================

describe("modelToTypst — footnotes and bookmarks", () => {
  // T4: typst-emitter-construction.md part 4 — a note is #footnote[…] around its blocks
  test("footnote emits #footnote[body]", () => {
    const body: BodyNode[] = [
      {
        kind: "paragraph",
        spans: [
          { text: "text" },
          {
            kind: "note",
            noteClass: "footnote",
            id: "fn1",
            citation: "1",
            body: [para("note body")],
          },
        ],
      },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("#footnote[");
    expect(typ).toContain("note body");
  });

  // T4: typst-emitter-construction.md part 4 and part 13 — an endnote is written as a footnote
  test("endnote also emits #footnote[body]", () => {
    const body: BodyNode[] = [
      {
        kind: "paragraph",
        spans: [
          {
            kind: "note",
            noteClass: "endnote",
            id: "en1",
            citation: "*",
            body: [para("end note")],
          },
        ],
      },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("#footnote[");
  });

  // T3: label.literal (T4: DS2-21)
  test("bookmark point emits label <name>", () => {
    const body: BodyNode[] = [
      {
        kind: "paragraph",
        spans: [{ kind: "bookmark", name: "section-1", position: "point" }],
      },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("<section-1>");
  });

  // T3: label.literal (T4: DS2-21)
  test("bookmark start emits label <name>", () => {
    const body: BodyNode[] = [
      {
        kind: "paragraph",
        spans: [{ kind: "bookmark", name: "ref-a", position: "start" }],
      },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("<ref-a>");
  });

  // T4: DS2-21, typst-emitter-construction.md part 4 — an end gives nothing
  test("bookmark end emits nothing", () => {
    const body: BodyNode[] = [
      {
        kind: "paragraph",
        spans: [{ kind: "bookmark", name: "ref-a", position: "end" }],
      },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).not.toContain("<ref-a>");
  });
});

// ============================================================
// Text fields
// ============================================================

describe("modelToTypst — text fields", () => {
  // T4: typst-emitter-construction.md line 8.1 (DS2-24) — the page counter needs a context.
  // This expected value changed from #counter(page).display().
  test("pageNumber field emits #context counter(page).display() (line 8.1)", () => {
    const body: BodyNode[] = [
      {
        kind: "paragraph",
        spans: [{ kind: "field", fieldType: "pageNumber", value: "1" }],
      },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("#context counter(page).display()");
  });

  // T4: typst-emitter-construction.md line 8.2 (DS2-24). This expected value changed from
  // #counter(page).final().first().
  test("pageCount field emits #context counter(page).final().first() (line 8.2)", () => {
    const body: BodyNode[] = [
      {
        kind: "paragraph",
        spans: [{ kind: "field", fieldType: "pageCount", value: "10" }],
      },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("#context counter(page).final().first()");
  });

  // T3: markup.other
  test("other field types emit their stored value", () => {
    const body: BodyNode[] = [
      {
        kind: "paragraph",
        spans: [{ kind: "field", fieldType: "title", value: "My Document" }],
      },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("My Document");
  });

  // T3: markup.dash (T4: DS2-38 — the character before each - is a digit)
  test("date field emits stored date value", () => {
    const body: BodyNode[] = [
      {
        kind: "paragraph",
        spans: [{ kind: "field", fieldType: "date", value: "2026-03-15" }],
      },
    ];
    const typ = modelToTypst(doc(body));
    expect(typ).toContain("2026-03-15");
  });
});

// ============================================================
// Sections
// ============================================================

describe("modelToTypst — sections", () => {
  // T4: DS2-8; T3: newline.chars
  test("named section emits comment header", () => {
    const section: SectionNode = {
      kind: "section",
      name: "Introduction",
      body: [para("intro text")],
    };
    const typ = modelToTypst(doc([section]));
    expect(typ).toContain("// Section: Introduction");
  });

  // T4: DS2-8
  test("unnamed section emits generic comment header", () => {
    const section: SectionNode = { kind: "section", body: [para("x")] };
    const typ = modelToTypst(doc([section]));
    expect(typ).toContain("// Section");
  });

  // T4: DS2-49 — the comment, then the section's blocks
  test("section body content is emitted after the comment", () => {
    const section: SectionNode = {
      kind: "section",
      name: "Ch1",
      body: [para("section content")],
    };
    const typ = modelToTypst(doc([section]));
    expect(typ).toContain("section content");
    // Comment appears before body
    expect(typ.indexOf("// Section")).toBeLessThan(typ.indexOf("section content"));
  });
});

// ============================================================
// TrackedChangeNode
// ============================================================

describe("modelToTypst — TrackedChangeNode", () => {
  const changesOpt = { trackedChanges: "changes" as const };

  // T4: typst-emitter-construction.md part 4 — insertion → #underline[…] in "changes" mode
  test("insertion in changes mode emits #underline[body]", () => {
    const tc: TrackedChangeNode = {
      kind: "tracked-change",
      changeType: "insertion",
      changeId: "tc1",
      body: [para("inserted")],
    };
    const typ = modelToTypst(doc([tc]), changesOpt);
    expect(typ).toContain("#underline[");
    expect(typ).toContain("inserted");
  });

  // T4: typst-emitter-construction.md part 4 — deletion → #strike[…]
  test("deletion in changes mode emits #strike[body]", () => {
    const tc: TrackedChangeNode = {
      kind: "tracked-change",
      changeType: "deletion",
      changeId: "tc2",
      body: [para("deleted")],
    };
    const typ = modelToTypst(doc([tc]), changesOpt);
    expect(typ).toContain("#strike[");
    expect(typ).toContain("deleted");
  });

  // T4: typst-emitter-construction.md part 4 — format-change → its blocks, no wrapper
  test("format-change in changes mode emits body only", () => {
    const tc: TrackedChangeNode = {
      kind: "tracked-change",
      changeType: "format-change",
      changeId: "tc3",
      body: [para("reformatted")],
    };
    const typ = modelToTypst(doc([tc]), changesOpt);
    expect(typ).toContain("reformatted");
    expect(typ).not.toContain("#underline");
    expect(typ).not.toContain("#strike");
  });

  // T4: typst-emitter-construction.md part 4 — other modes → its blocks
  test("TrackedChangeNode without changes mode renders body transparently", () => {
    const tc: TrackedChangeNode = {
      kind: "tracked-change",
      changeType: "insertion",
      changeId: "tc4",
      body: [para("content")],
    };
    const typ = modelToTypst(doc([tc]));
    expect(typ).toContain("content");
    expect(typ).not.toContain("#underline");
  });

  // T4: typst-emitter-construction.md part 4
  test("TrackedChangeNode with final mode renders body transparently", () => {
    const tc: TrackedChangeNode = {
      kind: "tracked-change",
      changeType: "deletion",
      changeId: "tc5",
      body: [para("del")],
    };
    const typ = modelToTypst(doc([tc]), { trackedChanges: "final" });
    expect(typ).toContain("del");
    expect(typ).not.toContain("#strike");
  });
});

// ============================================================
// Page setup
// ============================================================

describe("modelToTypst — page setup", () => {
  // T3: length.page-size (T4: DS2-R9)
  test("pageLayout emits #set page() directive", () => {
    const layout: PageLayout = { width: "21cm", height: "29.7cm" };
    const typ = modelToTypst(doc([], layout));
    expect(typ).toContain("#set page(");
    expect(typ).toContain("width: 21cm");
    expect(typ).toContain("height: 29.7cm");
  });

  // T3: length.page-margin
  test("pageLayout margins emit as nested tuple", () => {
    const layout: PageLayout = {
      marginTop: "2.54cm",
      marginBottom: "2.54cm",
      marginLeft: "3cm",
      marginRight: "3cm",
    };
    const typ = modelToTypst(doc([], layout));
    expect(typ).toContain("margin: (");
    expect(typ).toContain("top: 2.54cm");
    expect(typ).toContain("left: 3cm");
  });

  // T3: length.page-size
  test("partial pageLayout emits only present fields", () => {
    const layout: PageLayout = { width: "17cm" };
    const typ = modelToTypst(doc([], layout));
    expect(typ).toContain("width: 17cm");
    expect(typ).not.toContain("height:");
    expect(typ).not.toContain("margin:");
  });

  // T4: typst-emitter-construction.md part 4 — SetPage only when there is a page layout
  test("no pageLayout emits no #set page directive", () => {
    const typ = modelToTypst(doc([para("text")]));
    expect(typ).not.toContain("#set page(");
  });

  // T4: DS2-R9 — #set page comes first and is followed by a newline
  test("#set page appears before body content", () => {
    const layout: PageLayout = { width: "21cm" };
    const typ = modelToTypst(doc([para("body")], layout));
    expect(typ.indexOf("#set page")).toBeLessThan(typ.indexOf("body"));
  });
});

// ============================================================
// odtToTypst convenience wrapper (smoke test only — no real ODT bytes)
// ============================================================

describe("modelToTypst — empty document", () => {
  // T4: DS2-R19 — an empty document writes nothing
  test("empty body produces empty string", () => {
    const typ = modelToTypst(doc([]));
    expect(typ.trim()).toBe("");
  });

  // T4: DS2-R19 (4) — no newline at the end of the output
  test("single paragraph produces non-empty string", () => {
    const typ = modelToTypst(doc([para("hello")]));
    expect(typ.trim()).toBe("hello");
  });
});

// ============================================================
// Each field of the model that is written reaches its writer (DS2-R10)
// ============================================================

describe("modelToTypst — TextSpan.text through the markup writer", () => {
  test('markup.quotes: say "hi" is written say \\"hi\\"', () => {
    expect(inline({ text: 'say "hi"' })).toBe('say \\"hi\\"');
  });

  test("markup.dash (DS2-38): x -5 is written x \\-5", () => {
    expect(inline({ text: "x -5" })).toBe("x \\-5");
  });

  test("markup.dot: a paragraph 1. intro is written 1\\. intro", () => {
    expect(inline({ text: "1. intro" })).toBe("1\\. intro");
  });

  test("markup.slash: a//b is written a\\//b", () => {
    expect(inline({ text: "a//b" })).toBe("a\\//b");
  });

  test("markup.after-expression (DS2-20): an underlined u then .at(1) is written #underline[u]\\.at(1)", () => {
    expect(inline({ text: "u", underline: true }, { text: ".at(1)" })).toBe(
      "#underline[u]\\.at(1)",
    );
  });

  test("markup.dash: a field value - x at a paragraph's start is written \\- x", () => {
    expect(inline({ kind: "field", fieldType: "title", value: "- x" })).toBe("\\- x");
  });

  test("markup.newline (DS2-16): a newline in text is written as one space", () => {
    expect(inline({ text: "a\nb" })).toBe("a b");
  });

  test("markup.tab (DS2-17): a tab is written as one space", () => {
    expect(inline({ text: "a\tb" })).toBe("a b");
  });

  test('markup.space-run (DS2-17): two spaces are written as the string #"  "', () => {
    expect(inline({ text: "a  b" })).toBe('a#"  "b');
  });

  test('markup.edge-space (DS2-35, DS2-50): a space at a paragraph\'s start is written #" "', () => {
    expect(inline({ text: " a" })).toBe('#" "a');
  });

  test('markup.edge-space (DS2-50 case 3): a space before a footnote call is written #" "', () => {
    expect(
      inline(
        { text: "a " },
        { kind: "note", noteClass: "footnote", id: "n", citation: "1", body: [para("n")] },
      ),
    ).toBe('a#" "#footnote[n]');
  });
});

describe("modelToTypst — the other inline fields", () => {
  test('string.end-and-escape: a link target a"b\\ is written #link("a\\"b\\\\")[x]', () => {
    expect(inline({ text: "x", href: 'a"b\\' })).toBe('#link("a\\"b\\\\")[x]');
  });

  test("string.link-target (DS2-11): an empty link target leaves the link out and writes its text", () => {
    expect(inline({ text: "x", href: "" })).toBe("x");
  });

  test('label.literal (DS2-21): a bookmark named Bookmark 1 is written #label("Bookmark 1")', () => {
    expect(inline({ text: "x" }, { kind: "bookmark", name: "Bookmark 1", position: "point" })).toBe(
      'x#label("Bookmark 1")',
    );
  });

  test("label.empty-name (DS2-11): a bookmark with an empty name writes nothing", () => {
    expect(inline({ text: "x" }, { kind: "bookmark", name: "", position: "start" })).toBe("x");
  });

  test("block-comment.delimiters (DS2-8): an image named x*/y is written /* [image: image] */", () => {
    expect(inline({ kind: "image", data: "", name: "x*/y" })).toBe("/* [image: image] */");
  });

  test("block-comment.delimiters (DS2-8): an image title holding */ is left out", () => {
    expect(inline({ kind: "image", data: "", title: "My*/Photo" })).toBe("/* [image: image] */");
  });

  test("DS2-8: an image's width and height are written when both are carried", () => {
    expect(
      inline({ kind: "image", data: "", name: "logo", width: "17cm", height: "5.736cm" }),
    ).toBe("/* [image: logo 17cm × 5.736cm] */");
  });

  test("block-comment.delimiters (DS2-8): an image height holding */ leaves out the size", () => {
    expect(inline({ kind: "image", data: "", name: "logo", width: "10cm", height: "5*/cm" })).toBe(
      "/* [image: logo] */",
    );
  });

  test("markup.hash, markup.star: a field's value *Draft* #1 is written \\*Draft\\* \\#1", () => {
    expect(inline({ kind: "field", fieldType: "title", value: "*Draft* #1" })).toBe(
      "\\*Draft\\* \\#1",
    );
  });
});

describe("modelToTypst — SpanStyle fields", () => {
  test("string.rgb-hex: a font colour without # is written as handed", () => {
    expect(inline({ text: "x", style: { fontColor: "FF0000" } })).toBe(
      '#text(fill: rgb("FF0000"))[x]',
    );
  });

  test('string.rgb-hex (DS2-11): a font colour holding " is left out, and with it the text call', () => {
    expect(inline({ text: "x", style: { fontColor: '#f00"' } })).toBe("x");
  });

  test("string.rgb-hex (DS2-11): a highlight colour that is not hex is left out, and with it the highlight call", () => {
    expect(inline({ text: "x", style: { highlightColor: '#ff0")[#x' } })).toBe("x");
  });

  test('string.end-and-escape: a font family A "B" \\ C is written "A \\"B\\" \\\\ C"', () => {
    expect(inline({ text: "x", style: { fontFamily: 'A "B" \\ C' } })).toBe(
      '#text(font: "A \\"B\\" \\\\ C")[x]',
    );
  });

  test("typst-emitter-construction.md line 8.11, carried: a CSS family list is written as one font name", () => {
    expect(inline({ text: "x", style: { fontFamily: "Liberation Serif, serif" } })).toBe(
      '#text(font: "Liberation Serif, serif")[x]',
    );
  });

  test("font-size.not-a-number (DS2-11): a font size of Infinity is left out, and with it the text call", () => {
    expect(inline({ text: "x", style: { fontSize: Infinity } })).toBe("x");
  });

  test("DS2-13: a negative font size is written as handed", () => {
    expect(inline({ text: "x", style: { fontSize: -2.5 } })).toBe("#text(size: -2.5pt)[x]");
  });

  test("DS2-11: with the font colour left out, the size is still written", () => {
    expect(inline({ text: "x", style: { fontColor: "red", fontSize: 12 } })).toBe(
      "#text(size: 12pt)[x]",
    );
  });
});

describe("modelToTypst — page layout fields", () => {
  test("length.trailing-dot (DS2-15): a page width 21.cm is written 21cm", () => {
    expect(modelToTypst(doc([], { width: "21.cm" }))).toBe("#set page(width: 21cm)\n");
  });

  test("length.unit-suffix (DS2-11): a page height 29.7cm), (x is left out", () => {
    expect(modelToTypst(doc([], { width: "21cm", height: "29.7cm), (x" }))).toBe(
      "#set page(width: 21cm)\n",
    );
  });

  test("DS2-44: a page width of 6pc is written in core's canonical form, 2.54cm", () => {
    expect(modelToTypst(doc([], { width: "6pc" }))).toBe("#set page(width: 2.54cm)\n");
  });

  test("length.page-margin: each margin is written as handed or left out (DS2-13, DS2-44, DS2-51 (2))", () => {
    const layout: PageLayout = {
      marginTop: "1.5in",
      marginBottom: "-2mm",
      marginLeft: "5%",
      marginRight: "13px",
    };
    expect(modelToTypst(doc([], layout))).toBe(
      "#set page(margin: (top: 1.5in, bottom: -2mm, right: 9.75pt))\n",
    );
  });

  test("DS2-R15 (2): #set page then blocks that write nothing is followed by the blank-line join", () => {
    expect(modelToTypst(doc([p()], { width: "21cm" }))).toBe("#set page(width: 21cm)\n\n");
  });

  test("typst-emitter-construction.md part 4: a page layout with no length writes no #set page", () => {
    expect(modelToTypst(doc([para("x")], { orientation: "portrait" }))).toBe("x");
  });
});

describe("modelToTypst — heading level and alignment", () => {
  test("heading.function-form (DS2-41): a level of 7 from code is written #heading(depth: 7)[…]", () => {
    const h = { kind: "heading", level: 7, spans: [{ text: "x" }] } as unknown as BodyNode;
    expect(modelToTypst(doc([h]))).toBe("#heading(depth: 7)[x]");
  });

  test("integer.not-positive (DS2-22): a level of 0 from code writes the heading as a paragraph", () => {
    const h = { kind: "heading", level: 0, spans: [{ text: "x" }] } as unknown as BodyNode;
    expect(modelToTypst(doc([h]))).toBe("x");
  });

  test.each(["left", "end"])("identifier.alignment: textAlign %s is written #align(%s)[…]", (a) => {
    const body: BodyNode[] = [
      { kind: "paragraph", spans: [{ text: "x" }], paragraphStyle: { textAlign: a } },
    ];
    expect(modelToTypst(doc(body))).toBe(`#align(${a})[x]`);
  });
});

describe("modelToTypst — table fields", () => {
  test("length.table-column (DS2-R22 (3)): a column with no width gets 1fr", () => {
    const t = table(
      row(
        cell("A", { cellStyle: { columnWidth: "3cm" } }),
        cell("B"),
        cell("C", { cellStyle: { columnWidth: "1in" } }),
      ),
    );
    expect(modelToTypst(doc([t]))).toBe("#table(\n  columns: (3cm, 1fr, 1in),\n  [A], [B], [C]\n)");
  });

  test("length.unit-suffix (DS2-11): a column width 5cm), (x is left out and its column gets 1fr", () => {
    const t = table(
      row(
        cell("A", { cellStyle: { columnWidth: "5cm), (x" } }),
        cell("B", { cellStyle: { columnWidth: "2cm" } }),
      ),
    );
    expect(modelToTypst(doc([t]))).toBe("#table(\n  columns: (1fr, 2cm),\n  [A], [B]\n)");
  });

  test("typst-emitter-construction.md line 8.8: a column span is written table.cell(colspan: 2)[…] and counts two columns", () => {
    const t = table(
      row(cell("A", { colSpan: 2 }), cell("B")),
      row(cell("C"), cell("D"), cell("E")),
    );
    expect(modelToTypst(doc([t]))).toBe(
      "#table(\n  columns: 3,\n  table.cell(colspan: 2)[A], [B], [C], [D], [E]\n)",
    );
  });

  test("typst-emitter-construction.md lines 8.8, 8.9: a row span is written table.cell(rowspan: 2)[…] and holds its column in the row below", () => {
    const t = table(row(cell("A", { rowSpan: 2 }), cell("B")), row(cell("C")));
    expect(modelToTypst(doc([t]))).toBe(
      "#table(\n  columns: 2,\n  table.cell(rowspan: 2)[A], [B], [C]\n)",
    );
  });

  test("typst-emitter-construction.md lines 8.8, 8.9: a cell spanning two columns and two rows holds both columns below", () => {
    const t = table(row(cell("A", { colSpan: 2, rowSpan: 2 }), cell("B")), row(cell("C")));
    expect(modelToTypst(doc([t]))).toBe(
      "#table(\n  columns: 3,\n  table.cell(colspan: 2, rowspan: 2)[A], [B], [C]\n)",
    );
  });

  // T4: DS2-11 (DS1-21's principle) — a span left out counts as absent, so
  // its cell covers one column and one row. 2.5 fails integer.decimal;
  // 10000000000 fails integer.too-large (DS2-40).
  test("integer.decimal (DS2-11): a column span the integer writer leaves out counts as one column", () => {
    const t = table(row(cell("A", { colSpan: 2.5 }), cell("B")), row(cell("C"), cell("D")));
    expect(modelToTypst(doc([t]))).toBe("#table(\n  columns: 2,\n  [A], [B], [C], [D]\n)");
  });

  test("integer.too-large (DS2-11): a row span the integer writer leaves out holds no column below", () => {
    const t = table(row(cell("A", { rowSpan: 1e10 }), cell("B")), row(cell("C"), cell("D")));
    expect(modelToTypst(doc([t]))).toBe("#table(\n  columns: 2,\n  [A], [B], [C], [D]\n)");
  });

  test("line 8.10: a cell whose body is empty is written [], whatever its spans hold", () => {
    const t = table(row({ spans: [{ text: "x" }], body: [] }));
    expect(modelToTypst(doc([t]))).toBe("#table(\n  columns: 1,\n  []\n)");
  });
});

describe("modelToTypst — a span that is not a number (DS2-69, DS2-R25 (1))", () => {
  // T4: DS2-69 — only an absent span, or a number of 1 or less, is not handed
  // to the engine (DS2-R25 (1)); any other value goes to the integer writer, which
  // writes it or leaves it out and records the loss (DS2-3, DS2-5, DS2-11). A
  // span left out counts as one column, or one row (DS2-R25 (1)). Only a model
  // built in code holds such a value, so each is cast past the model's type.
  const T = (count: number, cells: string): string =>
    `#table(\n  columns: ${count},\n  ${cells}\n)`;
  const decimal = (field: "colSpan" | "rowSpan") => [
    { where: "TableCellNode", field, rule: "integer.decimal" },
  ];
  const odd = (value: unknown): number => value as number;

  test.each<[string, unknown]>([
    ['"abc"', "abc"],
    ["NaN", NaN],
    ["null", null],
    ["true", true],
    ["2.5", 2.5],
  ])("DS2-69, DS2-5: a column span of %s is left out and recorded (integer.decimal)", (_, v) => {
    const t = table(row(cell("A", { colSpan: odd(v) }), cell("B")));
    expect(emitted(doc([t]))).toEqual({ text: T(2, "[A], [B]"), losses: decimal("colSpan") });
  });

  test.each<[string, unknown]>([
    ['"abc"', "abc"],
    ["NaN", NaN],
    ["null", null],
    ["true", true],
    ["2.5", 2.5],
  ])("DS2-69, DS2-5: a row span of %s is left out, recorded, and holds no column below", (_, v) => {
    const t = table(row(cell("A", { rowSpan: odd(v) }), cell("B")), row(cell("C"), cell("D")));
    expect(emitted(doc([t]))).toEqual({
      text: T(2, "[A], [B], [C], [D]"),
      losses: decimal("rowSpan"),
    });
  });

  // T4: DS2-5 — the text "3" is what the integer writer checks and writes.
  test('DS2-69, DS2-5: a column span of "3" is written 3 and counts three columns', () => {
    const t = table(row(cell("A", { colSpan: odd("3") }), cell("B")));
    expect(emitted(doc([t]))).toEqual({
      text: T(4, "table.cell(colspan: 3)[A], [B]"),
      losses: [],
    });
  });

  // T4: DS2-R31 (3) — a string is never a number of 1 or less, so it is handed.
  test('DS2-69, DS2-R31 (3): a column span of the string "1" is written as a span of 1', () => {
    const t = table(row(cell("A", { colSpan: odd("1") }), cell("B")));
    expect(emitted(doc([t]))).toEqual({
      text: T(2, "table.cell(colspan: 1)[A], [B]"),
      losses: [],
    });
  });

  test.each([
    ['"0"', "0"],
    ['"-2"', "-2"],
  ])(
    "DS2-69, DS2-R31 (3): a column span of the string %s is left out and recorded (integer.not-positive)",
    (_, v) => {
      const t = table(row(cell("A", { colSpan: odd(v) }), cell("B")));
      expect(emitted(doc([t]))).toEqual({
        text: T(2, "[A], [B]"),
        losses: [{ where: "TableCellNode", field: "colSpan", rule: "integer.not-positive" }],
      });
    },
  );

  test.each([[0], [-2], [1]])(
    "DS2-69, DS2-R25 (1): a span of %d is not handed to the engine, so nothing is recorded",
    (n) => {
      const t = table(row(cell("A", { colSpan: n, rowSpan: n }), cell("B")));
      expect(emitted(doc([t]))).toEqual({ text: T(2, "[A], [B]"), losses: [] });
    },
  );
});

// ============================================================
// The fixed lines of typst-emitter-construction.md part 8 (DS2-24)
// ============================================================

describe("modelToTypst — typst-emitter-construction.md part 8, the fixed lines", () => {
  test("line 8.1 and line 8.2: the page fields in a sentence", () => {
    expect(
      inline(
        { text: "Page " },
        { kind: "field", fieldType: "pageNumber", value: "1" },
        { text: " of " },
        { kind: "field", fieldType: "pageCount", value: "2" },
      ),
    ).toBe("Page #context counter(page).display() of #context counter(page).final().first()");
  });

  test("line 8.3: a justified paragraph is written #par(justify: true)[…]", () => {
    const body: BodyNode[] = [
      { kind: "paragraph", spans: [{ text: "x" }], paragraphStyle: { textAlign: "justify" } },
    ];
    expect(modelToTypst(doc(body))).toBe("#par(justify: true)[x]");
  });

  test("line 8.4 (DS2-22, DS2-52): a bookmark in a heading writes the heading in function form", () => {
    const h: BodyNode = {
      kind: "heading",
      level: 1,
      spans: [{ text: "a" }, { kind: "bookmark", name: "b", position: "point" }, { text: " c" }],
    };
    expect(modelToTypst(doc([h]))).toBe("#heading(depth: 1)[a<b> c]");
  });

  test("line 8.5: a line break in a heading keeps the heading whole", () => {
    const h: BodyNode = {
      kind: "heading",
      level: 1,
      spans: [{ text: "a" }, { text: "", lineBreak: true }, { text: "b" }],
    };
    expect(modelToTypst(doc([h]))).toBe("= a\\ b");
  });

  test("line 8.6: a line break in a list item keeps the item whole", () => {
    const l: BodyNode = {
      kind: "list",
      ordered: false,
      items: [{ spans: [{ text: "a" }, { text: "", lineBreak: true }, { text: "b" }] }],
    };
    expect(modelToTypst(doc([l]))).toBe("- a\\ b");
  });

  test("line 8.7 (DS2-23, DS2-34): a list after a list is written #list(…)", () => {
    expect(modelToTypst(doc([list(false, "a"), list(false, "b")]))).toBe("- a\n\n#list([b])");
  });

  test("line 8.7 (DS2-23, DS2-34): an ordered list after an ordered list is written #enum(…)", () => {
    expect(modelToTypst(doc([list(true, "a"), list(true, "b")]))).toBe("+ a\n\n#enum([b])");
  });

  // T4: DS2-56 — the empty first row is written full, with an empty cell for each column.
  test("line 8.9: the column count is the widest row's, not the first row's", () => {
    const t = table(row(), row(cell("A"), cell("B")));
    expect(modelToTypst(doc([t]))).toBe("#table(\n  columns: 2,\n  [], [], [A], [B]\n)");
  });

  // T4: DS2-56 — the short first row is followed by an empty cell.
  test("line 8.9: a first row shorter than the widest row gives no width tuple", () => {
    const t = table(
      row(cell("A", { cellStyle: { columnWidth: "1cm" } })),
      row(cell("B"), cell("C")),
    );
    expect(modelToTypst(doc([t]))).toBe("#table(\n  columns: 2,\n  [A], [], [B], [C]\n)");
  });

  test("line 8.9 (integer.not-positive, DS2-11): rows with no cells write no column count", () => {
    expect(modelToTypst(doc([table(row())]))).toBe("#table(\n  \n)");
  });

  test("line 8.10 (DS2-42): a cell's body holding a list is written as a list in the cell", () => {
    const l = list(false, "x", "y");
    const t = table(row({ spans: [], body: [l] }));
    expect(modelToTypst(doc([t]))).toBe("#table(\n  columns: 1,\n  [\n- x\n- y]\n)");
  });

  test("line 8.13: an unknown textAlign writes no wrapper", () => {
    const body: BodyNode[] = [
      { kind: "paragraph", spans: [{ text: "x" }], paragraphStyle: { textAlign: "middle" } },
    ];
    expect(modelToTypst(doc(body))).toBe("x");
  });

  test("line 8.14 (DS2-4's form): an unknown changeType in changes mode throws, naming it", () => {
    const tc = { ...change("insertion", [para("x")]), changeType: "bogus" } as unknown as BodyNode;
    expect(() => modelToTypst(doc([tc]), { trackedChanges: "changes" })).toThrow(
      'modelToTypst: unknown TrackedChangeNode changeType "bogus"',
    );
  });
});

// ============================================================
// Throws (DS2-4; LEAD-044, LEAD-058)
// ============================================================

describe("modelToTypst — unknown kinds throw", () => {
  test("DS2-4: an unknown block kind throws, naming the kind", () => {
    const bogus = { kind: "mystery" } as unknown as BodyNode;
    expect(() => modelToTypst(doc([bogus]))).toThrow(
      'modelToTypst: unknown BodyNode kind "mystery"',
    );
  });

  test("DS2-4: an unknown block kind inside a section throws, naming the kind", () => {
    const bogus = { kind: "mystery" } as unknown as BodyNode;
    const s: SectionNode = { kind: "section", body: [bogus] };
    expect(() => modelToTypst(doc([s]))).toThrow('unknown BodyNode kind "mystery"');
  });

  test("DS2-4: an unknown changeType outside changes mode gives its blocks, as before", () => {
    const tc = { ...change("insertion", [para("x")]), changeType: "bogus" } as unknown as BodyNode;
    expect(modelToTypst(doc([tc]))).toBe("x");
  });
});

// ============================================================
// The mapping's own points
// ============================================================

describe("odtToTypst", () => {
  // T4: odtToTypst's JSDoc — readOdt() then modelToTypst(); T3: markup.quotes.
  test('markup.quotes: a package whose one paragraph is say "hi" is written say \\"hi\\"', () => {
    const content =
      '<?xml version="1.0" encoding="UTF-8"?>' +
      '<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" ' +
      'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" office:version="1.4">' +
      '<office:body><office:text><text:p>say "hi"</text:p></office:text></office:body>' +
      "</office:document-content>";
    const bytes = zipSync({
      mimetype: [strToU8("application/vnd.oasis.opendocument.text"), { level: 0 }],
      "content.xml": strToU8(content),
    });
    expect(odtToTypst(bytes)).toBe('say \\"hi\\"');
  });
});

describe("modelToTypst — the mapping", () => {
  test("DS2-R5: every wrapper, innermost first super, sub, strike, underline, emph, strong, highlight, text, link", () => {
    const typ = inline({
      text: "x",
      superscript: true,
      subscript: true,
      strikethrough: true,
      underline: true,
      italic: true,
      bold: true,
      href: "https://e.x",
      style: { highlightColor: "#ff0", fontColor: "#00f", fontSize: 12, fontFamily: "Serif" },
    });
    expect(typ).toBe(
      '#link("https://e.x")[#text(fill: rgb("#00f"), size: 12pt, font: "Serif")[' +
        '#highlight(fill: rgb("#ff0"))[#strong[#emph[#underline[#strike[#sub[#super[x]]]]]]]]]',
    );
  });

  test('DS2-R22 (6), DS2-17: a hidden span between two texts lets them meet, and two spaces become #"  "', () => {
    expect(inline({ text: "a " }, { text: "z", hidden: true }, { text: " b" })).toBe('a#"  "b');
  });

  // T4: DS2-68 — at a line start the . after digits is escaped across a node
  // the serializer leaves out, as with nothing between (markup.dot).
  test.each<[string, InlineNode[]]>([
    ["a bookmark with an empty name", [{ text: "1" }, BOOKMARK_EMPTY, { text: ". x" }]],
    ["a link whose target is empty", [{ text: "1", href: "" }, { text: ". x" }]],
    [
      "a font colour rgb does not take",
      [{ text: "1", style: { fontColor: "red" } }, { text: ". x" }],
    ],
    [
      "a highlight rgb does not take",
      [{ text: "1", style: { highlightColor: "red" } }, { text: ". x" }],
    ],
    // T4: DS2-R33 (1) — an empty text inside a wrapper that is left out writes nothing.
    [
      "an empty text with an empty link target",
      [{ text: "1" }, { text: "", href: "" }, { text: ". x" }],
    ],
    [
      "an empty text in a font colour rgb does not take",
      [{ text: "1" }, { text: "", style: { fontColor: "red" } }, { text: ". x" }],
    ],
  ])("DS2-68: 1, %s, then . x is written 1\\. x", (_, spans) => {
    expect(inline(...spans)).toBe("1\\. x");
  });

  test("DS2-68: inside a list item", () => {
    const l: BodyNode = {
      kind: "list",
      ordered: false,
      items: [{ spans: [{ text: "1" }, BOOKMARK_EMPTY, { text: ". x" }] }],
    };
    expect(modelToTypst(doc([l]))).toBe("- 1\\. x");
  });

  test("DS2-68: inside a table cell", () => {
    const t = table(row({ spans: [{ text: "1", href: "" }, { text: ". x" }] }));
    expect(modelToTypst(doc([t]))).toBe("#table(\n  columns: 1,\n  [1\\. x]\n)");
  });

  // T4: DS2-26 — the pinned compiler, loaded as the property test loads it,
  // reads each text back: no enum. The unescaped text is the query's control.
  test("DS2-68, markup.dot: Typst 0.15.1 reads each back with no enum, where 1. x gives one", () => {
    const require = createRequire(import.meta.url);
    const { NodeCompiler } = require("@myriaddreamin/typst-ts-node-compiler") as {
      NodeCompiler: typeof Compiler;
    };
    const nc = NodeCompiler.create();
    const enums = (typ: string): number => {
      const result = nc.compile({ mainFileContent: typ });
      expect(result.hasError()).toBe(false);
      const found = nc.query(result.result as Parameters<Compiler["query"]>[0], {
        selector: "enum",
      }) as unknown[];
      return found.length;
    };
    const texts = [
      inline({ text: "1" }, BOOKMARK_EMPTY, { text: ". x" }),
      inline({ text: "1", href: "" }, { text: ". x" }),
      inline({ text: "1", style: { fontColor: "red" } }, { text: ". x" }),
      inline({ text: "1", style: { highlightColor: "red" } }, { text: ". x" }),
      inline({ text: "1" }, BOOKMARK_EMPTY, { text: "2. x" }),
      inline({ text: "12" }, BOOKMARK_EMPTY, { text: ". x" }),
      modelToTypst(
        doc([
          {
            kind: "list",
            ordered: false,
            items: [{ spans: [{ text: "1" }, BOOKMARK_EMPTY, { text: ". x" }] }],
          },
        ]),
      ),
      modelToTypst(doc([table(row({ spans: [{ text: "1", href: "" }, { text: ". x" }] }))])),
    ];
    expect(texts.map(enums)).toEqual(texts.map(() => 0));
    expect(enums("1. x")).toBe(1);
  });

  // T4: DS2-71 — a U+FEFF that opens the output is written \u{feff}; any other
  // as it is (markup.file-start, markup.backslash).
  test.each<[string, BodyNode[], PageLayout | undefined, string]>([
    ["U+FEFF alone", [para("\ufeff")], undefined, "\\u{feff}"],
    ["U+FEFF then a", [para("\ufeffa")], undefined, "\\u{feff}a"],
    ["two U+FEFF", [para("\ufeff\ufeff")], undefined, "\\u{feff}\ufeff"],
    [
      "U+FEFF after a page rule",
      [para("\ufeffa")],
      { width: "10cm" },
      "#set page(width: 10cm)\n\n\ufeffa",
    ],
    ["U+FEFF opening a heading", [heading("\ufeffa", 1)], undefined, "= \ufeffa"],
    ["U+FEFF opening a list item", [list(false, "\ufeffa")], undefined, "- \ufeffa"],
    [
      "U+FEFF opening a table cell",
      [table(row(cell("\ufeffa")))],
      undefined,
      "#table(\n  columns: 1,\n  [\ufeffa]\n)",
    ],
    [
      "U+FEFF at the start of a second paragraph",
      [para("x"), para("\ufeffa")],
      undefined,
      "x\n\n\ufeffa",
    ],
  ])("DS2-71: %s", (_, body, page, w) => {
    expect(modelToTypst(doc(body, page))).toBe(w);
  });

  // T4: DS2-26 — the pinned compiler, loading the text as a source the way the
  // property test does (addSource, then include), finds the U+FEFF in the
  // document. The text unescaped is the channel's control: it loses it.
  test("DS2-71, markup.file-start: Typst 0.15.1 reads each U+FEFF back from the text loaded as a source", () => {
    const require = createRequire(import.meta.url);
    const { NodeCompiler } = require("@myriaddreamin/typst-ts-node-compiler") as {
      NodeCompiler: typeof Compiler;
    };
    const nc = NodeCompiler.create();
    const path = `${process.cwd()}/odf-kit-feff.typ`;
    const holds = (typ: string): string => {
      nc.addSource(path, typ);
      const result = nc.compile({ mainFileContent: '#metadata(include "/odf-kit-feff.typ") <v>' });
      expect(result.hasError()).toBe(false);
      const found = nc.query(result.result as Parameters<Compiler["query"]>[0], {
        selector: "<v>",
        field: "value",
      });
      return JSON.stringify(found);
    };
    const count = (s: string): number => [...s].filter((c) => c === "\ufeff").length;
    expect(count(holds(modelToTypst(doc([para("\ufeff")]))))).toBe(1);
    expect(count(holds(modelToTypst(doc([para("\ufeffa")]))))).toBe(1);
    expect(count(holds(modelToTypst(doc([para("\ufeff\ufeff")]))))).toBe(2);
    expect(count(holds(modelToTypst(doc([para("x"), para("\ufeffa")]))))).toBe(1);
    expect(count(holds("\ufeffa"))).toBe(0);
  });

  test("typst-emitter-construction.md part 4: a line-break span is a line break whatever else it carries", () => {
    expect(inline({ text: "a" }, { text: "", lineBreak: true, bold: true }, { text: "b" })).toBe(
      "a\\ b",
    );
  });

  test.each([
    ["insertion", "#underline[x]"],
    ["deletion", "#strike[x]"],
    ["format-change", "x"],
  ] as const)(
    "typst-emitter-construction.md part 4: in changes mode a %s is written %s",
    (type, out) => {
      expect(modelToTypst(doc([change(type, [para("x")])]), { trackedChanges: "changes" })).toBe(
        out,
      );
    },
  );

  test.each([["final"], ["original"], [undefined]] as const)(
    "typst-emitter-construction.md part 4: in mode %s a tracked change gives its blocks",
    (mode) => {
      const body = [change("insertion", [para("x"), para("y")])];
      expect(modelToTypst(doc(body), { trackedChanges: mode })).toBe("x\n\ny");
    },
  );

  test("DS2-R19 (3): a tracked change with no blocks is joined as an empty block", () => {
    expect(modelToTypst(doc([para("A"), change("format-change", []), para("B")]))).toBe(
      "A\n\n\n\nB",
    );
  });

  test("DS2-53: a list in an insertion after a list is written #list(…)", () => {
    const body: BodyNode[] = [list(false, "a"), change("insertion", [list(false, "b")])];
    expect(modelToTypst(doc(body), { trackedChanges: "changes" })).toBe(
      "- a\n\n#underline[#list([b])]",
    );
  });

  test("DS2-R19 (3), DS2-30: a table with no rows between two paragraphs is joined as an empty block", () => {
    expect(modelToTypst(doc([para("A"), table(), para("B")]))).toBe("A\n\n\n\nB");
  });

  test("DS2-54, DS2-R19 (3): a list with no items between two paragraphs is joined as an empty block", () => {
    expect(modelToTypst(doc([para("A"), list(false), para("B")]))).toBe("A\n\n\n\nB");
  });

  test("DS2-55, line 8.9: a first row with a merged cell gives the count and no widths", () => {
    const t = table(
      row(
        cell("A", { colSpan: 2, cellStyle: { columnWidth: "5cm" } }),
        cell("B", { cellStyle: { columnWidth: "2cm" } }),
      ),
      row(cell("C"), cell("D"), cell("E")),
    );
    expect(modelToTypst(doc([t]))).toBe(
      "#table(\n  columns: 3,\n  table.cell(colspan: 2)[A], [B], [C], [D], [E]\n)",
    );
  });

  test("line 8.10: a cell's body of two paragraphs is written as two blocks", () => {
    const t = table(row({ spans: [{ text: "ab" }], body: [para("a"), para("b")] }));
    expect(modelToTypst(doc([t]))).toBe("#table(\n  columns: 1,\n  [a\n\nb]\n)");
  });

  test("DS2-R23: an item whose child list is empty is written as an item with no child", () => {
    const l: BodyNode = {
      kind: "list",
      ordered: false,
      items: [
        { spans: [{ text: "a" }], children: { kind: "list", ordered: false, items: [] } },
        { spans: [{ text: "b" }] },
      ],
    };
    expect(modelToTypst(doc([l]))).toBe("- a\n- b");
  });

  test("DS2-R14: a note's blocks are joined inside its brackets", () => {
    const note: InlineNode = {
      kind: "note",
      noteClass: "footnote",
      id: "n",
      citation: "1",
      body: [para("a"), para("b")],
    };
    expect(inline({ text: "x" }, note)).toBe("x#footnote[a\n\nb]");
  });

  test("newline.chars (DS2-8): a section name holding U+2028 is left out of the comment", () => {
    const s: SectionNode = { kind: "section", name: "a b", body: [para("x")] };
    expect(modelToTypst(doc([s]))).toBe("// Section\nx");
  });

  test("DS2-8: a section name a line comment carries is written as it is", () => {
    const s: SectionNode = { kind: "section", name: "Intro /* 1 */", body: [para("x")] };
    expect(modelToTypst(doc([s]))).toBe("// Section: Intro /* 1 */\nx");
  });

  test("DS2-R19 (2): a section with no blocks, then a block, gives the comment and three newlines", () => {
    const s: SectionNode = { kind: "section", name: "s", body: [] };
    expect(modelToTypst(doc([s, para("x")]))).toBe("// Section: s\n\n\nx");
  });

  test("DS2-R15 (2): a section with no blocks at the end of the output has no newline after it", () => {
    const s: SectionNode = { kind: "section", name: "s", body: [] };
    expect(modelToTypst(doc([para("x"), s]))).toBe("x\n\n// Section: s");
  });
});

// ============================================================
// Tables whose rows or spans do not fit (DS2-56, DS2-57, DS2-61)
// ============================================================

describe("modelToTypst — tables whose rows or spans do not fit (DS2-56, DS2-57, DS2-61)", () => {
  // T3: table.cell-order — Typst places cells in order into the next free
  // position. T4: DS2-56 — each row written full, with empty cells after its
  // own; DS2-57 — a span that does not fit is cut, and recorded; DS2-61 — a
  // column span above 1000 is written 1000, and recorded. The column count is
  // made as before (typst-emitter-construction.md line 8.9), from the spans after DS2-61.
  // The models are fifteen table shapes, M01 to M15; each cell then stands
  // where the model has it.
  const rs = (n: number): Partial<TableCellNode> => ({ rowSpan: n });
  const cs = (n: number): Partial<TableCellNode> => ({ colSpan: n });
  const T = (count: number, cells: string): string =>
    `#table(\n  columns: ${count},\n  ${cells}\n)`;
  const loss = (field: "colSpan" | "rowSpan", rule: string) => ({
    where: "TableCellNode",
    field,
    rule,
  });

  test.each<[string, BodyNode, string]>([
    [
      "M01 a short first row",
      table(row(cell("A")), row(cell("B"), cell("C")), row(cell("D"), cell("E"))),
      T(2, "[A], [], [B], [C], [D], [E]"),
    ],
    [
      "M02 a short middle row",
      table(row(cell("A"), cell("B")), row(cell("C")), row(cell("D"), cell("E"))),
      T(2, "[A], [B], [C], [], [D], [E]"),
    ],
    [
      "M03 a short last row",
      table(row(cell("A"), cell("B")), row(cell("C"), cell("D")), row(cell("E"))),
      T(2, "[A], [B], [C], [D], [E], []"),
    ],
    [
      "M04 two short rows",
      table(row(cell("A"), cell("B")), row(cell("C")), row(cell("D"))),
      T(2, "[A], [B], [C], [], [D], []"),
    ],
    [
      "M05 every row as wide as the widest",
      table(row(cell("A"), cell("B")), row(cell("C"), cell("D"))),
      T(2, "[A], [B], [C], [D]"),
    ],
    [
      "M06 a row short only by a held column",
      table(row(cell("A", rs(2)), cell("B")), row(cell("C"))),
      T(2, "table.cell(rowspan: 2)[A], [B], [C]"),
    ],
    [
      "M07 a row short beyond a held column",
      table(
        row(cell("A", rs(2)), cell("B"), cell("C")),
        row(cell("D")),
        row(cell("E"), cell("F"), cell("G")),
      ),
      T(3, "table.cell(rowspan: 2)[A], [B], [C], [D], [], [E], [F], [G]"),
    ],
    [
      "M11 a column span wider than every other row",
      table(row(cell("A", cs(3))), row(cell("B"), cell("C"))),
      T(3, "table.cell(colspan: 3)[A], [B], [C], []"),
    ],
    [
      "M12 a column span wider than the row before",
      table(row(cell("A"), cell("B")), row(cell("C", cs(3)))),
      T(3, "[A], [B], [], table.cell(colspan: 3)[C]"),
    ],
    [
      "M13 a short first row, then a span",
      table(row(cell("A")), row(cell("B", cs(2)))),
      T(2, "[A], [], table.cell(colspan: 2)[B]"),
    ],
  ])("DS2-56: %s is padded, with no loss", (_, t, w) => {
    expect(emitted(doc([t]))).toEqual({ text: w, losses: [] });
  });

  // T4: DS2-57 — M08: D's span would cover B's held position; cut to 1, and a
  // span of 1 is not written (typst-emitter-construction.md line 8.8).
  test("DS2-57: M08 a column span across a held column is cut to 1 (table.span-over-cell)", () => {
    const t = table(row(cell("A"), cell("B", rs(2)), cell("C")), row(cell("D", cs(2))));
    expect(emitted(doc([t]))).toEqual({
      text: T(3, "[A], table.cell(rowspan: 2)[B], [C], [D], []"),
      losses: [loss("colSpan", "table.span-over-cell")],
    });
  });

  // T4: DS2-57 — M09: A's span is cut to the two rows of the table, C's to its own.
  test("DS2-57: M09 two row spans past the last row are each cut (table.rowspan-rows)", () => {
    const t = table(row(cell("A", rs(3)), cell("B")), row(cell("C", rs(2)), cell("D")));
    expect(emitted(doc([t]))).toEqual({
      text: T(3, "table.cell(rowspan: 2)[A], [B], [], [C], [D]"),
      losses: [loss("rowSpan", "table.rowspan-rows"), loss("rowSpan", "table.rowspan-rows")],
    });
  });

  test("DS2-57: M10 a row span past the last row is cut, and no row is added (table.rowspan-rows)", () => {
    const t = table(row(cell("A", rs(3)), cell("B")), row(cell("C")));
    expect(emitted(doc([t]))).toEqual({
      text: T(2, "table.cell(rowspan: 2)[A], [B], [C]"),
      losses: [loss("rowSpan", "table.rowspan-rows")],
    });
  });

  test("DS2-57: a row span of the whole table is written as handed", () => {
    const t = table(row(cell("A", rs(3)), cell("B")), row(cell("C")), row(cell("D")));
    expect(emitted(doc([t]))).toEqual({
      text: T(2, "table.cell(rowspan: 3)[A], [B], [C], [D]"),
      losses: [],
    });
  });

  // T4: DS2-56 — a table in a cell is placed and padded by the same rules.
  test("DS2-56: M14 a table in a cell, its inner table's short first row padded", () => {
    const inner: BodyNode = table(row(cell("A")), row(cell("B"), cell("C")));
    const t = table(row({ spans: [], body: [inner] }));
    expect(emitted(doc([t]))).toEqual({
      text: T(1, `[${T(2, "[A], [], [B], [C]")}]`),
      losses: [],
    });
  });

  test("DS2-56: M15 a table in a cell, its inner table M13's shape", () => {
    const inner: BodyNode = table(row(cell("A")), row(cell("B", cs(2))));
    const t = table(row({ spans: [], body: [inner] }));
    expect(emitted(doc([t]))).toEqual({
      text: T(1, `[${T(2, "[A], [], table.cell(colspan: 2)[B]")}]`),
      losses: [],
    });
  });

  // T4: DS2-61 — however large the integer; DS2-40 is amended for the column span.
  test.each([1000, 1001, 4294967295, 4294967296])(
    "DS2-61: a column span of %p is written with 1000 columns at most",
    (n) => {
      const t = table(row(cell("A", cs(n))));
      expect(emitted(doc([t]))).toEqual({
        text: T(1000, "table.cell(colspan: 1000)[A]"),
        losses: n > 1000 ? [loss("colSpan", "table.colspan-size")] : [],
      });
    },
  );

  test("DS2-61: a row of three cells that each span 1000 is 3000 columns wide", () => {
    const t = table(row(cell("A", cs(1000)), cell("B", cs(1000)), cell("C", cs(1000))));
    expect(emitted(doc([t]))).toEqual({
      text: T(
        3000,
        "table.cell(colspan: 1000)[A], table.cell(colspan: 1000)[B], table.cell(colspan: 1000)[C]",
      ),
      losses: [],
    });
  });

  // T4: DS2-11, DS2-R25 (1) — String(1e21) is 1e+21, which is not plain digits:
  // the span is not written and counts as one column, as before.
  test("DS2-61, DS2-R25 (1): a column span of 1e21 has no plain-digit text, so it is left out as before (integer.decimal)", () => {
    const t = table(row(cell("A", cs(1e21)), cell("B")));
    expect(emitted(doc([t]))).toEqual({
      text: T(2, "[A], [B]"),
      losses: [loss("colSpan", "integer.decimal")],
    });
  });

  // T4: DS2-24, DS2-55 — the widths only when the first row gives one cell for each column.
  test("DS2-55: a full first row with widths writes the widths", () => {
    const t = table(
      row(
        cell("A", { cellStyle: { columnWidth: "1cm" } }),
        cell("B", { cellStyle: { columnWidth: "2cm" } }),
      ),
      row(cell("C")),
    );
    expect(emitted(doc([t]))).toEqual({
      text: "#table(\n  columns: (1cm, 2cm),\n  [A], [B], [C], []\n)",
      losses: [],
    });
  });

  test("DS2-55, DS2-56: a first row that is padded gives the count, and no loss for its width", () => {
    const t = table(
      row(cell("A", { cellStyle: { columnWidth: "1cm" } })),
      row(cell("B"), cell("C")),
    );
    expect(emitted(doc([t]))).toEqual({ text: T(2, "[A], [], [B], [C]"), losses: [] });
  });
});

// ============================================================
// The bound on a length and a font size (DS2-60)
// ============================================================

describe("modelToTypst — the bound on a length and a font size (DS2-60)", () => {
  // T4: DS2-60 — 31 digits before the point is a value its context cannot
  // carry; DS2-11 — it is left out and counts as absent, the rest written as
  // the construction says; DS2-R18 (3) — the loss names the row and the slot.
  const OVER = "1" + "0".repeat(30) + "in";
  const AT = "9".repeat(30) + "in";

  test("DS2-60: a page width over the bound is left out; the height is written", () => {
    expect(emitted(doc([], { width: OVER, height: "29.7cm" }))).toEqual({
      text: "#set page(height: 29.7cm)\n",
      losses: [{ where: "PageLayout", field: "width", rule: "length.number" }],
    });
  });

  test("DS2-60: a page width and height of 30 digits are written as handed", () => {
    expect(modelToTypst(doc([], { width: AT, height: AT }))).toBe(
      `#set page(width: ${AT}, height: ${AT})\n`,
    );
  });

  test("DS2-60: a margin over the bound is left out; the other margins are written", () => {
    expect(emitted(doc([], { marginTop: OVER, marginLeft: "2cm" }))).toEqual({
      text: "#set page(margin: (left: 2cm))\n",
      losses: [{ where: "PageLayout", field: "marginTop", rule: "length.number" }],
    });
  });

  test("DS2-60, DS2-11: #set page whose only value is over the bound is not written", () => {
    expect(emitted(doc([para("x")], { marginBottom: OVER }))).toEqual({
      text: "x",
      losses: [{ where: "PageLayout", field: "marginBottom", rule: "length.number" }],
    });
  });

  test("DS2-60, DS2-R22 (3): a column width over the bound is left out and its column gets 1fr", () => {
    const t = table(
      row(
        cell("A", { cellStyle: { columnWidth: OVER } }),
        cell("B", { cellStyle: { columnWidth: "2cm" } }),
      ),
    );
    expect(emitted(doc([t]))).toEqual({
      text: "#table(\n  columns: (1fr, 2cm),\n  [A], [B]\n)",
      losses: [{ where: "TableCellNode", field: "cellStyle.columnWidth", rule: "length.number" }],
    });
  });

  test("DS2-60, DS2-11: #text whose only argument, a size of 10^30, is left out writes its body only", () => {
    expect(emitted(doc([p({ text: "x", style: { fontSize: 1e30 } })]))).toEqual({
      text: "x",
      losses: [{ where: "TextSpan", field: "style.fontSize", rule: "font-size.number" }],
    });
  });

  test("DS2-60: a size of -10^30 is left out and the font is written", () => {
    const span: InlineNode = { text: "x", style: { fontSize: -1e30, fontFamily: "Serif" } };
    expect(emitted(doc([p(span)]))).toEqual({
      text: '#text(font: "Serif")[x]',
      losses: [{ where: "TextSpan", field: "style.fontSize", rule: "font-size.number" }],
    });
  });

  test("DS2-60: a size of 9.9e29 is written", () => {
    expect(inline({ text: "x", style: { fontSize: 9.9e29 } })).toBe("#text(size: 9.9e+29pt)[x]");
  });
});

// ============================================================
// Properties (CLAUDE.md: length work adds property tests)
// ============================================================

/** An ODF length in pt, mm, cm or in, with or without a leading - (the length writer's condition, DS2-51). */
const odfLength = fc
  .tuple(
    fc.boolean(),
    fc.nat({ max: 99999 }),
    fc.option(fc.array(fc.integer({ min: 0, max: 9 }), { minLength: 1, maxLength: 6 })),
    fc.constantFrom("pt", "mm", "cm", "in"),
  )
  .map(
    ([minus, int, frac, unit]) =>
      `${minus ? "-" : ""}${int}${frac === null ? "" : `.${frac.join("")}`}${unit}`,
  );

describe("modelToTypst — properties", () => {
  test("DS2-12, DS2-13, DS2-36: a page width, a margin and a column width in pt, mm, cm or in are written as handed", () => {
    fc.assert(
      fc.property(odfLength, (len) => {
        expect(modelToTypst(doc([], { width: len, marginLeft: len }))).toBe(
          `#set page(width: ${len}, margin: (left: ${len}))\n`,
        );
        const t = table(row(cell("x", { cellStyle: { columnWidth: len } })));
        expect(modelToTypst(doc([t]))).toBe(`#table(\n  columns: (${len}),\n  [x]\n)`);
      }),
    );
  });

  test("DS2-8: an image's width and height in pt, mm, cm or in are written in the placeholder as handed", () => {
    fc.assert(
      fc.property(odfLength, odfLength, (w, h) => {
        expect(inline({ kind: "image", data: "", name: "i", width: w, height: h })).toBe(
          `/* [image: i ${w} × ${h}] */`,
        );
      }),
    );
  });

  // T4: DS2-60 — a finite size below 10^30 without its sign is written; any
  // other is left out, and #text with no other argument writes its body only.
  // String(n) of a number of 10^21 or more in magnitude has an exponent, so the
  // test reads the bound from the text, exactly, with no float compare.
  test("font-size.number, DS2-13, DS2-60: a finite font size below 10^30 is written as its text followed by pt", () => {
    fc.assert(
      fc.property(fc.double({ noNaN: true, noDefaultInfinity: true }), (n) => {
        const exponent = /e\+([0-9]+)$/.exec(String(n));
        const over = exponent !== null && Number(exponent[1]) >= 30;
        expect(inline({ text: "x", style: { fontSize: n } })).toBe(
          over ? "x" : `#text(size: ${String(n)}pt)[x]`,
        );
      }),
    );
  });

  // T4: DS2-56 — each row is then written full, with an empty cell for each
  // column it leaves free.
  test("line 8.9, DS2-56: with no spans the column count is the length of the widest row, and each row is padded to it", () => {
    fc.assert(
      fc.property(
        fc
          .array(fc.nat({ max: 5 }), { minLength: 1, maxLength: 6 })
          .filter((ns) => Math.max(...ns) > 0),
        (lengths) => {
          const rows = lengths.map((n) => row(...Array.from({ length: n }, () => cell("x"))));
          const widest = Math.max(...lengths);
          const cells = lengths
            .flatMap((n) => Array.from({ length: widest }, (_, i) => (i < n ? "[x]" : "[]")))
            .join(", ");
          expect(modelToTypst(doc([table(...rows)]))).toBe(
            `#table(\n  columns: ${Math.max(...lengths)},\n  ${cells}\n)`,
          );
        },
      ),
    );
  });
});
