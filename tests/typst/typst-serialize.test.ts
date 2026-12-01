/**
 * The Typst write engine's serializer, src/odt/to-typst/typst/.
 *
 * T3: Typst's implementation at v0.15.1, as the rows of spec/typst-syntax.json
 * record it (canon FA-1). Every expected text below is derived by hand from the
 * row or the ruling its test name or comment cites.
 *
 * T4: DS2-1 — the serializer is the only code that turns the tree into text;
 * DS2-3, DS2-11, DS2-R18 (3) — every value left out is recorded as
 * { where, field, rule }, rule being the id of the row the value failed.
 */
import { describe, expect, it } from "@jest/globals";
import { serialize } from "../../src/odt/to-typst/typst/index.js";
import type {
  Block,
  Inline,
  ListItem,
  Slot,
  TableCell,
  TypstDocument,
} from "../../src/odt/to-typst/typst/index.js";

// ─── Building trees ────────────────────────────────────────────────────

const W = "test";
const at = <T>(value: T, field = "value"): Slot<T> => ({ value, where: W, field });
const t = (value: string): Inline => ({ kind: "text", value, where: W, field: "text" });
type In = Inline | string;
const ins = (xs: In[]): Inline[] => xs.map((x) => (typeof x === "string" ? t(x) : x));

const p = (...xs: In[]): Block => ({ kind: "paragraph", inlines: ins(xs) });
const aligned = (align: string, ...xs: In[]): Block => ({
  kind: "paragraph",
  wrap: { kind: "align", align: at(align, "textAlign") },
  inlines: ins(xs),
});
const justified = (...xs: In[]): Block => ({
  kind: "paragraph",
  wrap: { kind: "justify" },
  inlines: ins(xs),
});
const h = (depth: number, ...xs: In[]): Block => ({
  kind: "heading",
  depth: at(depth, "level"),
  inlines: ins(xs),
});
const item = (text: In | In[], children?: Block): ListItem => ({
  inlines: ins(Array.isArray(text) ? text : [text]),
  ...(children !== undefined && children.kind === "list" ? { children } : {}),
});
const list = (...items: (ListItem | string)[]): Block => ({
  kind: "list",
  ordered: false,
  items: items.map((i) => (typeof i === "string" ? item(i) : i)),
});
const enumList = (...items: (ListItem | string)[]): Block => ({
  kind: "list",
  ordered: true,
  items: items.map((i) => (typeof i === "string" ? item(i) : i)),
});
const cell = (...blocks: Block[]): TableCell => ({ blocks });
const section = (name: string | undefined, ...blocks: Block[]): Block => ({
  kind: "section",
  ...(name !== undefined ? { name: at(name, "name") } : {}),
  blocks,
});
const change = (call: "underline" | "strike", ...blocks: Block[]): Block => ({
  kind: "change",
  call,
  blocks,
});

const strong = (...xs: In[]): Inline => ({ kind: "style", name: "strong", body: ins(xs) });
const emph = (...xs: In[]): Inline => ({ kind: "style", name: "emph", body: ins(xs) });
const style = (name: "underline" | "strike" | "super" | "sub", ...xs: In[]): Inline => ({
  kind: "style",
  name,
  body: ins(xs),
});
const link = (target: string, ...xs: In[]): Inline => ({
  kind: "link",
  target: at(target, "href"),
  body: ins(xs),
});
const br: Inline = { kind: "linebreak" };
const fn = (...blocks: Block[]): Inline => ({ kind: "footnote", blocks });
const label = (name: string): Inline => ({ kind: "label", name: at(name, "name") });
const image = (name: string): Inline => ({ kind: "image", name: at(name, "name") });
// A wrapper whose only argument is left out (string.link-target: an empty
// target) and whose body is empty: a node that writes nothing (DS2-11, DS2-50).
const nothing: Inline = { kind: "link", target: at("", "href"), body: [] };

const doc = (...blocks: Block[]): TypstDocument => ({ blocks });
const text = (...blocks: Block[]): string => serialize(doc(...blocks)).text;

// ─── Joins ─────────────────────────────────────────────────────────────

describe("joins between blocks (typst-emitter-construction.md part 6; DS2-R19)", () => {
  // T3: lexer.rs:143-144 — a blank line is a paragraph break; T4: DS2-R19 (4) — no
  // newline at the end of the output.
  it("DS2-R19: two paragraphs are joined by a blank line, and the output ends with no newline", () => {
    expect(text(p("A"), p("B"))).toBe("A\n\nB");
  });

  // T4: DS2-R19 (3) — an empty block is joined like any other.
  it("DS2-R19: an empty paragraph between two paragraphs gives four newlines", () => {
    expect(text(p("A"), p(), p("B"))).toBe("A\n\n\n\nB");
  });

  it("DS2-R19: an empty document writes nothing", () => {
    expect(serialize(doc())).toEqual({ text: "", losses: [] });
  });

  // T4: DS2-4's form — an unknown block kind throws, naming the kind.
  it("DS2-4: a block of an unknown kind throws, naming the kind", () => {
    const bogus = { kind: "bogus" } as unknown as Block;
    expect(() => text(bogus)).toThrow(/bogus/);
  });
});

describe("#set page (DS2-R9, DS2-R15 (2), DS2-R19 (4))", () => {
  const page = {
    width: at("21cm", "width"),
    height: at("29.7cm", "height"),
    marginTop: at("2cm", "marginTop"),
    marginBottom: at("2cm", "marginBottom"),
    marginLeft: at("2.5cm", "marginLeft"),
    marginRight: at("2.5cm", "marginRight"),
  };

  // T4: DS2-R19 (4) — on one line, arguments joined by a comma and a space; DS2-R9 — the blank-line join when blocks follow.
  it("DS2-R9: #set page with a size and four margins, then the blank-line join and the blocks", () => {
    expect(serialize({ setPage: page, blocks: [p("X")] }).text).toBe(
      "#set page(width: 21cm, height: 29.7cm, margin: (top: 2cm, bottom: 2cm, left: 2.5cm, right: 2.5cm))\n\nX",
    );
  });

  // T4: DS2-R9, DS2-R15 (2) — one newline when no blocks follow.
  it("DS2-R9: #set page with no blocks after it is followed by one newline", () => {
    expect(serialize({ setPage: { width: at("21cm", "width") }, blocks: [] }).text).toBe(
      "#set page(width: 21cm)\n",
    );
  });

  // T4: DS2-18, DS2-51 — a margin in % names length.unit-suffix; the other arguments are written.
  it("DS2-51: a margin in % is left out and names length.unit-suffix; the rest is written", () => {
    const r = serialize({
      setPage: { width: at("21cm", "width"), marginTop: at("10%", "marginTop") },
      blocks: [p("X")],
    });
    expect(r.text).toBe("#set page(width: 21cm)\n\nX");
    expect(r.losses).toEqual([{ where: W, field: "marginTop", rule: "length.unit-suffix" }]);
  });

  // T4: DS2-11 — with every argument left out there is nothing to set, so no #set page is written.
  it("DS2-11: #set page whose only argument is left out is not written (length.number)", () => {
    const r = serialize({ setPage: { width: at("auto", "width") }, blocks: [p("X")] });
    expect(r.text).toBe("X");
    expect(r.losses).toEqual([{ where: W, field: "width", rule: "length.number" }]);
  });
});

describe("a length or a font size over the bound (DS2-60; length.number, font-size.number)", () => {
  // T4: DS2-60 — more than 30 digits before the point, or a size of 10^30 or
  // more, is left out and recorded (DS2-11); DS2-R18 (3) — the loss names the row.
  const OVER = "1" + "0".repeat(30) + "in";

  it("DS2-60: a page width and a margin over the bound are left out and recorded; the rest is written", () => {
    const r = serialize({
      setPage: {
        width: at(OVER, "width"),
        height: at("29.7cm", "height"),
        marginTop: at(OVER, "marginTop"),
        marginLeft: at("2cm", "marginLeft"),
      },
      blocks: [p("X")],
    });
    expect(r.text).toBe("#set page(height: 29.7cm, margin: (left: 2cm))\n\nX");
    expect(r.losses).toEqual([
      { where: W, field: "width", rule: "length.number" },
      { where: W, field: "marginTop", rule: "length.number" },
    ]);
  });

  it("DS2-60, DS2-R22 (3): a column width over the bound is left out and recorded; its column gets 1fr", () => {
    const r = serialize(
      doc({
        kind: "table",
        columns: at(2, "columns"),
        widths: [at(OVER, "columnWidth"), at("2cm", "columnWidth")],
        rows: [[cell(p("a")), cell(p("b"))]],
      }),
    );
    expect(r.text).toBe("#table(\n  columns: (1fr, 2cm),\n  [a], [b]\n)");
    expect(r.losses).toEqual([{ where: W, field: "columnWidth", rule: "length.number" }]);
  });

  it("DS2-60, DS2-11: a font size of 10^30 is left out and recorded; #text keeps its other argument", () => {
    const sized: Inline = {
      kind: "text-style",
      size: at(1e30, "fontSize"),
      font: at("Serif", "fontFamily"),
      body: ins(["x"]),
    };
    const r = serialize(doc(p(sized)));
    expect(r.text).toBe('#text(font: "Serif")[x]');
    expect(r.losses).toEqual([{ where: W, field: "fontSize", rule: "font-size.number" }]);
  });
});

// ─── The loss list ─────────────────────────────────────────────────────

describe("the loss list (DS2-3, DS2-11, DS2-R18 (3))", () => {
  it("DS2-R18: each value left out is recorded once, with where and field from the tree and the row it failed, in document order", () => {
    const r = serialize({
      blocks: [
        { kind: "heading", depth: { value: 0, where: "h1", field: "level" }, inlines: [t("A")] },
        {
          kind: "paragraph",
          inlines: [
            { kind: "link", target: { value: "", where: "span2", field: "href" }, body: [t("B")] },
            { kind: "text", value: "a\tb", where: "span3", field: "text" },
          ],
        },
      ],
    });
    expect(r.text).toBe("A\n\nBa b");
    expect(r.losses).toEqual([
      { where: "h1", field: "level", rule: "integer.not-positive" },
      { where: "span2", field: "href", rule: "string.link-target" },
      { where: "span3", field: "text", rule: "markup.tab" },
    ]);
  });
});

// ─── Line start and after an embedded expression ───────────────────────

describe("line start (typst-emitter-construction.md 5.8; markup.list-item-end)", () => {
  // T3: markup.dash — at line start, - followed by a space is a list marker.
  it("markup.dash: a paragraph's first - before a space is escaped", () => {
    expect(text(p("- x"))).toBe("\\- x");
  });

  it("markup.dash: after a section's line comment and its newline, - is at line start", () => {
    expect(text(section("S", p("- x")))).toBe("// Section: S\n\\- x");
  });

  // T3: parser.rs:782 — a content block's markup starts at line start.
  it("markup.dash: the start of an inline call's [ is a line start", () => {
    expect(text(p(strong("- x")))).toBe("#strong[\\- x]");
  });

  // T3: parser.rs:171-178 — a heading's markup is not at line start; a marker there is text.
  it("markup.dash: right after a heading's = and its space is not a line start", () => {
    expect(text(h(1, "- x"))).toBe("= - x");
  });

  // T3: parser.rs:181-188 — a list item's body starts at line start.
  it("markup.dash: right after a list marker is a line start", () => {
    expect(text(list("- x"))).toBe("- \\- x");
  });

  // T3: kind.rs:369-378 — a comment is trivia and keeps the line start (typst-emitter-construction.md 5.8).
  it("markup.dash: a block comment at a paragraph's start keeps the line start", () => {
    expect(text(p(image("x"), "- y"))).toBe("/* [image: x] */\\- y");
  });

  // T3: parser.rs:106-112 — a label is a token, so what follows is not at line start.
  it("markup.dash: after a label the line start is over", () => {
    expect(text(p(label("l"), "- y"))).toBe("<l>- y");
  });

  // T4: DS2-R11 — = at line start is escaped whatever follows.
  it("DS2-R11: = at a paragraph's start is escaped whatever follows", () => {
    expect(text(p("=x"))).toBe("\\=x");
  });
});

describe("a line start after a plain space (DS2-R26; markup.dash, markup.plus, markup.equals, markup.slash, markup.dot)", () => {
  // T4: DS2-R26 — the line start of a call's [ (parser.rs:782) is kept over a
  // plain space, which is trivia, so the marker after it is escaped as its row
  // says. DS2-50: in mid-paragraph the space is plain, since its neighbours
  // past the call's bracket are text.
  const MARKERS: [string, string][] = [
    [" - b", " \\- b"], // markup.dash
    [" + b", " \\+ b"], // markup.plus
    [" = b", " \\= b"], // markup.equals
    [" / b", " \\/ b"], // markup.slash
    [" 1. b", " 1\\. b"], // markup.dot
    [" / a: b", " \\/ a: b"], // markup.slash, a term item's form
  ];

  it.each(MARKERS)("DS2-R26: #strong[ with the body %j is written %j inside it", (v, w) => {
    expect(text(p("a", strong(v), "c"))).toBe(`a#strong[${w}]c`);
  });

  it.each(MARKERS)("DS2-R26: #emph[ with the body %j is written %j inside it", (v, w) => {
    expect(text(p("a", emph(v), "c"))).toBe(`a#emph[${w}]c`);
  });

  it.each(MARKERS)("DS2-R26: #link(…)[ with the body %j is written %j inside it", (v, w) => {
    expect(text(p("a", link("u", v), "c"))).toBe(`a#link("u")[${w}]c`);
  });

  it.each(MARKERS)("DS2-R26: a call nested in a call, the body %j written %j", (v, w) => {
    expect(text(p("a", strong(emph(v)), "c"))).toBe(`a#strong[#emph[${w}]]c`);
  });

  it("DS2-R26: inside a heading, a call's body that starts with a space and - is escaped", () => {
    expect(text(h(1, "a", emph(" - b")))).toBe("= a#emph[ \\- b]");
  });

  // T3: kind.rs:369-378 — a comment is trivia too, on either side of the space.
  it("DS2-R26: a comment between the [ and the space keeps the line start", () => {
    expect(text(p("a", strong(image("i"), " - b")))).toBe("a#strong[/* [image: i] */ \\- b]");
  });

  it("DS2-R26: a comment between the space and the marker keeps the line start", () => {
    expect(text(p("a", strong(" ", image("i"), "- b")))).toBe("a#strong[ /* [image: i] */\\- b]");
  });

  // T4: DS2-R26 — what does not change.
  it("DS2-R26: a marker after a space in the middle of plain text is written as it is", () => {
    expect(text(p("a - b"))).toBe("a - b");
  });

  // T4: DS2-50 — a space at the start of these is a string, an expression,
  // which ends the line start, so the marker after it is text.
  it.each<[string, Block, string]>([
    ["a paragraph", p(" - b"), '#" "- b'],
    ["a heading", h(1, " - b"), '= #" "- b'],
    ["a list item", list(" - b"), '- #" "- b'],
    ["a footnote", p("x", fn(p(" - b"))), 'x#footnote[#" "- b]'],
  ])(
    "DS2-R26, DS2-50: a space at the start of %s is still a string, and the - after it is text",
    (_, b, w) => {
      expect(text(b)).toBe(w);
    },
  );

  it("DS2-R26, DS2-50: a space at the start of a table cell is still a string, and the - after it is text", () => {
    const b: Block = { kind: "table", columns: at(1, "columns"), rows: [[cell(p(" - b"))]] };
    expect(text(b)).toBe('#table(\n  columns: 1,\n  [#" "- b]\n)');
  });
});

describe("a line start's digits and . across a node that writes nothing (DS2-68; markup.dot)", () => {
  // T3: markup.dot — at a line start, after plain spaces, ASCII digits whose
  // value a u64 holds, then ., then white space or the end, are one enum
  // marker (lexer.rs:518, :564-573). T4: DS2-68 — the . is escaped when the
  // line as written so far is those digits, whatever nodes they came from: a
  // node that writes nothing puts nothing between them in the text.
  const emptyLabel = label(""); // label.empty-name
  const red = (kind: "highlight" | "text-style", ...xs: In[]): Inline =>
    kind === "highlight"
      ? { kind, fill: at("red", "highlightColor"), body: ins(xs) }
      : { kind, fill: at("red", "fontColor"), body: ins(xs) }; // string.rgb-hex

  it.each<[string, Block, string]>([
    ["a label with an empty name between", p("1", emptyLabel, ". x"), "label.empty-name"],
    ["a link whose target is left out around the 1", p(link("", "1"), ". x"), "string.link-target"],
    [
      "a link whose target is left out around the . x",
      p("1", link("", ". x")),
      "string.link-target",
    ],
    [
      "a highlight whose fill is left out around the 1",
      p(red("highlight", "1"), ". x"),
      "string.rgb-hex",
    ],
    [
      "a #text whose only argument is left out around the 1",
      p(red("text-style", "1"), ". x"),
      "string.rgb-hex",
    ],
    // T4: DS2-R33 (1) — an empty text inside a wrapper that is left out writes nothing.
    [
      "an empty text in a link whose target is left out",
      p("1", link("", ""), ". x"),
      "string.link-target",
    ],
    [
      "an empty text in a #text whose only argument is left out",
      p("1", red("text-style", ""), ". x"),
      "string.rgb-hex",
    ],
  ])("DS2-68: 1, %s, then . x is written 1\\. x", (_, b, rule) => {
    const r = serialize(doc(b));
    expect(r.text).toBe("1\\. x");
    expect(r.losses.map((l) => l.rule)).toEqual([rule]);
  });

  it.each<[string, string, In[]]>([
    ["1, a node that writes nothing, 2. x", "12\\. x", ["1", nothing, "2. x"]],
    ["12, a node that writes nothing, . x", "12\\. x", ["12", nothing, ". x"]],
    ["1, a node that writes nothing, . at the end", "1\\.", ["1", nothing, "."]],
    ["1, two nodes that write nothing, . x", "1\\. x", ["1", emptyLabel, nothing, ". x"]],
    ["1, 2 in a wrapper that is left out, . x", "12\\. x", ["1", link("", "2"), ". x"]],
  ])("DS2-68: %s is written %j", (_, w, xs) => {
    expect(text(p(...xs))).toBe(w);
  });

  // T4: DS2-68 — the control: with nothing left out the text is one stretch.
  it("DS2-68: the control, 1. x with nothing left out, is written 1\\. x", () => {
    expect(text(p("1", ". x"))).toBe("1\\. x");
  });

  // T4: DS2-R26 — plain spaces before the digits keep the line start.
  it("DS2-68, DS2-R26: a call's [, a plain space, 1, a node that writes nothing, . x", () => {
    expect(text(p("a", strong(" 1", nothing, ". x"), "c"))).toBe("a#strong[ 1\\. x]c");
  });

  it("DS2-68: inside a list item", () => {
    expect(text(list(item(["1", emptyLabel, ". x"])))).toBe("- 1\\. x");
  });

  it("DS2-68: inside a table cell", () => {
    const b: Block = {
      kind: "table",
      columns: at(1, "columns"),
      rows: [[cell(p("1", emptyLabel, ". x"))]],
    };
    expect(text(b)).toBe("#table(\n  columns: 1,\n  [1\\. x]\n)");
  });

  // T3: markup.dot — what is not an enum marker stays as it is written.
  it.each<[string, string, In[]]>([
    ["not at a line start", "a1. x", ["a1", nothing, ". x"]],
    ["a letter between the digits and the .", "1a. x", ["1", nothing, "a. x"]],
    ["no white space after the .", "1.x", ["1", nothing, ".x"]],
    [
      "digits a u64 does not hold (lexer.rs:568)",
      "18446744073709551616. x",
      ["18446744073709551616", nothing, ". x"],
    ],
  ])("DS2-68: %s, nothing is escaped: %j", (_, w, xs) => {
    expect(text(p(...xs))).toBe(w);
  });

  it("DS2-68: the largest u64 is an enum marker's number, so its . is escaped", () => {
    expect(text(p("18446744073709551615", nothing, ". x"))).toBe("18446744073709551615\\. x");
  });

  // T3: kind.rs:369-378 — a comment is written, and the lexer starts a new
  // token after it: the digits before it are not part of the marker.
  it("DS2-68: a comment between the 1 and the . ends the digits, so the . is text", () => {
    expect(text(p("1", image("i"), ". x"))).toBe("1/* [image: i] */. x");
  });

  it("DS2-68, DS2-R26: a comment at the line start, then 1, a node that writes nothing, . x", () => {
    expect(text(p(image("i"), "1", nothing, ". x"))).toBe("/* [image: i] */1\\. x");
  });
});

describe("a U+FEFF that opens the output (DS2-71; markup.file-start)", () => {
  // T3: markup.file-start — Typst takes a U+FEFF that opens a file's text off
  // before the source is made (typst-kit files.rs:209-223). T4: DS2-71 — the
  // output's first character is written as the escape \u{feff}
  // (markup.backslash); any other U+FEFF is written as it is.
  it.each<[string, Block[], string]>([
    ["U+FEFF alone", [p("\ufeff")], "\\u{feff}"],
    ["U+FEFF then a", [p("\ufeffa")], "\\u{feff}a"],
    ["two U+FEFF", [p("\ufeff\ufeff")], "\\u{feff}\ufeff"],
    ["a second U+FEFF later in the first text", [p("\ufeffa\ufeff")], "\\u{feff}a\ufeff"],
    ["U+FEFF after a node that writes nothing", [p(nothing, "\ufeffa")], "\\u{feff}a"],
    ["U+FEFF then - x", [p("\ufeff- x")], "\\u{feff}- x"],
    // T4: DS2-22 \u2014 a depth the integer writer leaves out writes a paragraph.
    ["U+FEFF in a heading written as a paragraph", [h(0, "\ufeffa")], "\\u{feff}a"],
  ])("DS2-71: %s, opening the output, is written with the escape", (_, blocks, w) => {
    expect(text(...blocks)).toBe(w);
  });

  // T4: DS2-71 — anything written first makes the U+FEFF not the first character.
  it.each<[string, Block[], string]>([
    ["a heading's marker", [h(1, "\ufeffa")], "= \ufeffa"],
    ["a list item's marker", [list("\ufeffa")], "- \ufeffa"],
    [
      "a table call",
      [{ kind: "table", columns: at(1, "columns"), rows: [[cell(p("\ufeffa"))]] }],
      "#table(\n  columns: 1,\n  [\ufeffa]\n)",
    ],
    ["an #align call", [aligned("left", "\ufeffa")], "#align(left)[\ufeffa]"],
    ["a first paragraph", [p("x"), p("\ufeffa")], "x\n\n\ufeffa"],
    ["an image's block comment", [p(image("i"), "\ufeff")], "/* [image: i] */\ufeff"],
    ["a label", [p(label("l"), "\ufeff")], "<l>\ufeff"],
    ["a section's line comment", [section("S", p("\ufeff"))], "// Section: S\n\ufeff"],
    ["a string written for a leading space", [p(" \ufeff")], '#" "\ufeff'],
  ])("DS2-71: after %s, U+FEFF is written as it is", (_, blocks, w) => {
    expect(text(...blocks)).toBe(w);
  });

  it("DS2-71: after the page rule, U+FEFF is written as it is", () => {
    const r = serialize({ setPage: { width: at("10cm", "width") }, blocks: [p("\ufeffa")] });
    expect(r.text).toBe("#set page(width: 10cm)\n\n\ufeffa");
  });
});

describe("after an embedded expression (DS2-20, markup.after-expression)", () => {
  // T4: DS2-20 — typst-emitter-construction.md 9.1's example with strong in place of underline.
  it("DS2-20: a . right after a call's ] is escaped", () => {
    expect(text(p(strong("u"), ".at(1)"))).toBe("#strong[u]\\.at(1)");
  });

  // T4: DS2-R6 — \( and \; get cases of their own.
  it("DS2-R6: a ( right after a call's ] is escaped", () => {
    expect(text(p(strong("u"), "(x)"))).toBe("#strong[u]\\(x)");
  });

  it("DS2-R6: a ; right after a call's ] is escaped", () => {
    expect(text(p(strong("u"), ";x"))).toBe("#strong[u]\\;x");
  });

  // T4: DS2-17 — the rule applies after a string written for spaces.
  it("DS2-20: a ( right after a string space is escaped", () => {
    expect(text(p(" (x"))).toBe('#" "\\(x');
  });

  it("DS2-20: a . right after a page counter is escaped", () => {
    expect(text(p({ kind: "page-counter", form: "current" }, ". x"))).toBe(
      "#context counter(page).display()\\. x",
    );
  });

  // T3: parser.rs:627-645 — only what is directly after continues the expression.
  it("DS2-20: after a comment that follows the call, ( is not directly after it and is not escaped", () => {
    expect(text(p(strong("u"), image("x"), "(y"))).toBe("#strong[u]/* [image: x] */(y");
  });
});

// ─── Inline nodes ──────────────────────────────────────────────────────

describe("inline calls and their arguments (typst-emitter-construction.md part 4; DS2-7; DS2-11)", () => {
  it("DS2-7: strong and emph in function form; underline, strike, super, sub", () => {
    expect(
      text(
        p(
          strong("a"),
          emph("b"),
          style("underline", "c"),
          style("strike", "d"),
          style("super", "e"),
          style("sub", "f"),
        ),
      ),
    ).toBe("#strong[a]#emph[b]#underline[c]#strike[d]#super[e]#sub[f]");
  });

  it("string.end-and-escape: a link's target is a string, its \\ and \" escaped", () => {
    expect(text(p(link('a"b\\', "t")))).toBe('#link("a\\"b\\\\")[t]');
  });

  it("DS2-11: a link whose target is left out (string.link-target) writes its body only", () => {
    const r = serialize(doc(p("a", link("", "t"), "b")));
    expect(r.text).toBe("atb");
    expect(r.losses).toEqual([{ where: W, field: "href", rule: "string.link-target" }]);
  });

  it("string.rgb-hex, font-size.number: #text with fill, size and font", () => {
    const span: Inline = {
      kind: "text-style",
      fill: at("#0000ff", "fontColor"),
      size: at(12, "fontSize"),
      font: at("Arial", "fontFamily"),
      body: [t("x")],
    };
    expect(text(p(span))).toBe('#text(fill: rgb("#0000ff"), size: 12pt, font: "Arial")[x]');
  });

  it("DS2-11: #text drops the argument rgb refuses (string.rgb-hex) and keeps the rest", () => {
    const span: Inline = {
      kind: "text-style",
      fill: at("red", "fontColor"),
      size: at(12, "fontSize"),
      body: [t("x")],
    };
    const r = serialize(doc(p(span)));
    expect(r.text).toBe("#text(size: 12pt)[x]");
    expect(r.losses).toEqual([{ where: W, field: "fontColor", rule: "string.rgb-hex" }]);
  });

  it("DS2-11: #text whose only argument is left out (font-size.not-a-number) writes its body only", () => {
    const span: Inline = { kind: "text-style", size: at(Infinity, "fontSize"), body: [t("x")] };
    const r = serialize(doc(p(span)));
    expect(r.text).toBe("x");
    expect(r.losses).toEqual([{ where: W, field: "fontSize", rule: "font-size.not-a-number" }]);
  });

  it("string.rgb-hex: #highlight with a fill", () => {
    const span: Inline = {
      kind: "highlight",
      fill: at("#ffff00", "highlightColor"),
      body: [t("x")],
    };
    expect(text(p(span))).toBe('#highlight(fill: rgb("#ffff00"))[x]');
  });

  // T4: typst-emitter-construction.md line 8.5 — a line break is \ followed by a space (lexer.rs:542-543).
  it("typst-emitter-construction.md 8.5: a line break is written \\ and a space", () => {
    expect(text(p("a", br, "b"))).toBe("a\\ b");
  });

  // T4: typst-emitter-construction.md lines 8.1, 8.2.
  it("typst-emitter-construction.md 8.1, 8.2: the two page counters", () => {
    expect(
      text(
        p({ kind: "page-counter", form: "current" }, "/", { kind: "page-counter", form: "final" }),
      ),
    ).toBe("#context counter(page).display()/#context counter(page).final().first()");
  });

  it("typst-emitter-construction.md part 4: a footnote holds blocks, joined as blocks are", () => {
    expect(text(p("a", fn(p("x"), p("y")), "b"))).toBe("a#footnote[x\n\ny]b");
  });
});

describe("labels (DS2-21; label.literal, label.empty-name)", () => {
  it("DS2-21: an ASCII name is written <name>", () => {
    expect(text(p("a", label("intro")))).toBe("a<intro>");
  });

  it('DS2-21: any other name is written #label("…")', () => {
    expect(text(p("a", label("Bookmark 1")))).toBe('a#label("Bookmark 1")');
  });

  it("DS2-11: an empty name is left out (label.empty-name)", () => {
    const r = serialize(doc(p("a", label(""))));
    expect(r.text).toBe("a");
    expect(r.losses).toEqual([{ where: W, field: "name", rule: "label.empty-name" }]);
  });
});

describe("the image placeholder (DS2-8; block-comment.delimiters)", () => {
  const img = (v: { name?: string; title?: string; width?: string; height?: string }): Inline => ({
    kind: "image",
    ...(v.name !== undefined ? { name: at(v.name, "name") } : {}),
    ...(v.title !== undefined ? { title: at(v.title, "title") } : {}),
    ...(v.width !== undefined ? { width: at(v.width, "width") } : {}),
    ...(v.height !== undefined ? { height: at(v.height, "height") } : {}),
  });

  it("DS2-8: name and size, as the published guide shows the placeholder", () => {
    expect(text(p(img({ name: "photo", width: "17cm", height: "5.74cm" })))).toBe(
      "/* [image: photo 17cm × 5.74cm] */",
    );
  });

  it("DS2-8, DS2-11: a name holding */ is left out and the title is used", () => {
    const r = serialize(doc(p(img({ name: "x*/y", title: "T" }))));
    expect(r.text).toBe("/* [image: T] */");
    expect(r.losses).toEqual([{ where: W, field: "name", rule: "block-comment.delimiters" }]);
  });

  it("DS2-8, DS2-11: with name and title left out the placeholder says image", () => {
    const r = serialize(doc(p(img({ name: "a/*", title: "b*/" }))));
    expect(r.text).toBe("/* [image: image] */");
    expect(r.losses.map((l) => l.field)).toEqual(["name", "title"]);
  });

  it("DS2-11: a size left out counts as absent, so no size is written", () => {
    const r = serialize(doc(p(img({ name: "n", width: "1*/", height: "2cm" }))));
    expect(r.text).toBe("/* [image: n] */");
    expect(r.losses).toEqual([{ where: W, field: "width", rule: "block-comment.delimiters" }]);
  });
});

describe("alignment (typst-emitter-construction.md line 8.3, 8.13; identifier.alignment, identifier.other)", () => {
  it("identifier.alignment: #align with one of the five words", () => {
    expect(text(aligned("center", "x"))).toBe("#align(center)[x]");
  });

  it("typst-emitter-construction.md 8.3: a justified paragraph is #par(justify: true)", () => {
    expect(text(justified("x"))).toBe("#par(justify: true)[x]");
  });

  it("typst-emitter-construction.md 8.13: a word outside the five is left out (identifier.other) and the paragraph has no wrapper", () => {
    const r = serialize(doc(aligned("justify", "x")));
    expect(r.text).toBe("x");
    expect(r.losses).toEqual([{ where: W, field: "textAlign", rule: "identifier.other" }]);
  });
});

describe("tracked changes (typst-emitter-construction.md part 4)", () => {
  it("typst-emitter-construction.md part 4: insertion and deletion wrap their blocks", () => {
    expect(text(change("underline", p("A"), p("B")), change("strike", p("C")))).toBe(
      "#underline[A\n\nB]\n\n#strike[C]",
    );
  });
});

// ─── Headings ──────────────────────────────────────────────────────────

describe("headings (DS2-22, DS2-41, DS2-52, DS2-R15 (1))", () => {
  it("DS2-41: depth 1 and depth 6 in marker form", () => {
    expect(text(h(1, "A"), h(6, "B"))).toBe("= A\n\n====== B");
  });

  it("DS2-41: depth 7 is written #heading(depth: 7)", () => {
    expect(text(h(7, "A"))).toBe("#heading(depth: 7)[A]");
  });

  it("DS2-22, DS2-52: a <name> label directly in the body gives function form", () => {
    expect(text(h(1, "A", label("intro")))).toBe("#heading(depth: 1)[A<intro>]");
  });

  it('DS2-52: a label written #label("…") leaves the heading in marker form', () => {
    expect(text(h(1, "A", label("Bookmark 1"), " b"))).toBe('= A#label("Bookmark 1") b');
  });

  it("DS2-R15 (1): a <name> label inside a footnote inside the heading does not count", () => {
    expect(text(h(1, "A", fn(p("B", label("x")))))).toBe("= A#footnote[B<x>]");
  });

  it("DS2-22: a depth the integer writer cannot carry (integer.not-positive) writes a paragraph", () => {
    const r = serialize(doc(h(0, "A")));
    expect(r.text).toBe("A");
    expect(r.losses).toEqual([{ where: W, field: "level", rule: "integer.not-positive" }]);
  });

  it("DS2-22, DS2-40: a depth above 2^32 − 1 (integer.too-large) writes a paragraph", () => {
    const r = serialize(doc(h(2 ** 32, "A")));
    expect(r.text).toBe("A");
    expect(r.losses).toEqual([{ where: W, field: "level", rule: "integer.too-large" }]);
  });
});

// ─── Sections and line comments ────────────────────────────────────────

describe("sections (DS2-8, DS2-49, DS2-R3, DS2-R15 (2), DS2-R19 (2))", () => {
  it("DS2-49: a section with one paragraph: the comment, one newline, the paragraph", () => {
    expect(text(section("S", p("A")))).toBe("// Section: S\nA");
  });

  it("DS2-49: a section with two blocks, joined to each other by the blank line", () => {
    expect(text(section("S", p("A"), p("B")))).toBe("// Section: S\nA\n\nB");
  });

  it("DS2-49: a block, then a section: the comment is joined to the block before it by the blank line", () => {
    expect(text(p("Z"), section("S", p("A")))).toBe("Z\n\n// Section: S\nA");
  });

  it("DS2-R19 (2): a section with no blocks, then a block: the comment, three newlines, the block", () => {
    expect(text(section("S"), p("Z"))).toBe("// Section: S\n\n\nZ");
  });

  it("DS2-R3, DS2-R15 (2): a line comment that is the last thing written has no newline after it", () => {
    expect(text(p("Z"), section("S"))).toBe("Z\n\n// Section: S");
  });

  it("DS2-R3: a line comment that is the last thing inside a bracket is followed by a newline before the ]", () => {
    expect(text(p("a", fn(section("S")), "b"))).toBe("a#footnote[// Section: S\n]b");
  });

  it("DS2-8: a section with no name is // Section", () => {
    expect(text(section(undefined, p("A")))).toBe("// Section\nA");
  });

  it("DS2-8: a name holding a newline character is left out (newline.chars) and the header is // Section", () => {
    const r = serialize(doc(section("a b", p("A"))));
    expect(r.text).toBe("// Section\nA");
    expect(r.losses).toEqual([{ where: W, field: "name", rule: "newline.chars" }]);
  });
});

// ─── Newlines inside inline containers (DS2-R8, DS2-R13, DS2-R14) ─────────────────

describe("newlines inside a heading (DS2-R8, DS2-R13, DS2-R14)", () => {
  it("DS2-R13: a block comment whose value holds a newline is written as it is, inside a heading", () => {
    expect(text(h(1, "a", image("x\ny"), "b"))).toBe("= a/* [image: x\ny] */b");
  });

  it("DS2-R13: a link target holding a newline is written as it is, inside a heading", () => {
    expect(text(h(1, "a", link("x\ny", "c")))).toBe('= a#link("x\ny")[c]');
  });

  it("DS2-R14: a footnote holding a list inside a heading: the footnote's blocks are written as anywhere", () => {
    expect(text(h(1, "a", fn(list("x", "y"))))).toBe("= a#footnote[\n- x\n- y]");
  });
});

// ─── Tables ────────────────────────────────────────────────────────────

describe("tables (typst-emitter-construction.md lines 8.8 to 8.10; DS2-R19 (4))", () => {
  const table = (columns: number, rows: TableCell[][], widths?: (string | undefined)[]): Block => ({
    kind: "table",
    columns: at(columns, "columns"),
    ...(widths !== undefined
      ? { widths: widths.map((w) => (w === undefined ? undefined : at(w, "columnWidth"))) }
      : {}),
    rows,
  });

  it("DS2-R19 (4): the table call on several lines, cells joined by a comma and a space", () => {
    expect(
      text(
        table(2, [
          [cell(p("a")), cell(p("b"))],
          [cell(p("c")), cell(p("d"))],
        ]),
      ),
    ).toBe("#table(\n  columns: 2,\n  [a], [b], [c], [d]\n)");
  });

  it("length.table-column: a width tuple, with the fixed 1fr for a column with no width", () => {
    expect(text(table(2, [[cell(p("a")), cell(p("b"))]], ["2cm", undefined]))).toBe(
      "#table(\n  columns: (2cm, 1fr),\n  [a], [b]\n)",
    );
  });

  it("DS2-11: widths that are all left out count as absent, so the count is written", () => {
    const r = serialize(doc(table(2, [[cell(p("a")), cell(p("b"))]], ["5em", "auto"])));
    expect(r.text).toBe("#table(\n  columns: 2,\n  [a], [b]\n)");
    expect(r.losses).toEqual([
      { where: W, field: "columnWidth", rule: "length.unit-suffix" },
      { where: W, field: "columnWidth", rule: "length.number" },
    ]);
  });

  it("typst-emitter-construction.md 8.8: a merged cell is table.cell(colspan: …, rowspan: …)", () => {
    const merged: TableCell = {
      colspan: at(2, "colSpan"),
      rowspan: at(3, "rowSpan"),
      blocks: [p("a")],
    };
    expect(
      text(table(2, [[merged], [], [], [{ colspan: at(2, "colSpan"), blocks: [p("b")] }]])),
    ).toBe(
      "#table(\n  columns: 2,\n  table.cell(colspan: 2, rowspan: 3)[a], table.cell(colspan: 2)[b]\n)",
    );
  });

  it("DS2-11: a span left out (integer.not-positive) is not written, and the cell is", () => {
    const r = serialize(doc(table(1, [[{ colspan: at(0, "colSpan"), blocks: [p("a")] }]])));
    expect(r.text).toBe("#table(\n  columns: 1,\n  [a]\n)");
    expect(r.losses).toEqual([{ where: W, field: "colSpan", rule: "integer.not-positive" }]);
  });

  it("DS2-11: a column count left out (integer.not-positive) is not written", () => {
    const r = serialize(doc(table(0, [[cell(p("a"))]])));
    expect(r.text).toBe("#table(\n  [a]\n)");
    expect(r.losses).toEqual([{ where: W, field: "columns", rule: "integer.not-positive" }]);
  });

  // ─── Placement (DS2-56, DS2-57, DS2-61) ──────────────────────────────
  //
  // T3: table.cell-order — cells go in order into the next free position; a
  // position a row span from above holds is not free. T4: DS2-56 — a row is
  // written full; DS2-57 — a span that does not fit is cut, and recorded;
  // DS2-61 — a column span above 1000 is written 1000, and recorded.
  const A = (blocks: Block, spans: { colspan?: number; rowspan?: number } = {}): TableCell => ({
    ...(spans.colspan !== undefined ? { colspan: at(spans.colspan, "colSpan") } : {}),
    ...(spans.rowspan !== undefined ? { rowspan: at(spans.rowspan, "rowSpan") } : {}),
    blocks: [blocks],
  });
  const c = (s: string, spans?: { colspan?: number; rowspan?: number }): TableCell =>
    A(p(s), spans);

  it("DS2-56: a short row is followed by an empty cell for each column it leaves free; no loss", () => {
    const r = serialize(doc(table(2, [[c("a")], [c("b"), c("c")]])));
    expect(r.text).toBe("#table(\n  columns: 2,\n  [a], [], [b], [c]\n)");
    expect(r.losses).toEqual([]);
  });

  it("DS2-56: every row short of the count is padded", () => {
    expect(text(table(3, [[c("a")], [c("b")]]))).toBe(
      "#table(\n  columns: 3,\n  [a], [], [], [b], [], []\n)",
    );
  });

  it("DS2-56: a row with no cells is all empty cells", () => {
    expect(text(table(2, [[c("a"), c("b")], []]))).toBe(
      "#table(\n  columns: 2,\n  [a], [b], [], []\n)",
    );
  });

  // T3: table.cell-order — Typst skips a position a row span holds, so a row
  // short only by such a position is full.
  it("DS2-56: a row short only by a column held from above gets no empty cell", () => {
    expect(text(table(2, [[c("A", { rowspan: 2 }), c("B")], [c("C")]]))).toBe(
      "#table(\n  columns: 2,\n  table.cell(rowspan: 2)[A], [B], [C]\n)",
    );
  });

  it("DS2-56: a row short beyond a held column gets an empty cell for the free one", () => {
    expect(
      text(
        table(3, [[c("A", { rowspan: 2 }), c("B"), c("C")], [c("D")], [c("E"), c("F"), c("G")]]),
      ),
    ).toBe(
      "#table(\n  columns: 3,\n  table.cell(rowspan: 2)[A], [B], [C], [D], [], [E], [F], [G]\n)",
    );
  });

  it("DS2-56: with widths written, the row is padded to the widths' count", () => {
    expect(text(table(2, [[c("a")], [c("b"), c("c")]], ["1cm", "2cm"]))).toBe(
      "#table(\n  columns: (1cm, 2cm),\n  [a], [], [b], [c]\n)",
    );
  });

  // T4: DS2-11 — a count left out counts as absent: there is no count to place against.
  it("DS2-11: with the count left out, no row is padded", () => {
    const r = serialize(doc(table(0, [[c("a")], [c("b"), c("c")]])));
    expect(r.text).toBe("#table(\n  [a], [b], [c]\n)");
    expect(r.losses).toEqual([{ where: W, field: "columns", rule: "integer.not-positive" }]);
  });

  // T3: table.span-over-cell. T4: DS2-57, typst-emitter-construction.md line 8.8 — cut to the
  // free run, and a span of 1 is not written.
  it("DS2-57: a column span across a held column is cut to the free run and recorded (table.span-over-cell)", () => {
    const r = serialize(
      doc(table(3, [[c("A"), c("B", { rowspan: 2 }), c("C")], [c("D", { colspan: 2 })]])),
    );
    expect(r.text).toBe(
      "#table(\n  columns: 3,\n  [A], table.cell(rowspan: 2)[B], [C], [D], []\n)",
    );
    expect(r.losses).toEqual([{ where: W, field: "colSpan", rule: "table.span-over-cell" }]);
  });

  it("DS2-57: a column span cut over a held column keeps the columns before it", () => {
    const r = serialize(
      doc(
        table(4, [
          [c("A"), c("B"), c("C", { rowspan: 2 }), c("X")],
          [c("D", { colspan: 3 }), c("E")],
        ]),
      ),
    );
    expect(r.text).toBe(
      "#table(\n  columns: 4,\n  [A], [B], table.cell(rowspan: 2)[C], [X], table.cell(colspan: 2)[D], [E]\n)",
    );
    expect(r.losses).toEqual([{ where: W, field: "colSpan", rule: "table.span-over-cell" }]);
  });

  // T3: table.span-over-cell — the first position the span would cover that
  // holds an entry ends it: here column 1, held by Y; column 2 is held by Q.
  it("DS2-57: a column span is cut at the nearer of two held columns (table.span-over-cell)", () => {
    const r = serialize(
      doc(
        table(3, [
          [c("X"), c("Y", { rowspan: 3 }), c("Z")],
          [c("P"), c("Q", { rowspan: 2 })],
          [c("R", { colspan: 3 })],
        ]),
      ),
    );
    expect(r.text).toBe(
      "#table(\n  columns: 3,\n  [X], table.cell(rowspan: 3)[Y], [Z], [P], table.cell(rowspan: 2)[Q], [R]\n)",
    );
    expect(r.losses).toEqual([{ where: W, field: "colSpan", rule: "table.span-over-cell" }]);
  });

  // T3: table.span-past-columns. A column held from above splits the row, so
  // the second cell starts after it and its span runs past the row's end.
  it("DS2-57: a column span past the row's end, the row split by a held column, is cut and recorded (table.span-past-columns)", () => {
    const r = serialize(
      doc(
        table(3, [
          [c("A"), c("B", { rowspan: 2 }), c("C")],
          [c("D"), c("E", { colspan: 2 })],
        ]),
      ),
    );
    expect(r.text).toBe(
      "#table(\n  columns: 3,\n  [A], table.cell(rowspan: 2)[B], [C], [D], [E]\n)",
    );
    expect(r.losses).toEqual([{ where: W, field: "colSpan", rule: "table.span-past-columns" }]);
  });

  // T3: table.rowspan-rows. T4: DS2-57.
  it("DS2-57: a row span past the last row is cut to the rows left and recorded (table.rowspan-rows)", () => {
    const r = serialize(doc(table(2, [[c("A", { rowspan: 3 }), c("B")], [c("C")]])));
    expect(r.text).toBe("#table(\n  columns: 2,\n  table.cell(rowspan: 2)[A], [B], [C]\n)");
    expect(r.losses).toEqual([{ where: W, field: "rowSpan", rule: "table.rowspan-rows" }]);
  });

  it("DS2-57: a row span of the whole table is written as handed", () => {
    const r = serialize(doc(table(2, [[c("A", { rowspan: 2 }), c("B")], [c("C")]])));
    expect(r.losses).toEqual([]);
  });

  it("DS2-57: a row span in the last row cut to 1 is not written (typst-emitter-construction.md line 8.8)", () => {
    const r = serialize(doc(table(1, [[c("A")], [c("B", { rowspan: 2 })]])));
    expect(r.text).toBe("#table(\n  columns: 1,\n  [A], [B]\n)");
    expect(r.losses).toEqual([{ where: W, field: "rowSpan", rule: "table.rowspan-rows" }]);
  });

  // T3: table.colspan-size. T4: DS2-61 — however large the integer.
  it.each([1001, 4294967295, 4294967296, "99999999999999999999999"])(
    "DS2-61: a column span of %p is written 1000 and recorded (table.colspan-size)",
    (v) => {
      const cell1: TableCell = { colspan: at(v as number, "colSpan"), blocks: [p("A")] };
      const r = serialize(doc(table(1000, [[cell1]])));
      expect(r.text).toBe("#table(\n  columns: 1000,\n  table.cell(colspan: 1000)[A]\n)");
      expect(r.losses).toEqual([{ where: W, field: "colSpan", rule: "table.colspan-size" }]);
    },
  );

  it("DS2-61: a column span of 1000 is written as handed", () => {
    const r = serialize(doc(table(1000, [[c("A", { colspan: 1000 })]])));
    expect(r.text).toBe("#table(\n  columns: 1000,\n  table.cell(colspan: 1000)[A]\n)");
    expect(r.losses).toEqual([]);
  });

  // T4: DS2-61 — the cut of DS2-57 then applies to the result.
  it("DS2-61, DS2-57: a column span limited to 1000 and then cut at the row's end is recorded twice", () => {
    const r = serialize(doc(table(1000, [[c("X"), c("A", { colspan: 1001 })]])));
    expect(r.text).toBe("#table(\n  columns: 1000,\n  [X], table.cell(colspan: 999)[A]\n)");
    expect(r.losses).toEqual([
      { where: W, field: "colSpan", rule: "table.colspan-size" },
      { where: W, field: "colSpan", rule: "table.span-past-columns" },
    ]);
  });

  // T4: DS2-11, DS2-R25 (1) — a span that is not plain digits is not written, as before.
  it("DS2-11: a column span that is not plain digits is left out as before (integer.decimal)", () => {
    const cell1: TableCell = { colspan: at(2.5, "colSpan"), blocks: [p("A")] };
    const r = serialize(doc(table(2, [[cell1, c("B")]])));
    expect(r.text).toBe("#table(\n  columns: 2,\n  [A], [B]\n)");
    expect(r.losses).toEqual([{ where: W, field: "colSpan", rule: "integer.decimal" }]);
  });

  // The mapping counts the columns so that every cell has one; a tree whose
  // row holds more cells than its count is not one the mapping builds.
  it("a row that holds more cells than the table's columns throws", () => {
    expect(() => text(table(1, [[c("a"), c("b")]]))).toThrow(/more cells than/);
  });
});

// ─── Lists ─────────────────────────────────────────────────────────────

describe("lists in marker form (typst-emitter-construction.md part 4)", () => {
  it("markup.list-item-end: nested lists are indented two spaces per level", () => {
    expect(text(list(item("a", list(item("b", list("c")))), "d"))).toBe("- a\n  - b\n    - c\n- d");
  });

  it("markup.list-item-end: an ordered list uses +", () => {
    expect(text(enumList("a", "b"))).toBe("+ a\n+ b");
  });
});

describe("a list after a list of the same kind (DS2-34, DS2-R19 (1), DS2-R19 (3))", () => {
  it("DS2-34: two lists with nothing between: the second in function form", () => {
    expect(text(list("a"), list("b"))).toBe("- a\n\n#list([b])");
  });

  // T4: DS2-58 — the paragraph starts with a block comment right after an
  // item, so #[] stands before it; it is not counted as written for DS2-34.
  it("DS2-34: a comment between keeps them one list, so the second is in function form", () => {
    expect(text(list("a"), p(image("x")), list("b"))).toBe(
      "- a\n\n#[]/* [image: x] */\n\n#list([b])",
    );
  });

  it("DS2-34: a label between keeps them one list, so the second is in function form", () => {
    expect(text(list("a"), p(label("l")), list("b"))).toBe("- a\n\n<l>\n\n#list([b])");
  });

  it("DS2-34: a section's line comment between keeps them one list", () => {
    expect(text(list("a"), section("S", list("b")))).toBe("- a\n\n// Section: S\n#list([b])");
  });

  it("DS2-34: a paragraph between: the second stays in marker form", () => {
    expect(text(list("a"), p("P"), list("b"))).toBe("- a\n\nP\n\n- b");
  });

  it("DS2-R19 (3): an empty paragraph writes only white space, so the second is in function form", () => {
    expect(text(list("a"), p(), list("b"))).toBe("- a\n\n\n\n#list([b])");
  });

  it("DS2-R19 (1): three lists in a row: the second and the third in function form", () => {
    expect(text(list("a"), list("b"), list("c"))).toBe("- a\n\n#list([b])\n\n#list([c])");
  });

  it("DS2-34: an ordered list after an unordered one stays in marker form", () => {
    expect(text(list("a"), enumList("b"))).toBe("- a\n\n+ b");
  });

  it("DS2-34: two ordered lists: the second is #enum", () => {
    expect(text(enumList("a"), enumList("b", "c"))).toBe("+ a\n\n#enum([b], [c])");
  });
});

describe("a list first inside a bracket (DS2-42, DS2-R14)", () => {
  const nested = (): Block => list(item("x", list("y")));

  it("DS2-42: a list first in a footnote, with a nested level: a newline right after the [", () => {
    expect(text(p("a", fn(nested())))).toBe("a#footnote[\n- x\n  - y]");
  });

  it("DS2-42: a list first in a table cell, with a nested level", () => {
    const table: Block = { kind: "table", columns: at(1, "columns"), rows: [[cell(nested())]] };
    expect(text(table)).toBe("#table(\n  columns: 1,\n  [\n- x\n  - y]\n)");
  });

  it("DS2-42: a list first in a tracked change's wrapper, with a nested level", () => {
    expect(text(change("underline", nested()))).toBe("#underline[\n- x\n  - y]");
  });

  it("DS2-42: a list that is not first in its bracket gets no newline after the [", () => {
    expect(text(p("a", fn(p("f"), list("x"))))).toBe("a#footnote[f\n\n- x]");
  });

  it("DS2-R14: a footnote whose first block is a list, inside a heading", () => {
    expect(text(h(1, "a", fn(list("x")), "b"))).toBe("= a#footnote[\n- x]b");
  });

  it("DS2-R14: a footnote whose first block is a list, inside a list item; the next item is a sibling", () => {
    expect(text(list(item(["a", fn(list("x"))]), "b"))).toBe("- a#footnote[\n- x]\n- b");
  });
});

describe("an item with children in function form (DS2-43, DS2-48)", () => {
  it("DS2-43: a bullet list's item with a child: [, the text, a newline, the child at column 0, ]", () => {
    expect(text(list("a"), list(item("b", list("c")), "d"))).toBe("- a\n\n#list([b\n- c], [d])");
  });

  it("DS2-43: an enum's item with a child", () => {
    expect(text(enumList("a"), enumList(item("b", enumList("c"))))).toBe("+ a\n\n#enum([b\n+ c])");
  });

  it("DS2-43: a grandchild is two spaces in under a child at column 0", () => {
    expect(text(list("a"), list(item("b", list(item("c", list("d"))))))).toBe(
      "- a\n\n#list([b\n- c\n  - d])",
    );
  });

  it("DS2-43: an item with a child and no text: the bracket starts with the newline", () => {
    expect(text(list("a"), list(item("", list("c"))))).toBe("- a\n\n#list([\n- c])");
  });

  it("DS2-48: an item whose text ends in a space, with a child: the space is a string", () => {
    expect(text(list("a"), list(item("b ", list("c"))))).toBe('- a\n\n#list([b#" "\n- c])');
  });
});

// T3: markup.list-after-list — a call that adds only a style puts no element
// between two lists, so its brackets are passed over (T4: DS2-53).
describe("a list after a list across a tracked change's wrapper (DS2-53, markup.list-after-list)", () => {
  it("DS2-53: a list, then a tracked change holding a list of the same kind: function form, no newline after the [", () => {
    // DS2-42's newline is for marker form only.
    expect(text(list("a"), change("underline", list("b")))).toBe("- a\n\n#underline[#list([b])]");
  });

  it("DS2-53: the same with strike", () => {
    expect(text(list("a"), change("strike", list("b")))).toBe("- a\n\n#strike[#list([b])]");
  });

  it("DS2-53: the same with two enums", () => {
    expect(text(enumList("a"), change("underline", enumList("b")))).toBe(
      "+ a\n\n#underline[#enum([b])]",
    );
  });

  it("DS2-53: a tracked change holding a list, then a list of the same kind: the second in function form", () => {
    expect(text(change("underline", list("a")), list("b"))).toBe("#underline[\n- a]\n\n#list([b])");
  });

  it("DS2-53: two tracked changes in a row, each holding a list of the same kind: the second in function form", () => {
    expect(text(change("underline", list("a")), change("underline", list("b")))).toBe(
      "#underline[\n- a]\n\n#underline[#list([b])]",
    );
  });

  it("DS2-53: a list, then a tracked change holding a paragraph and a list: text was written, so marker form", () => {
    expect(text(list("a"), change("underline", p("P"), list("b")))).toBe(
      "- a\n\n#underline[P\n\n- b]",
    );
  });

  it("DS2-53, DS2-42: a list, then a tracked change holding a list of the other kind: marker form, a newline after the [", () => {
    expect(text(list("a"), change("underline", enumList("b")))).toBe("- a\n\n#underline[\n+ b]");
  });
});

describe("a list after a list across an inline call (DS2-53, DS2-50, markup.list-after-list)", () => {
  it("DS2-53: a paragraph holding only an empty #strong[] between two lists: the second in function form", () => {
    expect(text(list("a"), p(strong()), list("b"))).toBe("- a\n\n#strong[]\n\n#list([b])");
  });

  it("DS2-53: the call's body holds only a label: function form", () => {
    expect(text(list("a"), p(strong(label("l"))), list("b"))).toBe(
      "- a\n\n#strong[<l>]\n\n#list([b])",
    );
  });

  it("DS2-53: the call's body holds only a block comment: function form", () => {
    expect(text(list("a"), p(strong(image("x"))), list("b"))).toBe(
      "- a\n\n#strong[/* [image: x] */]\n\n#list([b])",
    );
  });

  it("DS2-53: the call's body holds text: marker form", () => {
    expect(text(list("a"), p(strong("P")), list("b"))).toBe("- a\n\n#strong[P]\n\n- b");
  });

  // T4: DS2-53 — the inline calls are DS2-50's: every call the engine writes around inline content.
  it.each<[string, Inline, string]>([
    ["emph", emph(), "#emph[]"],
    ["super", style("super"), "#super[]"],
    ["link", link("https://x.test"), '#link("https://x.test")[]'],
    ["text", { kind: "text-style", size: at(12, "fontSize"), body: [] }, "#text(size: 12pt)[]"],
    [
      "highlight",
      { kind: "highlight", fill: at("#ffff00", "highlightColor"), body: [] },
      '#highlight(fill: rgb("#ffff00"))[]',
    ],
  ])("DS2-53: an empty #%s call between two lists: function form", (_name, call, written) => {
    expect(text(list("a"), p(call), list("b"))).toBe(`- a\n\n${written}\n\n#list([b])`);
  });
});

describe("a bracket whose content is laid out by itself still counts (DS2-53, markup.edge-space)", () => {
  it("DS2-53: a list first in a footnote right after a list of the same kind: marker form", () => {
    expect(text(list("a"), p(fn(list("b"))))).toBe("- a\n\n#footnote[\n- b]");
  });

  it("DS2-53: a list first in a table cell right after a list of the same kind: marker form", () => {
    const table: Block = { kind: "table", columns: at(1, "columns"), rows: [[cell(list("b"))]] };
    expect(text(list("a"), table)).toBe("- a\n\n#table(\n  columns: 1,\n  [\n- b]\n)");
  });
});

describe("an empty list writes nothing (DS2-54)", () => {
  it("DS2-54: an empty list alone writes nothing", () => {
    expect(text(list())).toBe("");
    expect(text(enumList())).toBe("");
  });

  it("DS2-54: an empty list right after a list of the same kind writes nothing; DS2-R19 (3): the join stays", () => {
    expect(text(list("a"), list())).toBe("- a\n\n");
    expect(text(enumList("a"), enumList())).toBe("+ a\n\n");
  });

  it("DS2-54, DS2-34: a list, an empty list, a list of the same kind: the third in function form, the empty one leaving only the joins", () => {
    expect(text(list("a"), list(), list("b"))).toBe("- a\n\n\n\n#list([b])");
  });

  it("DS2-54, DS2-42: an empty list first inside a bracket: no newline after the [", () => {
    expect(text(change("underline", list()))).toBe("#underline[]");
    expect(text(p("a", fn(list(), p("f"))))).toBe("a#footnote[\n\nf]");
  });

  it("DS2-54: an item whose child list is empty, in marker form: an item with no child", () => {
    expect(text(list(item("a", list()), "b"))).toBe("- a\n- b");
  });

  it("DS2-54, DS2-43: an item whose child list is empty, in function form: an item with no child", () => {
    expect(text(list("a"), list(item("b", list()), "c"))).toBe("- a\n\n#list([b], [c])");
  });
});

// ─── A single space (DS2-50; DS2-35, DS2-46, DS2-48 as its cases) ───────

describe("a block that starts with a block comment, right after a list (DS2-58; markup.comment-after-list)", () => {
  // T4: DS2-58 — a comment is trivia, so the item's column test is made at the
  // token after it, right of the marker (markup.list-item-end); #[] at
  // column 0 is not trivia and ends the item.
  const LISTS: [string, Block, string][] = [
    ["a bullet list", list("a"), "- a"],
    ["a bullet list two deep", list(item("a", list("b"))), "- a\n  - b"],
    [
      "a bullet list three deep",
      list(item("a", list(item("b", list("c"))))),
      "- a\n  - b\n    - c",
    ],
    ["a numbered list", enumList("a"), "+ a"],
    ["a numbered list two deep", enumList(item("a", enumList("b"))), "+ a\n  + b"],
    [
      "a numbered list three deep",
      enumList(item("a", enumList(item("b", enumList("c"))))),
      "+ a\n  + b\n    + c",
    ],
  ];
  const FOLLOWING: [string, Block, string][] = [
    ["text", p(image("i"), "x"), "/* [image: i] */x"],
    ["an inline call", p(image("i"), strong("x")), "/* [image: i] */#strong[x]"],
    ["a second placeholder", p(image("i"), image("j"), "x"), "/* [image: i] *//* [image: j] */x"],
  ];
  const CASES = LISTS.flatMap(([l, lb, lt]) =>
    FOLLOWING.map(([f, fb, ft]) => [l, f, lb, fb, `${lt}\n\n#[]${ft}`] as const),
  );

  it.each(CASES)(
    "DS2-58: after %s, a placeholder followed by %s gets #[] before the comment",
    (_l, _f, lb, fb, w) => {
      expect(text(lb, fb)).toBe(w);
    },
  );

  it("DS2-58: inside a table cell, after a list in the same cell", () => {
    const b: Block = {
      kind: "table",
      columns: at(1, "columns"),
      rows: [[cell(list("a"), p(image("i"), "x"))]],
    };
    expect(text(b)).toBe("#table(\n  columns: 1,\n  [\n- a\n\n#[]/* [image: i] */x]\n)");
  });

  it("DS2-58: inside a footnote, after a list in the same footnote", () => {
    expect(text(p("y", fn(list("a"), p(image("i"), "x"))))).toBe(
      "y#footnote[\n- a\n\n#[]/* [image: i] */x]",
    );
  });

  it("DS2-58: with a section between, its line comment and newline passed over", () => {
    expect(text(list("a"), section("s", p(image("i"), "x")))).toBe(
      "- a\n\n// Section: s\n#[]/* [image: i] */x",
    );
  });

  it("DS2-58, DS2-54: with an empty list between, which writes nothing", () => {
    const empty: Block = { kind: "list", ordered: false, items: [] };
    expect(text(list("a"), empty, p(image("i"), "x"))).toBe("- a\n\n\n\n#[]/* [image: i] */x");
  });

  it("DS2-58: an empty text before the placeholder writes nothing: the text still starts with the comment", () => {
    expect(text(list("a"), p("", image("i"), "x"))).toBe("- a\n\n#[]/* [image: i] */x");
  });

  it("DS2-58: a node that writes nothing before the placeholder: the text still starts with the comment", () => {
    expect(text(list("a"), p(nothing, image("i"), "x"))).toBe("- a\n\n#[]/* [image: i] */x");
  });

  // T4: DS2-58 — the condition does not hold.
  it("DS2-58: no list before: no #[]", () => {
    expect(text(p(image("i"), "x"))).toBe("/* [image: i] */x");
  });

  it("DS2-58: after a list in function form, whose ) was written last: no #[]", () => {
    expect(text(list("a"), list("b"), p(image("i"), "x"))).toBe(
      "- a\n\n#list([b])\n\n/* [image: i] */x",
    );
  });

  it("DS2-58: after a list and then another paragraph: no #[]", () => {
    expect(text(list("a"), p("y"), p(image("i"), "x"))).toBe("- a\n\ny\n\n/* [image: i] */x");
  });

  it("DS2-58: a paragraph that starts with text and holds the placeholder later: no #[]", () => {
    expect(text(list("a"), p("x", image("i")))).toBe("- a\n\nx/* [image: i] */");
  });

  it("DS2-58: a paragraph in a tracked change's wrapper, which starts with #: no #[]", () => {
    expect(text(list("a"), change("underline", p(image("i"), "x")))).toBe(
      "- a\n\n#underline[/* [image: i] */x]",
    );
  });

  it("DS2-58: a paragraph in #align(…)[…], which starts with #: no #[]", () => {
    expect(text(list("a"), aligned("center", image("i"), "x"))).toBe(
      "- a\n\n#align(center)[/* [image: i] */x]",
    );
  });

  // T4: DS2-58 — the ruling's condition has no exception for what comes after
  // the block, so a paragraph of placeholders only gets #[] too, last in its
  // container or not.
  it("DS2-58: a paragraph of placeholders only, the last block of its container, gets #[]", () => {
    expect(text(list("a"), p(image("i")))).toBe("- a\n\n#[]/* [image: i] */");
    expect(text(p("y", fn(list("a"), p(image("i")))))).toBe(
      "y#footnote[\n- a\n\n#[]/* [image: i] */]",
    );
  });

  // T4: DS2-58 — #[] is not something written for DS2-50 and DS2-34.
  it("DS2-58, DS2-50: a space after the placeholder at the paragraph's start is still a string", () => {
    expect(text(list("a"), p(image("i"), " x"))).toBe('- a\n\n#[]/* [image: i] */#" "x');
  });

  it("DS2-58, DS2-34: a list, a paragraph of placeholders only, a list of the same kind: the second in function form, as without #[]", () => {
    expect(text(list("a"), p(image("i")), list("b"))).toBe(
      "- a\n\n#[]/* [image: i] */\n\n#list([b])",
    );
  });

  it("DS2-58, DS2-34: the same with two numbered lists", () => {
    expect(text(enumList("a"), p(image("i")), enumList("b"))).toBe(
      "+ a\n\n#[]/* [image: i] */\n\n#enum([b])",
    );
  });

  // T4: DS2-58 — after #[] the line start is over, as after any expression,
  // so a - after the comment is text (markup.dash's when).
  it("DS2-58: after #[] the line start is over, so a - after the comment is not escaped", () => {
    expect(text(list("a"), p(image("i"), "- x"))).toBe("- a\n\n#[]/* [image: i] */- x");
  });
});

describe("DS2-50 case 1: a single space at an edge is a string (markup.edge-space)", () => {
  it("DS2-35: at the start and the end of a paragraph", () => {
    expect(text(p(" XB "))).toBe('#" "XB#" "');
  });

  it("DS2-50: at the start and the end of a paragraph inside #align(…)[…]", () => {
    expect(text(aligned("left", " XB "))).toBe('#align(left)[#" "XB#" "]');
  });

  it("DS2-50: at the start and the end of a paragraph inside #par(justify: true)[…]", () => {
    expect(text(justified(" XB "))).toBe('#par(justify: true)[#" "XB#" "]');
  });

  it("DS2-35: at the start and the end of a heading body in marker form", () => {
    expect(text(h(1, " XB "))).toBe('= #" "XB#" "');
  });

  it("DS2-35: at the start and the end of a heading body in function form", () => {
    expect(text(h(7, " XB "))).toBe('#heading(depth: 7)[#" "XB#" "]');
  });

  it("DS2-35: at the start and the end of a list item's text in marker form", () => {
    expect(text(list(" XB "))).toBe('- #" "XB#" "');
  });

  it("DS2-48: at the end of a list item's text in marker form with a child list after it", () => {
    expect(text(list(item(" XB ", list("c"))))).toBe('- #" "XB#" "\n  - c');
  });

  it("DS2-35: at the start and the end of a list item's text in function form", () => {
    expect(text(list("a"), list(" XB "))).toBe('- a\n\n#list([#" "XB#" "])');
  });

  it("DS2-48: at the end of a list item's text in function form with a child list after it", () => {
    expect(text(list("a"), list(item(" XB ", list("c"))))).toBe('- a\n\n#list([#" "XB#" "\n- c])');
  });

  it("DS2-50: at the start and the end of a table cell's content", () => {
    const table: Block = { kind: "table", columns: at(1, "columns"), rows: [[cell(p(" XB "))]] };
    expect(text(table)).toBe('#table(\n  columns: 1,\n  [#" "XB#" "]\n)');
  });

  it("DS2-50: at the start and the end of a footnote's content", () => {
    expect(text(p("a", fn(p(" XB ")), "b"))).toBe('a#footnote[#" "XB#" "]b');
  });
});

describe("DS2-50: nothing between but comments, labels, call brackets and nodes that write nothing", () => {
  it("DS2-45: a comment between the space and a paragraph's start and end", () => {
    expect(text(p(image("x"), " XB ", image("y")))).toBe(
      '/* [image: x] */#" "XB#" "/* [image: y] */',
    );
  });

  it("DS2-45: a label between the space and a paragraph's start and end", () => {
    expect(text(p(label("l"), " XB ", label("m")))).toBe('<l>#" "XB#" "<m>');
  });

  it("DS2-50: just inside the [ of a call that starts the paragraph", () => {
    expect(text(p(strong(" XB"), "c"))).toBe('#strong[#" "XB]c');
  });

  it("DS2-50: just inside the ] of a call that ends the paragraph", () => {
    expect(text(p("c", strong("XB ")))).toBe('c#strong[XB#" "]');
  });

  it("DS2-50: two nested calls' brackets between the space and a paragraph's start and end", () => {
    expect(text(p(strong(emph(" XB "))))).toBe('#strong[#emph[#" "XB#" "]]');
  });

  it("DS2-50: a node that writes nothing between the space and a paragraph's start and end", () => {
    const r = serialize(doc(p(nothing, " XB ", nothing)));
    expect(r.text).toBe('#" "XB#" "');
    expect(r.losses.map((l) => l.rule)).toEqual(["string.link-target", "string.link-target"]);
  });

  it("DS2-50: a comment and a call's bracket between the space and a list item's text edges", () => {
    expect(text(list(item([image("x"), strong(" XB "), image("y")])))).toBe(
      '- /* [image: x] */#strong[#" "XB#" "]/* [image: y] */',
    );
  });
});

describe("DS2-50 case 2: a single space next to a line break (DS2-46)", () => {
  it("DS2-46: a space before a line break", () => {
    expect(text(p("a ", br, "b"))).toBe('a#" "\\ b');
  });

  it("DS2-46: a space after a line break", () => {
    expect(text(p("a", br, " b"))).toBe('a\\ #" "b');
  });

  it("DS2-50: a space just inside a call's ] when a line break follows the call", () => {
    expect(text(p("a", strong("b "), br, "c"))).toBe('a#strong[b#" "]\\ c');
  });
});

describe("DS2-50 case 3: a single space before a footnote call", () => {
  it("DS2-50: a space before a footnote call is a string", () => {
    expect(text(p("a ", fn(p("f")), "b"))).toBe('a#" "#footnote[f]b');
  });

  it("DS2-50: a space after a footnote call is plain", () => {
    expect(text(p("a", fn(p("f")), " b"))).toBe("a#footnote[f] b");
  });

  it("DS2-50: a space just inside a call's ] when a footnote call follows the call is a string", () => {
    expect(text(p("a", strong("b "), fn(p("f")), "c"))).toBe('a#strong[b#" "]#footnote[f]c');
  });
});

describe("DS2-50 case 4: a single space after a single space written plain (markup.space-after-space)", () => {
  it("DS2-50: across a call's [: the first plain, the second a string", () => {
    expect(text(p("a ", strong(" b")))).toBe('a #strong[#" "b]');
  });

  it("DS2-50: across a call's ]", () => {
    expect(text(p(strong("a "), " b"))).toBe('#strong[a ]#" "b');
  });

  it("DS2-50: across the ] and [ of two calls", () => {
    expect(text(p(strong("a "), emph(" b")))).toBe('#strong[a ]#emph[#" "b]');
  });

  it("DS2-50: across a label", () => {
    expect(text(p("a ", label("l"), " b"))).toBe('a <l>#" "b');
  });

  it("DS2-50: across a block comment", () => {
    expect(text(p("a ", image("x"), " b"))).toBe('a /* [image: x] */#" "b');
  });

  it("DS2-50: across a node that writes nothing", () => {
    expect(text(p("a ", nothing, " b"))).toBe('a #" "b');
  });

  it("DS2-50: three in a row across two brackets: plain, string, plain", () => {
    expect(text(p("a ", strong(" "), " b"))).toBe('a #strong[#" "] b');
  });
});

describe("DS2-50: a single space written plain (markup.other)", () => {
  it("DS2-50: between two words", () => {
    expect(text(p("a b"))).toBe("a b");
  });

  it("DS2-50: just inside a call's bracket in mid-paragraph", () => {
    expect(text(p("a", strong(" b"), "c"))).toBe("a#strong[ b]c");
  });

  it("DS2-50: a call in mid-paragraph whose whole body is the space", () => {
    expect(text(p("a", strong(" "), "b"))).toBe("a#strong[ ]b");
  });

  it("DS2-17, DS2-50: right after a string written for a run of spaces", () => {
    expect(text(p("a  ", strong(" b")))).toBe('a#"  "#strong[ b]');
  });

  it("DS2-45: a label that follows an edge string at the end of a body marks the string", () => {
    expect(text(p("XB ", label("l")))).toBe('XB#" "<l>');
  });
});

describe("DS2-37: newline characters and tabs become spaces before the space rules", () => {
  it("DS2-16, DS2-17: a newline next to a space makes a run of two, written as a string", () => {
    expect(text(p("a\n b"))).toBe('a#"  "b');
  });

  it("DS2-37: CR LF is two spaces, written as a string of two", () => {
    expect(text(p("a\r\nb"))).toBe('a#"  "b');
  });

  it("DS2-16: a lone newline is a single plain space between two words", () => {
    expect(text(p("a b"))).toBe("a b");
  });

  it("DS2-17: a tab is a space and is recorded (markup.tab)", () => {
    const r = serialize(doc(p("a\tb")));
    expect(r.text).toBe("a b");
    expect(r.losses).toEqual([{ where: W, field: "text", rule: "markup.tab" }]);
  });

  it("DS2-17: a run of two or more spaces in one text is one string", () => {
    expect(text(p("a   b"))).toBe('a#"   "b');
  });
});
