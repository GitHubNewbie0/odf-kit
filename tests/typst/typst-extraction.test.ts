/**
 * The Typst syntax extraction, spec/typst-syntax.json.
 *
 * T3: Typst's implementation at v0.15.1 (canon FA-1, the Typst row of
 * format_authorities). tools/extract-typst-syntax.mjs writes the file from rows
 * authored in the tool, each tied to lines of the Typst texts in
 * odf-kit-internal spec/typst/v0.15.1/, or of the parts of Rust's standard
 * library in spec/rust/1.95.0/ that Typst's source relies on, by their sha256.
 * This test needs only odf-kit2: it checks the file's form and the rows the
 * rulings shape.
 *
 * T4: DS2-2, DS2-28 — the extraction is committed before the engine; rows quote
 * no Typst code, only file, lines and sha256. DS2-P8, DS2-P9 — the Rust texts are a
 * second root. DS2-P10 — all of Typst's crates/ and docs/ at the pin are on disk,
 * so a row can follow a value past the parser into evaluation, realization and
 * layout. The comparison of the engine's table with these rows is added when
 * the engine exists.
 */
import { readFileSync } from "node:fs";
import { ENGINE_RULES } from "../../src/odt/to-typst/typst/index.js";

interface Source {
  root: string;
  file: string;
  lines: string;
  sha256: string;
}

interface Row {
  id: string;
  context: string;
  chars: string[];
  when: string;
  writerWhen?: string;
  choice?: string;
  effect: string;
  writer: string;
  source: Source[];
  literal?: string[];
  kind: string;
}

interface Extraction {
  _generated: {
    notice: string;
    pin: { version: string; commit: string };
    authority: { kind: string; tier: string; statement: string };
  };
  rows: Row[];
}

function load(): Extraction {
  return JSON.parse(
    readFileSync(new URL("../../spec/typst-syntax.json", import.meta.url), "utf-8"),
  ) as Extraction;
}

let data: Extraction;
let byId: Map<string, Row>;
beforeAll(() => {
  data = load();
  byId = new Map(data.rows.map((r) => [r.id, r]));
});

function row(id: string): Row {
  const r = byId.get(id);
  if (r === undefined) throw new Error(`no row ${id}`);
  return r;
}

// T4: DS2-P9 — the two roots a source can be under.
const TYPST = "spec/typst/v0.15.1/";
const RUST = "spec/rust/1.95.0/";

const LEXER = "crates/typst-syntax/src/lexer.rs";
const AST = "crates/typst-syntax/src/ast.rs";
const LIB = "crates/typst-library/src/";
const INT = LIB + "foundations/int.rs";
const VALUE = LIB + "foundations/value.rs";
const SCOPE = LIB + "foundations/scope.rs";
const TABLE = LIB + "model/table.rs";
const HEADING = LIB + "model/heading.rs";
const GRID = LIB + "layout/grid/mod.rs";
const PAGE = LIB + "layout/page.rs";
const CONTAINER = LIB + "layout/container.rs";
const ALIGN = LIB + "layout/align.rs";
const LIBRARY = LIB + "lib.rs";
const REALIZE = "crates/typst-realize/src/lib.rs";
const SPACES = "crates/typst-realize/src/spaces.rs";
const PARSER = "crates/typst-syntax/src/parser.rs";
const KIND = "crates/typst-syntax/src/kind.rs";
const EVAL_MARKUP = "crates/typst-eval/src/markup.rs";
const LISTS = "crates/typst-layout/src/lists.rs";
const LIST = LIB + "model/list.rs";
const ENUM = LIB + "model/enum.rs";
const CONTENT = LIB + "foundations/content/mod.rs";
const CHAR_METHODS = "library/core/src/char/methods.rs";
const CONVERT_NUM = "library/core/src/convert/num.rs";
const NONZERO = "library/core/src/num/nonzero.rs";
const NICHE = "library/core/src/num/niche_types.rs";
const RULES = "crates/typst-layout/src/rules.rs";
const TEXT_MOD = LIB + "text/mod.rs";
const SPACING = LIB + "layout/spacing.rs";
const LAYOUT_GRID = "crates/typst-layout/src/grid/mod.rs";
const FLOW = "crates/typst-layout/src/flow/mod.rs";
const COMPOSE = "crates/typst-layout/src/flow/compose.rs";
const INLINE = "crates/typst-layout/src/inline/mod.rs";

/** The Typst root unless the file is one of Rust's (under library/). */
const rootOf = (file: string): string => (file.startsWith("library/") ? RUST : TYPST);

/** Whether one of the row's sources is `file` and its line range takes in lines from..to. */
function cites(r: Row, file: string, from: number, to = from): boolean {
  return r.source.some((s) => {
    if (s.file !== file || s.root !== rootOf(file)) return false;
    const [a, b = a] = s.lines.split("-").map(Number);
    return a <= from && to <= b;
  });
}

// T4: DS2-1 — one writer per grammar context; the ten contexts the writers serve.
const CONTEXTS = [
  "string",
  "bare-length",
  "font-size",
  "positive-integer",
  "label",
  "block-comment",
  "line-comment",
  "markup-text",
  "heading-marker",
  "identifier",
];

// T4: DS2-28 — the row form of the extraction, with the writerWhen and
// choice fields that carry DS2-R1 and DS2-38.
const WRITERS = ["as-is", "escape", "other-form", "leave-out"];
const REQUIRED = ["id", "context", "chars", "when", "effect", "writer", "source", "kind"];
const OPTIONAL = ["writerWhen", "choice", "literal"];

describe("the file and its header (DS2-2, DS2-28; FA-1: an implementation row is T3)", () => {
  it("loads, and its header names the pin v0.15.1 at commit 9dfd3a08 (canon Typst row)", () => {
    expect(data._generated.pin.version).toBe("v0.15.1");
    expect(data._generated.pin.commit).toBe("9dfd3a08500b7896045f907433cf7b4b02434fad");
    expect(data._generated.notice).toMatch(/GENERATED by tools\/extract-typst-syntax\.mjs/);
  });

  it("says the rows are Typst's implementation at v0.15.1 and not a specification (FA-1)", () => {
    expect(data._generated.authority.kind).toBe("implementation");
    expect(data._generated.authority.tier).toBe("T3");
    expect(data._generated.authority.statement).toMatch(/not a specification/);
    expect(data._generated.authority.statement).toMatch(/v0\.15\.1/);
  });

  it("holds rows", () => {
    expect(data.rows.length).toBeGreaterThan(0);
  });

  // T4: DS2-50 — one row added for two single spaces that meet: 53 + 1; DS2-58
  // one for a block comment that starts a block after a list item: 54 + 1;
  // DS2-56, DS2-57 and DS2-61 five for how a table places its cells: 55 + 5;
  // DS2-71 one for a U+FEFF that opens a file's text: 60 + 1.
  it("DS2-50, DS2-58, DS2-56, DS2-57, DS2-61, DS2-71: holds 61 rows", () => {
    expect(data.rows.length).toBe(61);
  });
});

describe("every row has the extraction's row form (DS2-28)", () => {
  it("has the required fields, no others, and values of the allowed kinds", () => {
    for (const r of data.rows) {
      const keys = Object.keys(r);
      for (const k of REQUIRED) expect([r.id, k, keys.includes(k)]).toEqual([r.id, k, true]);
      for (const k of keys)
        expect([r.id, k, [...REQUIRED, ...OPTIONAL].includes(k)]).toEqual([r.id, k, true]);
      expect(typeof r.id).toBe("string");
      expect(Array.isArray(r.chars)).toBe(true);
      for (const c of r.chars) expect(typeof c === "string" && c.length > 0).toBe(true);
      expect(typeof r.when === "string" && r.when.length > 0).toBe(true);
      expect(typeof r.effect === "string" && r.effect.length > 0).toBe(true);
      expect([r.id, WRITERS.includes(r.writer)]).toEqual([r.id, true]);
      expect(r.kind).toBe("T3");
      if (r.literal !== undefined) {
        expect(Array.isArray(r.literal) && r.literal.length > 0).toBe(true);
        for (const c of r.literal) expect(typeof c).toBe("string");
      }
    }
  });

  it("has a unique id", () => {
    const ids = data.rows.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("has a context that is one of the ten (DS2-1)", () => {
    for (const r of data.rows) expect([r.id, CONTEXTS.includes(r.context)]).toEqual([r.id, true]);
  });

  it("covers each of the ten contexts with at least one row (DS2-1)", () => {
    for (const c of CONTEXTS)
      expect([c, data.rows.some((r) => r.context === c)]).toEqual([c, true]);
  });

  it("has sources that each name a root, a file, a line range and a sha256 (DS2-28; DS2-P9)", () => {
    for (const r of data.rows) {
      expect(r.source.length).toBeGreaterThan(0);
      for (const s of r.source) {
        expect([r.id, s.file, s.root]).toEqual([r.id, s.file, rootOf(s.file)]);
        if (s.root === TYPST) expect(s.file).toMatch(/^(crates|docs)\/[a-z0-9_./-]+\.(rs|typ)$/);
        else expect(s.file).toMatch(/^library\/core\/src\/[a-z0-9_./-]+\.rs$/);
        const m = /^([1-9][0-9]*)(?:-([1-9][0-9]*))?$/.exec(s.lines);
        expect([r.id, s.lines, m !== null]).toEqual([r.id, s.lines, true]);
        if (m?.[2] !== undefined) expect(Number(m[1])).toBeLessThan(Number(m[2]));
        expect(s.sha256).toMatch(/^[0-9a-f]{64}$/);
      }
    }
  });

  it("has writerWhen and choice together, only with rulings named as the choice", () => {
    for (const r of data.rows) {
      expect([r.id, r.writerWhen === undefined, r.choice === undefined]).toEqual([
        r.id,
        r.choice === undefined,
        r.writerWhen === undefined,
      ]);
      if (r.choice !== undefined)
        expect(r.choice).toMatch(
          /^(DS2-[1-9][0-9]*|DS2-R(1[01]|[1-9]))(; (DS2-[1-9][0-9]*|DS2-R(1[01]|[1-9])))*$/,
        );
    }
  });

  // T4: DS2-P9 — every source is under one of the two roots: Typst's texts, or the
  // parts of Rust's standard library Typst's source relies on.
  it("DS2-P9: every source has a root, spec/typst/v0.15.1/ or spec/rust/1.95.0/", () => {
    const roots = new Set<string>();
    for (const r of data.rows)
      for (const s of r.source) {
        expect([r.id, s.file, [TYPST, RUST].includes(s.root)]).toEqual([r.id, s.file, true]);
        roots.add(s.root);
      }
    expect([...roots].sort()).toEqual([RUST, TYPST]);
  });
});

describe("rows whose form the extraction ruling fixes (DS2-28)", () => {
  it("newline.chars: the seven newline characters of lexer.rs:1143-1152, parsed as a literal", () => {
    const seven = ["\n", "\u000B", "\u000C", "\r", "\u0085", "\u2028", "\u2029"];
    const r = row("newline.chars");
    expect(r.context).toBe("line-comment");
    expect(r.chars).toEqual(seven);
    expect(r.literal).toEqual(seven);
    expect(r.writer).toBe("leave-out"); // DS2-8
    expect(cites(r, LEXER, 1145, 1151)).toBe(true);
    expect(cites(r, LEXER, 155, 158)).toBe(true);
  });

  it('string.end-and-escape: " and \\ are escaped in a string (lexer.rs:1069-1082)', () => {
    const r = row("string.end-and-escape");
    expect(r.context).toBe("string");
    expect(r.chars).toEqual(['"', "\\"]);
    expect(r.writer).toBe("escape");
    expect(cites(r, LEXER, 1069, 1082)).toBe(true);
    expect(cites(r, AST, 1436, 1479)).toBe(true);
  });
});

describe("rows the corrections and rulings shape", () => {
  // T4: DS2-R1 — M6, M7, M10, M11 state the source's condition; the writer escapes always.
  it.each([
    ["markup.star", "*", 500, 500],
    ["markup.underscore", "_", 501, 501],
    ["markup.less-than", "<", 492, 492],
    ["markup.at", "@", 493, 493],
  ])(
    "DS2-R1: %s (%s) has the source's condition, writerWhen always, choice DS2-R1",
    (id, ch, a, b) => {
      const r = row(id);
      expect(r.context).toBe("markup-text");
      expect(r.chars).toEqual([ch]);
      expect(r.when).not.toBe("always");
      expect(r.writerWhen).toBe("always");
      expect(r.choice).toBe("DS2-R1");
      expect(r.writer).toBe("escape");
      expect(cites(r, LEXER, a, b)).toBe(true);
    },
  );

  // T4: DS2-R1 — `*` and `_` are significant only outside a word (lexer.rs:640-656).
  it.each(["markup.star", "markup.underscore"])(
    "DS2-R1: %s cites in_word, lexer.rs:640-656",
    (id) => {
      expect(cites(row(id), LEXER, 640, 656)).toBe(true);
      expect(row(id).when).toMatch(/word/);
    },
  );

  // T4: DS2-R1 — `<` and `@` are significant only before an identifier character.
  it.each(["markup.less-than", "markup.at"])("DS2-R1: %s names an identifier character", (id) => {
    expect(row(id).when).toMatch(/identifier character/);
  });

  // T4: DS2-R2 — M12 to M16 use space_or_end, lexer.rs:658-663, stated in words.
  it.each([
    ["markup.slash", "/"],
    ["markup.dash", "-"],
    ["markup.dot", "."],
    ["markup.equals", "="],
    ["markup.plus", "+"],
  ])("DS2-R2: %s (%s) cites space_or_end and says what it accepts", (id, ch) => {
    const r = row(id);
    expect(r.chars).toEqual([ch]);
    expect(cites(r, LEXER, 658, 663)).toBe(true);
    expect(r.when).toMatch(/end of the input/);
    expect(r.when).toMatch(/char::is_whitespace/);
    expect(r.when).toMatch(/start of a comment/);
  });

  // T4: DS2-R4 — the string-escape literal takes in the \u{ arm at ast.rs:1461.
  it("DS2-R4: string.escape-sequences parses its literal from lines that take in ast.rs:1461", () => {
    const r = row("string.escape-sequences");
    expect(r.context).toBe("string");
    expect(r.literal).toEqual(["\\", '"', "n", "r", "t", "u{"]);
    expect(r.chars).toEqual(["\\\\", '\\"', "\\n", "\\r", "\\t", "\\u{"]);
    expect(cites(r, AST, 1455, 1461)).toBe(true);
  });

  // T4: DS2-35 — a single space at a paragraph's, heading body's or list item body's edge.
  it("DS2-35: markup.edge-space writes a single edge space in other form, citing lexer.rs:100", () => {
    const r = row("markup.edge-space");
    expect(r.context).toBe("markup-text");
    expect(r.chars).toEqual([" "]);
    expect(r.writer).toBe("other-form");
    expect(r.when).toMatch(/paragraph/);
    expect(r.when).toMatch(/heading/);
    expect(r.when).toMatch(/list item/);
    expect(cites(r, LEXER, 100)).toBe(true);
    expect(cites(r, LEXER, 134, 148)).toBe(true);
  });

  // T4: DS2-35 — a single space anywhere else stays with the last row of 5.8.
  it("DS2-35: markup.other covers a single space anywhere else, written as it is", () => {
    const r = row("markup.other");
    expect(r.chars).toContain(" ");
    expect(r.writer).toBe("as-is");
  });

  // T4: DS2-36 — Typst reads a bare length's number into a 64-bit float; written as handed.
  it("DS2-36: length.number states the 64-bit float read (ast.rs:1379-1404), writer as-is", () => {
    const r = row("length.number");
    expect(r.context).toBe("bare-length");
    expect(r.effect).toMatch(/64-bit float/);
    expect(r.writer).toBe("as-is");
    expect(cites(r, AST, 1379, 1404)).toBe(true);
  });

  // T4: DS2-38 — M13's source test is char::is_numeric; the writer's is wider.
  it("DS2-38: markup.dash has char::is_numeric in when and the wider test in writerWhen", () => {
    const r = row("markup.dash");
    expect(r.context).toBe("markup-text");
    expect(r.writer).toBe("escape");
    expect(r.when).toMatch(/char::is_numeric/);
    expect(r.writerWhen).toMatch(/ASCII digit or any character above U\+007F/);
    expect(r.writerWhen).not.toMatch(/char::is_numeric/);
    expect(r.choice?.split("; ")).toContain("DS2-38");
    expect(cites(r, LEXER, 499)).toBe(true);
  });

  // T4: DS2-38 — Rust 1.95.0's char::is_numeric: an ASCII digit, or above U+007F and in its table.
  it("DS2-38: markup.dash cites Rust's is_numeric, char/methods.rs:1047-1052", () => {
    expect(cites(row("markup.dash"), CHAR_METHODS, 1047, 1052)).toBe(true);
  });

  // T4: DS2-38 — M13's other conditions are left as they are in writerWhen.
  it("DS2-38: markup.dash keeps M13's other conditions in writerWhen", () => {
    const r = row("markup.dash");
    for (const part of [
      /next is - or \?/,
      /previous output character is not ASCII alphanumeric/,
      /line start/,
    ]) {
      expect(r.when).toMatch(part);
      expect(r.writerWhen).toMatch(part);
    }
  });

  // T4: DS2-38 — \p{N} appears nowhere.
  it("DS2-38: no row names \\p{N}", () => {
    expect(JSON.stringify(data)).not.toContain("p{N}");
  });

  // T4: DS2-20 — the follower of an embedded expression is escaped when it is ( [ . or ;.
  it("DS2-20: markup.after-expression escapes ( [ . ; with writerWhen and choice DS2-20", () => {
    const r = row("markup.after-expression");
    expect(r.chars).toEqual(["(", "[", ".", ";"]);
    expect(r.writer).toBe("escape");
    expect(r.choice).toBe("DS2-20");
  });
});

describe("markup: white space after a marker (DS2-R2, DS2-39)", () => {
  const WIDER = "U+0020, U+0009 to U+000D or any character above U+007F";

  // T4: DS2-39 — the writer's white space is wider than Rust's is_whitespace.
  it.each([
    ["markup.slash", "DS2-39"],
    ["markup.dash", "DS2-38; DS2-39"],
    ["markup.dot", "DS2-39"],
    ["markup.plus", "DS2-39"],
  ])("DS2-39: %s keeps is_whitespace in when and has the wider set in writerWhen", (id, choice) => {
    const r = row(id);
    expect(r.when).toMatch(/a character Rust's char::is_whitespace accepts/);
    expect(r.writerWhen).toContain(WIDER);
    expect(r.writerWhen).not.toMatch(/is_whitespace/);
    expect(r.writerWhen).toMatch(/end of the input/);
    expect(r.writerWhen).toMatch(/start of a comment/);
    expect(r.choice).toBe(choice);
  });

  // T4: DS2-R2, DS2-39 — Rust 1.95.0's char::is_whitespace, cited wherever space_or_end is.
  it.each([
    "markup.slash",
    "markup.dash",
    "markup.dot",
    "markup.equals",
    "markup.plus",
    "heading.marker",
  ])("DS2-R2: %s cites Rust's is_whitespace, char/methods.rs:893-898", (id) => {
    expect(cites(row(id), CHAR_METHODS, 893, 898)).toBe(true);
    expect(row(id).when).toMatch(/char::is_whitespace/);
  });

  // T4: DS2-19, DS2-R11 — `=` keeps "at line start" as the writer's condition.
  it("DS2-R11: markup.equals keeps writerWhen at line start, choice DS2-19", () => {
    const r = row("markup.equals");
    expect(r.writerWhen).toBe("at line start");
    expect(r.choice).toBe("DS2-19");
  });

  // T4: DS2-41 — the marker is written for depths 1 to 6; a larger depth goes to function form.
  it("DS2-41: heading.marker has writerWhen depths 1 to 6, the rest in function form", () => {
    const r = row("heading.marker");
    expect(r.writer).toBe("as-is");
    expect(r.writerWhen).toMatch(/from 1 to 6/);
    expect(r.writerWhen).toMatch(/function form/);
    expect(r.writerWhen).toMatch(/heading\.function-form/);
    expect(r.choice).toBe("DS2-41");
  });
});

describe("markup: what a line start is, and what keeps it (DS2-R26)", () => {
  const LINE_START_ROWS = [
    "markup.slash",
    "markup.dash",
    "markup.dot",
    "markup.equals",
    "markup.plus",
  ];

  // T3: parser.rs:50-61 — markup_exprs passes at_start to the first expression
  // and then sets it from whether a newline came before the next token, which
  // lex takes after skipping trivia (1862-1869); kind.rs:369-378 — a space and
  // a comment are trivia.
  it.each(LINE_START_ROWS)(
    "DS2-R26: %s says that a line start holds until the first expression, and that spaces and comments are trivia",
    (id) => {
      const r = row(id);
      expect(r.when).toMatch(/a line start is where the parser's at_start holds/);
      expect(r.when).toMatch(/until that expression/);
      expect(r.when).toMatch(/a space and a comment are trivia \(kind\.rs:369-378\)/);
      expect(r.when).toMatch(/so they do not end a line start/);
      expect(r.when).toMatch(
        /in markup a space is U\+0020, a tab or one of the seven newline characters \(lexer\.rs:1135-1139\)/,
      );
    },
  );

  it.each(LINE_START_ROWS)("DS2-R26: %s cites the lines that say what a line start is", (id) => {
    const r = row(id);
    expect(cites(r, PARSER, 40, 47)).toBe(true); // markup
    expect(cites(r, PARSER, 50, 61)).toBe(true); // markup_exprs
    expect(cites(r, PARSER, 119, 122)).toBe(true); // the markers, each if at_start
    expect(cites(r, PARSER, 185)).toBe(true); // after a list marker
    expect(cites(r, PARSER, 195)).toBe(true); // after an enum marker
    expect(cites(r, PARSER, 782)).toBe(true); // a content block
    expect(cites(r, PARSER, 1862, 1869)).toBe(true); // lex skips trivia
    expect(cites(r, KIND, 369, 378)).toBe(true);
    expect(cites(r, LEXER, 1135, 1139)).toBe(true);
  });

  // T4: DS2-R26 — the writer now holds the line start as the source does, so no
  // row's writerWhen changes in words and none names DS2-R26.
  it.each(LINE_START_ROWS)("DS2-R26: %s keeps its writerWhen and its choice", (id) => {
    expect(row(id).choice).not.toMatch(/DS2-R26/);
  });
});

describe("markup: two lists of the same kind (DS2-34)", () => {
  // T4: DS2-34 — Typst's grouping rule for lists, typst-realize lib.rs:1104-1121.
  it("DS2-34: markup.list-after-list states the grouping rule and cites typst-realize", () => {
    const r = row("markup.list-after-list");
    expect(r.context).toBe("markup-text");
    expect(r.chars).toEqual([]);
    expect(r.writer).toBe("other-form");
    expect(r.when).toMatch(/item/);
    expect(r.when).toMatch(/space/);
    expect(r.when).toMatch(/paragraph break/);
    expect(cites(r, REALIZE, 1104, 1121)).toBe(true);
  });

  // T4: DS2-34 — the writer's condition: nothing but white space, comments and labels since the last item.
  it("DS2-34: markup.list-after-list has DS2-34's condition, labels included, as writerWhen", () => {
    const r = row("markup.list-after-list");
    expect(r.writerWhen).toMatch(/same kind/);
    expect(r.writerWhen).toMatch(/same container/);
    expect(r.writerWhen).toMatch(/white space, comments, labels/);
    expect(r.choice).toMatch(/^DS2-34\b/);
  });
});

describe("markup: calls that add only a style, between two lists (DS2-53)", () => {
  // T4: DS2-53 — DS2-34's condition passes over the brackets of calls that add only a style.
  it("DS2-53: markup.list-after-list's writerWhen passes over the brackets of calls that add only a style, and names them", () => {
    const r = row("markup.list-after-list");
    expect(r.writerWhen).toBe(
      "since the last item of a list of the same kind in the same container, the serializer has written nothing but white space, comments, labels and the brackets of calls that add only a style: a tracked change's underline or strike around blocks, and the inline calls strong, emph, underline, strike, super, sub, link, text and highlight",
    );
    expect(r.choice).toBe("DS2-34; DS2-53");
  });

  // T3: the body of each such call enters the content with only a style added,
  // and a style ends a list's grouping only when it is for the list or for align.
  it("DS2-53: markup.list-after-list's when names the calls and cites their lines", () => {
    const r = row("markup.list-after-list");
    for (const call of [
      "underline",
      "strike",
      "strong",
      "emph",
      "link",
      "sub",
      "super",
      "highlight",
      "text(",
    ])
      expect([call, r.when.includes(call)]).toEqual([call, true]);
    expect(r.when).toMatch(/only a style added/);
    expect(cites(r, RULES, 114, 122)).toBe(true); // strong, emph
    expect(cites(r, RULES, 220, 233)).toBe(true); // link
    expect(cites(r, RULES, 534, 574)).toBe(true); // sub, super
    expect(cites(r, RULES, 576, 589)).toBe(true); // underline
    expect(cites(r, RULES, 606, 619)).toBe(true); // strike
    expect(cites(r, RULES, 621, 639)).toBe(true); // highlight
    expect(cites(r, TEXT_MOD, 923, 931)).toBe(true); // text(…)[…]
    expect(cites(r, REALIZE, 266, 278)).toBe(true); // a styled element's child, into the same sink
    expect(cites(r, REALIZE, 682, 684)).toBe(true); // a styled element's styles tested for interrupts
    expect(cites(r, REALIZE, 815, 833)).toBe(true); // only an interrupting element ends a grouping
    expect(cites(r, REALIZE, 1104, 1121)).toBe(true); // the list rule's interrupt: its own element or align
    expect(r.effect).toMatch(/underline or strike/);
  });

  // T4: DS2-53 changes one row; DS2-54 needs none, since an empty list writes
  // nothing. The rows added since are DS2-58's one, the five of DS2-56,
  // DS2-57 and DS2-61, and DS2-71's one.
  it("DS2-53, DS2-54: they add no row; with the seven added since the extraction holds 61 rows", () => {
    expect(data.rows.length).toBe(61);
  });
});

describe("markup: labels in the grouping of a list (DS2-34)", () => {
  // T4: DS2-34 — a label leaves no element; the tags around a labelled element are not members.
  it("DS2-34: markup.list-after-list says a label is no element and its tags are not in the grouping", () => {
    const r = row("markup.list-after-list");
    expect(r.when).toMatch(/label/);
    expect(r.when).toMatch(/tags/);
    expect(cites(r, EVAL_MARKUP, 52, 72)).toBe(true);
    expect(cites(r, REALIZE, 1108)).toBe(true); // tags: false
    expect(cites(r, REALIZE, 956, 972)).toBe(true); // taken out
    expect(cites(r, REALIZE, 978, 980)).toBe(true); // visited after the list
  });
});

describe("markup: where a list item's body ends (DS2-42)", () => {
  // T4: DS2-42 — the source's rule in three parts: line start, the column test, what a column is.
  it("DS2-42: markup.list-item-end states where an item starts, where its body ends, and what a column is", () => {
    const r = row("markup.list-item-end");
    expect(r.context).toBe("markup-text");
    expect(r.chars).toEqual([]);
    expect(r.writer).toBe("other-form");
    for (const part of [
      /only at a line start/,
      /start of a content block/,
      /right after a marker/,
      /at or to the left of the column of the item's marker/,
      /most recent newline character in the raw text/,
      /only in markup/,
    ])
      expect(r.when).toMatch(part);
  });

  // T4: DS2-42 — the lines the rule is read from.
  it("DS2-42: markup.list-item-end cites lexer.rs:66-71 and the parser's item, block and newline lines", () => {
    const r = row("markup.list-item-end");
    expect(cites(r, LEXER, 66, 71)).toBe(true);
    expect(cites(r, PARSER, 119, 121)).toBe(true);
    expect(cites(r, PARSER, 181, 198)).toBe(true);
    expect(cites(r, PARSER, 778, 786)).toBe(true);
    expect(cites(r, PARSER, 1573, 1591)).toBe(true);
    expect(cites(r, PARSER, 1854, 1886)).toBe(true);
  });

  // T4: DS2-42 — a child not right of its parent's marker is a sibling.
  it("DS2-42: markup.list-item-end's effect: a child not to the right of its parent's marker is a sibling", () => {
    const r = row("markup.list-item-end");
    expect(r.effect).toMatch(/sibling/);
    expect(r.effect).toMatch(/two spaces from the start of the line/);
    expect(r.effect).toMatch(/after a \[ in mid-line/);
  });

  // T4: DS2-42 — what the newline after [ is: block markup, a space element, dropped outside a paragraph.
  it("DS2-42: markup.list-item-end says what the newline after [ is", () => {
    const r = row("markup.list-item-end");
    expect(r.effect).toMatch(/space element/);
    expect(r.effect).toMatch(/outside a paragraph/);
    expect(cites(r, PARSER, 777, 785)).toBe(true);
    expect(cites(r, EVAL_MARKUP, 97, 103)).toBe(true);
    expect(cites(r, REALIZE, 764, 767)).toBe(true);
  });

  // T4: DS2-42 — the writer's condition and action in one sentence.
  it("DS2-42: markup.list-item-end has writerWhen a newline after [ and two spaces per level", () => {
    const r = row("markup.list-item-end");
    expect(r.writerWhen).toBe(
      "when a list in marker form is the first thing written inside a content block's [, a newline is written right after the [, and nested lists are indented two spaces per level from the start of the line",
    );
    expect(r.choice).toBe("DS2-42");
  });
});

describe("markup: where a list item ends, after trivia (DS2-58)", () => {
  // T3: parser.rs:1862-1878 — lex skips trivia and takes the column at the
  // first token that is not; lexer.rs:66-71 — a column counts every character
  // back to the newline, a comment's own included.
  it("DS2-58: markup.list-item-end says the token tested is the first that is not trivia, a comment's characters counted", () => {
    const r = row("markup.list-item-end");
    expect(r.when).toMatch(/the token whose column is tested is the first that is not trivia/);
    expect(r.when).toMatch(/a comment's characters count toward the column of what follows it/);
    expect(cites(r, PARSER, 1862, 1878)).toBe(true);
    expect(cites(r, LEXER, 66, 70)).toBe(true);
  });

  // T3: lexer.rs:142-145 — two newlines make a Parbreak; parser.rs:1584-1591 —
  // only StopParBreak stops at one, and an item's RequireColumn tests the column.
  it("DS2-58: markup.list-item-end says a blank line does not end an item", () => {
    const r = row("markup.list-item-end");
    expect(r.when).toMatch(/a blank line does not end an item/);
    expect(cites(r, LEXER, 142, 145)).toBe(true);
    expect(cites(r, PARSER, 1584, 1591)).toBe(true);
  });

  // T3: parser.rs:1831-1846 — leaving a mode restores the outer one and tests the pending token again.
  it("DS2-58: markup.list-item-end says the outer marker is tested again when a nested item ends", () => {
    const r = row("markup.list-item-end");
    expect(r.when).toMatch(/tested again against the outer marker's column/);
    expect(cites(r, PARSER, 1831, 1846)).toBe(true);
  });

  it("DS2-58: markup.list-item-end keeps its writerWhen and choice DS2-42", () => {
    expect(row("markup.list-item-end").choice).toBe("DS2-42");
  });

  // T4: DS2-58 — the row for #[] before such a comment.
  it("DS2-58: markup.comment-after-list is a markup-text row on the whole value, written in other form", () => {
    const r = row("markup.comment-after-list");
    expect(r.context).toBe("markup-text");
    expect(r.chars).toEqual([]);
    expect(r.writer).toBe("other-form");
  });

  it("DS2-58: markup.comment-after-list has writerWhen DS2-58's condition, choice DS2-58", () => {
    const r = row("markup.comment-after-list");
    expect(r.writerWhen).toBe(
      "when a block's text would start with a block comment and the last thing written before it, passing over white space and line comments, is an item of a list in marker form, the writer writes #[] first",
    );
    expect(r.choice).toBe("DS2-58");
  });

  // T3: kind.rs:369-378 — a comment is trivia and # is not; parser.rs:116,
  // 579-598, 713, 778-786 — # starts an embedded code expression and [ in code
  // a content block; typst-eval code.rs:328-336, markup.rs:86 — it evaluates
  // to the sequence of its empty markup.
  it("DS2-58: markup.comment-after-list says why the comment keeps the item and #[] ends it, and cites the lines", () => {
    const r = row("markup.comment-after-list");
    expect(r.when).toMatch(/a comment is trivia/);
    expect(r.when).toMatch(/to the right of the marker's column/);
    expect(r.when).toMatch(/# is not trivia/);
    expect(r.when).toMatch(/at column 0/);
    expect(r.effect).toMatch(/deepest last item/);
    expect(cites(r, KIND, 369, 378)).toBe(true);
    expect(cites(r, PARSER, 1862, 1878)).toBe(true);
    expect(cites(r, LEXER, 66, 71)).toBe(true);
    expect(cites(r, PARSER, 1585, 1591)).toBe(true);
    expect(cites(r, PARSER, 116)).toBe(true);
    expect(cites(r, PARSER, 579, 598)).toBe(true);
    expect(cites(r, PARSER, 713)).toBe(true);
    expect(cites(r, PARSER, 778, 786)).toBe(true);
    expect(cites(r, "crates/typst-eval/src/code.rs", 328, 336)).toBe(true);
    expect(cites(r, EVAL_MARKUP, 86)).toBe(true);
  });
});

describe("markup: an item of a list in function form (DS2-43)", () => {
  // T4: DS2-43 — how list and enum cast their positional arguments to items.
  it("DS2-43: markup.list-function-item states the cast, the one-element sequence and the depth style", () => {
    const r = row("markup.list-function-item");
    expect(r.context).toBe("markup-text");
    expect(r.chars).toEqual([]);
    expect(r.writer).toBe("other-form");
    for (const part of [
      /positional argument/,
      /exactly one item is taken as that item/,
      /new item's body/,
      /sequence of exactly one element is that element itself/,
      /style set on that body/,
    ])
      expect(r.when).toMatch(part);
  });

  // T4: DS2-43 — the lines the cast, the sequence and the depth are read from.
  it("DS2-43: markup.list-function-item cites list.rs, enum.rs, content/mod.rs, markup.rs:86 and lists.rs", () => {
    const r = row("markup.list-function-item");
    expect(cites(r, LIST, 166, 177)).toBe(true);
    expect(cites(r, ENUM, 245, 268)).toBe(true);
    expect(cites(r, CONTENT, 239, 248)).toBe(true);
    expect(cites(r, EVAL_MARKUP, 86)).toBe(true);
    expect(cites(r, LISTS, 34)).toBe(true);
    expect(cites(r, LISTS, 53)).toBe(true);
    expect(cites(r, LISTS, 146)).toBe(true);
  });

  // T4: DS2-43 — a child in marker form inside the brackets is one level down; one item alone is that item.
  it("DS2-43: markup.list-function-item's effect: the child is in the item, one level down", () => {
    const r = row("markup.list-function-item");
    expect(r.effect).toMatch(/one level down/);
    expect(r.effect).toMatch(/holds only one item is that item/);
  });

  // T4: DS2-43 — the writer's shape.
  it("DS2-43: markup.list-function-item has writerWhen DS2-43's shape, the child's first marker at column 0", () => {
    const r = row("markup.list-function-item");
    expect(r.writerWhen).toMatch(/the item's text, a newline/);
    expect(r.writerWhen).toMatch(/marker form with its first marker at column 0/);
    expect(r.writerWhen).toMatch(/then \]/);
    expect(r.choice).toBe("DS2-43");
  });
});

describe("markup: a single space at an edge (DS2-35, DS2-45)", () => {
  // T4: DS2-35, DS2-45 — the space's whole path: lexer, parser, comment, label.
  it("DS2-45: markup.edge-space's when names the paragraph break, the trivia, the comment and the label", () => {
    const r = row("markup.edge-space");
    expect(r.when).toMatch(/paragraph-break token/);
    expect(r.when).toMatch(/trivia outside the body/);
    expect(r.when).toMatch(/comment leaves nothing/);
    expect(r.when).toMatch(/not a space, a paragraph break or a tag/);
    expect(cites(r, LEXER, 133, 148)).toBe(true);
    expect(cites(r, PARSER, 171, 188)).toBe(true);
    expect(cites(r, AST, 456)).toBe(true);
    expect(cites(r, KIND, 369, 378)).toBe(true);
    expect(cites(r, EVAL_MARKUP, 52, 72)).toBe(true);
  });

  // T4: DS2-35, DS2-45 — a markup space is a space element; collapsing drops it at its range's edges.
  it("DS2-45: markup.edge-space's effect: a space element, a text element, and space collapsing", () => {
    const r = row("markup.edge-space");
    expect(r.effect).toMatch(/space element/);
    expect(r.effect).toMatch(/text element/);
    expect(r.effect).toMatch(/at the start and at the end of its range/);
    expect(r.effect).toMatch(/tags/);
    expect(cites(r, EVAL_MARKUP, 89, 103)).toBe(true);
    expect(cites(r, SPACES, 23, 75)).toBe(true);
    expect(cites(r, SPACES, 78, 100)).toBe(true);
  });

  // T4: DS2-50 — the writer's condition is cases 1 to 3 of DS2-50 with its
  // "nothing between" clause; it differs from the source's, so the row carries
  // it (DS2-R12). DS2-35, DS2-45, DS2-46 and DS2-48 are cases of it.
  it("DS2-50: markup.edge-space has writerWhen cases 1 to 3 of DS2-50, choice DS2-35; DS2-45; DS2-46; DS2-48; DS2-50", () => {
    const r = row("markup.edge-space");
    expect(r.writerWhen).toBe(
      "a single space from document text that has, on either side of it, with nothing between but comments, labels, the brackets of inline calls and nodes that write nothing: the start or the end of a paragraph, a heading body, a list item's text, a table cell's content or a footnote's content; a line break; or, when the space comes before it, a footnote call",
    );
    expect(r.choice).toBe("DS2-35; DS2-45; DS2-46; DS2-48; DS2-50");
  });

  // T4: DS2-50 — the body of each inline call enters the paragraph with only
  // styles added, so a call's bracket is not an edge.
  it("DS2-50: markup.edge-space's when says an inline call's body enters the content with only a style, citing each call's rule", () => {
    const r = row("markup.edge-space");
    expect(r.when).toMatch(/only a style/);
    expect(cites(r, RULES, 114, 122)).toBe(true); // strong, emph
    expect(cites(r, RULES, 220, 233)).toBe(true); // link
    expect(cites(r, RULES, 534, 574)).toBe(true); // sub, super
    expect(cites(r, RULES, 576, 589)).toBe(true); // underline
    expect(cites(r, RULES, 606, 619)).toBe(true); // strike
    expect(cites(r, RULES, 621, 639)).toBe(true); // highlight
    expect(cites(r, TEXT_MOD, 923, 931)).toBe(true); // text(…)[…] is its body, styled
    expect(cites(r, REALIZE, 266, 278)).toBe(true); // a styled child is walked into the same sink
    expect(cites(r, REALIZE, 1191, 1194)).toBe(true); // one collapsing pass per paragraph
  });

  // T4: DS2-50 — case 1's wider edges: a table cell's content, a footnote's
  // content, the bodies of align and par, and the function forms.
  it("DS2-50: markup.edge-space's when names a table cell, a footnote, align, par and the function forms", () => {
    const r = row("markup.edge-space");
    for (const part of [/table cell/, /footnote's/, /align/, /par\(/, /function form/])
      expect(r.when).toMatch(part);
    expect(cites(r, LAYOUT_GRID, 55)).toBe(true); // a cell is laid out as a fragment
    expect(cites(r, FLOW, 145, 154)).toBe(true); // a fragment is realized by itself
    expect(cites(r, RULES, 392, 402)).toBe(true); // the footnote entry
    expect(cites(r, COMPOSE, 604, 616)).toBe(true); // the entry laid out as a fragment
    expect(cites(r, RULES, 671, 672)).toBe(true); // align's body gets an alignment style
    expect(cites(r, REALIZE, 1071)).toBe(true); // which interrupts the paragraph
    expect(cites(r, INLINE, 99, 106)).toBe(true); // par's body realized as a paragraph
    expect(cites(r, REALIZE, 806, 809)).toBe(true); // and collapsed
    expect(cites(r, PARSER, 777, 785)).toBe(true); // a content block keeps its edge trivia
  });

  // T4: DS2-48 — the end of a list item's text is an edge whether or not a child list follows.
  it("DS2-48: markup.edge-space's when names the end of an item's text before a child list, in both forms", () => {
    const r = row("markup.edge-space");
    expect(r.when).toMatch(/child list/);
    expect(r.when).toMatch(/marker form/);
    expect(r.when).toMatch(/function form/);
    expect(cites(r, PARSER, 181, 188)).toBe(true); // the item's body goes on past the newline
    expect(cites(r, PARSER, 1573, 1591)).toBe(true); // the column test
    expect(cites(r, PARSER, 1854, 1886)).toBe(true);
    expect(cites(r, PARSER, 119, 121)).toBe(true); // an item starts at a line start
    expect(cites(r, REALIZE, 1046, 1073)).toBe(true); // the paragraph grouping and what interrupts it
    expect(cites(r, REALIZE, 905, 909)).toBe(true); // trailing non-triggers are trimmed
  });

  // T4: DS2-50 — case 3: a footnote call is weak spacing, then the number.
  it("DS2-50: markup.edge-space's effect: the weak spacing before a footnote's number removes a space before the call", () => {
    const r = row("markup.edge-space");
    expect(r.when).toMatch(/footnote call/);
    expect(r.effect).toMatch(/weak spacing/);
    expect(r.effect).toMatch(/fractional spacing/);
    expect(cites(r, RULES, 385, 390)).toBe(true); // the footnote call's rule
    expect(cites(r, SPACING, 68, 73)).toBe(true); // zero-width weak spacing
    expect(cites(r, SPACES, 81, 86)).toBe(true); // weak or fractional spacing is destructive
  });

  // T4: DS2-46 — a line break is a backslash before white space, and it evaluates to the line-break element.
  it("DS2-46: markup.edge-space's when names a space next to a line break and cites the token and the element", () => {
    const r = row("markup.edge-space");
    expect(r.when).toMatch(/line break/);
    expect(cites(r, LEXER, 542, 543)).toBe(true); // the line-break token
    expect(cites(r, AST, 390)).toBe(true); // the token as an expression
    expect(cites(r, EVAL_MARKUP, 105, 111)).toBe(true); // the line-break element
  });

  // T4: DS2-46 — space collapsing: a line break is destructive, a text element supportive.
  it("DS2-46: markup.edge-space's effect: a line break discards a space before and after it; a text element is kept", () => {
    const r = row("markup.edge-space");
    expect(r.effect).toMatch(/destructive/);
    expect(r.effect).toMatch(/before it and right after it/);
    expect(r.effect).toMatch(/supportive/);
    expect(cites(r, SPACES, 44, 50)).toBe(true); // a kept space before a destructive element is removed
    expect(cites(r, SPACES, 52, 58)).toBe(true); // a space after one is not kept
    expect(cites(r, SPACES, 87, 94)).toBe(true); // a line break is destructive
    expect(cites(r, SPACES, 95, 98)).toBe(true); // everything else is supportive
  });

  // T4: DS2-35 — markup.other's mention of this row stays true.
  it("DS2-35: markup.other still names a single space not at an edge of markup.edge-space", () => {
    expect(row("markup.other").when).toMatch(
      /a single space not at an edge of row markup\.edge-space/,
    );
  });
});

describe("markup: two single spaces that meet (DS2-50)", () => {
  // T4: DS2-50 case 4 — a row of its own, not markup.space-run.
  it("DS2-50: markup.space-after-space is a markup-text row for a space, written in other form", () => {
    const r = row("markup.space-after-space");
    expect(r.context).toBe("markup-text");
    expect(r.chars).toEqual([" "]);
    expect(r.writer).toBe("other-form");
  });

  // T4: DS2-50 — a space element is kept only right after a supportive element.
  it("DS2-50: markup.space-after-space: a second space element right after a kept one is dropped, the first one's styles kept", () => {
    const r = row("markup.space-after-space");
    expect(r.when).toMatch(/kept/);
    expect(r.effect).toMatch(/dropped/);
    expect(r.effect).toMatch(/styles of the first/);
    expect(cites(r, SPACES, 19, 20)).toBe(true); // adjacent spaces collapse as one
    expect(cites(r, SPACES, 23, 75)).toBe(true); // collapse_spaces
    expect(cites(r, SPACES, 52, 58)).toBe(true); // kept only after a supportive element
  });

  // T4: DS2-50 — what may stand between the two: tags, a style boundary, a comment, a label.
  it("DS2-50: markup.space-after-space's when names tags, a style boundary, a comment and a label", () => {
    const r = row("markup.space-after-space");
    for (const part of [/tag/, /style boundary/, /comment/, /label/]) expect(r.when).toMatch(part);
    expect(cites(r, SPACES, 79, 80)).toBe(true); // a tag is invisible
    expect(cites(r, REALIZE, 275, 278)).toBe(true); // a style boundary leaves no element
    expect(cites(r, AST, 456)).toBe(true); // a comment casts to nothing
    expect(cites(r, KIND, 369, 378)).toBe(true);
    expect(cites(r, EVAL_MARKUP, 52, 72)).toBe(true); // a label is not put into the content
  });

  // T4: DS2-50 case 4 — the writer's condition, with the "nothing between" clause.
  it("DS2-50: markup.space-after-space has writerWhen case 4 of DS2-50, choice DS2-50", () => {
    const r = row("markup.space-after-space");
    expect(r.writerWhen).toBe(
      "a single space from document text that has on its left, with nothing between but comments, labels, the brackets of inline calls and nodes that write nothing, another single space that was written plain",
    );
    expect(r.choice).toBe("DS2-50");
  });

  // T4: DS2-17, DS2-50 — this row is not markup.space-run, which is one white-space token.
  it("DS2-17: markup.space-run is still two or more spaces in a row, one white-space token", () => {
    const r = row("markup.space-run");
    expect(r.when).toBe("two or more in a row (lexer.rs:134-148)");
    expect(r.effect).toBe("read as one white-space token");
  });

  // T4: DS2-50 — markup.other names a single space neither row covers.
  it("DS2-50: markup.other names a single space not covered by markup.edge-space or markup.space-after-space", () => {
    const r = row("markup.other");
    expect(r.when).toMatch(/markup\.edge-space/);
    expect(r.when).toMatch(/markup\.space-after-space/);
    expect(r.chars).toContain(" ");
    expect(r.writer).toBe("as-is");
  });

  // T4: DS2-50 — the text-stop table's U+0020 is covered by every row about a space.
  it("DS2-50: the text-stop table lists markup.space-after-space among the rows for U+0020", () => {
    const covered = (
      data as unknown as { _generated: { textStopTable: { coveredBy: Record<string, string[]> } } }
    )._generated.textStopTable.coveredBy[" "];
    expect(covered).toEqual([
      "markup.space-run",
      "markup.edge-space",
      "markup.space-after-space",
      "markup.other",
    ]);
  });
});

describe("markup: a newline in a heading (DS2-R16)", () => {
  // T4: DS2-R16 — a newline ends a heading in its own markup; inside a content
  // block within the heading it does not (parser.rs:780, AtNewline::Continue).
  it("DS2-R16: markup.newline's effect: a newline ends a heading only in the heading's own markup", () => {
    const r = row("markup.newline");
    expect(r.effect).toMatch(/in the heading's own markup/);
    expect(r.effect).toMatch(/inside a content block within the heading/);
    expect(cites(r, PARSER, 172)).toBe(true);
    expect(cites(r, PARSER, 780)).toBe(true);
  });

  // T4: DS2-R16 — nothing else in the row changes.
  it("DS2-R16: markup.newline keeps its when, writer and chars", () => {
    const r = row("markup.newline");
    expect(r.when).toBe("anywhere (lexer.rs:1137)");
    expect(r.writer).toBe("other-form");
    expect(r.chars).toEqual(["\n", "\u000B", "\u000C", "\r", "\u0085", " ", " "]);
    expect(r.writerWhen).toBeUndefined();
  });
});

describe("heading: function form and a label in the body (DS2-41, DS2-R15)", () => {
  // T4: DS2-R12, DS2-41 — function form's when is already the writer's condition, so no writerWhen.
  it("DS2-41: heading.function-form has no writerWhen (DS2-R12)", () => {
    const r = row("heading.function-form");
    expect(r.writerWhen).toBeUndefined();
    expect(r.choice).toBeUndefined();
  });

  // T4: DS2-R15 (1) — a label directly in the heading's own markup ends it; one in a content block does not.
  it("DS2-R15: heading.body-label: a label directly in the heading's own markup, not one inside a content block", () => {
    const r = row("heading.body-label");
    expect(r.when).toMatch(/directly in the heading's own markup/);
    expect(r.when).toMatch(/inside a content block within the heading/);
    expect(r.writer).toBe("other-form");
    expect(cites(r, PARSER, 171, 178)).toBe(true);
    expect(cites(r, PARSER, 778, 786)).toBe(true);
  });
});

describe("positive integer: from 1 to 2^32 − 1 (DS2-11, DS2-40; DS2-P9)", () => {
  // T4: DS2-40 — the writer writes an integer from 1 to 2^32 − 1.
  it("DS2-40: integer.decimal has writerWhen from 1 to 2^32 − 1", () => {
    const r = row("integer.decimal");
    expect(r.writer).toBe("as-is");
    expect(r.writerWhen).toBe("from 1 to 2^32 − 1");
    expect(r.choice).toBe("DS2-40");
  });

  // T4: DS2-11, DS2-P9 — zero and negatives are refused by the NonZeroUsize cast.
  it("DS2-P9: integer.not-positive names the four NonZeroUsize arguments and the cast", () => {
    const r = row("integer.not-positive");
    expect(r.context).toBe("positive-integer");
    expect(r.chars).toEqual([]);
    expect(r.writer).toBe("leave-out"); // DS2-11
    expect(r.writerWhen).toBeUndefined();
    for (const word of [/zero/, /negative/, /columns/, /colspan/, /rowspan/, /depth/])
      expect(r.when).toMatch(word);
    expect(r.effect).toMatch(/number must be positive/);
    expect(cites(r, TABLE, 141)).toBe(true); // columns: TrackSizings
    expect(cites(r, GRID, 461)).toBe(true); // the count arm
    expect(cites(r, TABLE, 749)).toBe(true); // colspan
    expect(cites(r, TABLE, 753)).toBe(true); // rowspan
    expect(cites(r, HEADING, 106)).toBe(true); // depth
    expect(cites(r, INT, 556, 567)).toBe(true); // the cast
  });

  // T4: DS2-P9 — Rust's two conversions: i64 to usize fails for a negative; usize to NonZero for zero.
  it("DS2-P9: integer.not-positive cites Rust's two conversions", () => {
    const r = row("integer.not-positive");
    expect(cites(r, CONVERT_NUM, 262, 282)).toBe(true); // 64-bit: lower bound only
    expect(cites(r, CONVERT_NUM, 308, 330)).toBe(true); // 16- and 32-bit: both bounds
    expect(cites(r, CONVERT_NUM, 542, 559)).toBe(true); // usize to NonZero
    expect(cites(r, CONVERT_NUM, 567)).toBe(true);
    expect(cites(r, NONZERO, 401, 404)).toBe(true);
    expect(cites(r, NICHE, 129)).toBe(true);
  });

  // T4: DS2-40 — the source's limit depends on the target; the writer's is 2^32 − 1.
  it("DS2-40: integer.too-large states the 16-, 32- and 64-bit conditions, writerWhen above 2^32 − 1", () => {
    const r = row("integer.too-large");
    expect(r.context).toBe("positive-integer");
    expect(r.chars).toEqual([]);
    expect(r.writer).toBe("leave-out");
    expect(r.when).toMatch(/16- or 32-bit/);
    expect(r.when).toMatch(/64-bit/);
    expect(r.when).toMatch(/usize::MAX/);
    expect(r.effect).toMatch(/number too large/);
    expect(r.writerWhen).toBe("above 2^32 − 1");
    expect(r.choice).toBe("DS2-40");
    expect(cites(r, INT, 564, 565)).toBe(true);
    expect(cites(r, CONVERT_NUM, 262, 282)).toBe(true);
    expect(cites(r, CONVERT_NUM, 308, 330)).toBe(true);
  });

  // T4: DS2-40 — integer.overflow keeps the source's condition; the writer's is wider.
  it("DS2-40: integer.overflow keeps the 64-bit signed condition, writerWhen above 2^32 − 1", () => {
    const r = row("integer.overflow");
    expect(r.when).toMatch(/64-bit signed integer/);
    expect(r.writer).toBe("leave-out");
    expect(r.writerWhen).toBe("above 2^32 − 1");
    expect(r.choice).toBe("DS2-40");
  });
});

describe("table: how a table places its cells (DS2-56, DS2-57, DS2-61)", () => {
  const RESOLVE = LIB + "layout/grid/resolve.rs";
  const LAYOUTER = "crates/typst-layout/src/grid/layouter.rs";
  const TABLE_ROWS = [
    "table.cell-order",
    "table.span-past-columns",
    "table.span-over-cell",
    "table.rowspan-rows",
    "table.colspan-size",
  ];

  // T4: DS2-56, DS2-57, DS2-61 — rows on the cells' placement, beside the
  // spans and the column count the positive-integer writer writes.
  it.each(TABLE_ROWS)(
    "%s is a positive-integer row on the whole value, written in other form",
    (id) => {
      const r = row(id);
      expect(r.context).toBe("positive-integer");
      expect(r.chars).toEqual([]);
      expect(r.writer).toBe("other-form");
    },
  );

  // T3: resolve.rs:1059, 2185-2215, 2314-2373 — cells in order into the next
  // free position, never moved; 1512-1532 — a span marks what it covers;
  // 1409-1410 — the index becomes a column and a row; 1467-1491, 1666-1700 —
  // the positions left over are filled with empty cells.
  it("DS2-56: table.cell-order says how cells are placed and what fills the rest, and cites the lines", () => {
    const r = row("table.cell-order");
    expect(r.when).toMatch(/into the first free position/);
    expect(r.when).toMatch(/never looks at the cell's colspan/);
    expect(r.when).toMatch(/a row span from above/);
    expect(r.when).toMatch(/filled with empty cells/);
    expect(cites(r, RESOLVE, 1059)).toBe(true);
    expect(cites(r, RESOLVE, 2185, 2198)).toBe(true);
    expect(cites(r, RESOLVE, 2207, 2215)).toBe(true);
    expect(cites(r, RESOLVE, 2314, 2373)).toBe(true);
    expect(cites(r, RESOLVE, 1409, 1410)).toBe(true);
    expect(cites(r, RESOLVE, 1512, 1532)).toBe(true);
    expect(cites(r, RESOLVE, 1467, 1491)).toBe(true);
    expect(cites(r, RESOLVE, 1666, 1700)).toBe(true);
  });

  it("DS2-56: table.cell-order has writerWhen every row written full, choice DS2-56", () => {
    const r = row("table.cell-order");
    expect(r.writerWhen).toBe(
      "every row is written full: after a row's own cells, one empty cell for each of its columns that no cell of its own and no row span from above covers",
    );
    expect(r.choice).toBe("DS2-56");
    expect(r.effect).toMatch(/move/);
  });

  // T3: resolve.rs:1412-1418 — the colspan error; 1512-1530 — the overlap error.
  it("DS2-57: table.span-past-columns is the colspan error of resolve.rs:1412-1418, with no writerWhen", () => {
    const r = row("table.span-past-columns");
    expect(r.effect).toMatch(/cell's colspan would cause it to exceed the available column\(s\)/);
    expect(r.writerWhen).toBeUndefined();
    expect(cites(r, RESOLVE, 1409, 1418)).toBe(true);
  });

  it("DS2-57: table.span-over-cell is the overlap error of resolve.rs:1512-1530, with no writerWhen", () => {
    const r = row("table.span-over-cell");
    expect(r.effect).toMatch(/cell would span a previously placed cell/);
    expect(r.writerWhen).toBeUndefined();
    expect(cites(r, RESOLVE, 1512, 1530)).toBe(true);
  });

  // T3: resolve.rs:710-714 — the rows are the larger of those given and those needed.
  it("DS2-57: table.rowspan-rows says a row span past the last row adds rows; writerWhen the rows left", () => {
    const r = row("table.rowspan-rows");
    expect(r.when).toMatch(/the larger of the rows given and the rows needed/);
    expect(r.writerWhen).toBe(
      "a row span is at most the rows left in the table, from the cell's own row to the last",
    );
    expect(r.choice).toBe("DS2-57");
    expect(cites(r, RESOLVE, 710, 714)).toBe(true);
    expect(cites(r, RESOLVE, 1421, 1426)).toBe(true);
  });

  // T3: resolve.rs:1068-1084, 1421-1426, 1467-1491 — storage of columns × rows;
  // layouter.rs:255-260, 269 — a width per column and a visit to every position.
  it("DS2-61: table.colspan-size says what the grid allocates; writerWhen a column span of at most 1000", () => {
    const r = row("table.colspan-size");
    expect(r.when).toMatch(/one track for each column/);
    expect(r.when).toMatch(/columns times rows/);
    expect(r.writerWhen).toBe("a column span is at most 1000");
    expect(r.choice).toBe("DS2-61");
    expect(cites(r, RESOLVE, 1068, 1084)).toBe(true);
    expect(cites(r, RESOLVE, 1421, 1426)).toBe(true);
    expect(cites(r, RESOLVE, 1467, 1491)).toBe(true);
    expect(cites(r, RESOLVE, 724, 730)).toBe(true);
    expect(cites(r, LAYOUTER, 255, 260)).toBe(true);
    expect(cites(r, LAYOUTER, 269)).toBe(true);
  });
});

describe("bare length: what each argument accepts (DS2-13, DS2-14, DS2-15, DS2-18)", () => {
  // T4: DS2-12 — page width and height take a length or auto, not a ratio.
  it("DS2-12: length.page-size: page width and height take a length or auto; a ratio is refused", () => {
    const r = row("length.page-size");
    expect(r.context).toBe("bare-length");
    expect(r.chars).toEqual([]);
    expect(r.writer).toBe("as-is");
    expect(r.when).toMatch(/width/);
    expect(r.when).toMatch(/height/);
    expect(r.when).toMatch(/auto/);
    expect(r.when).toMatch(/ratio/);
    expect(cites(r, PAGE, 88)).toBe(true);
    expect(cites(r, PAGE, 103)).toBe(true);
    expect(cites(r, VALUE, 622)).toBe(true);
  });

  // T4: DS2-18 — a margin takes a ratio in Typst; the writer leaves a % margin out for an ODF reason.
  it("DS2-18: length.page-margin takes length, ratio, relative length or auto; % left out", () => {
    const r = row("length.page-margin");
    expect(r.context).toBe("bare-length");
    expect(r.writer).toBe("as-is");
    for (const word of [/a length/, /a ratio/, /a relative length/, /auto/])
      expect(r.when).toMatch(word);
    expect(r.writerWhen).toMatch(/%/);
    expect(r.choice).toBe("DS2-18");
    expect(cites(r, PAGE, 168)).toBe(true);
    expect(cites(r, VALUE, 625, 629)).toBe(true);
  });

  // T4: DS2-12 — a table column takes auto, a length, a ratio, a relative length or a fraction.
  it("DS2-12: length.table-column takes auto, length, ratio, relative length or fraction", () => {
    const r = row("length.table-column");
    expect(r.context).toBe("bare-length");
    expect(r.writer).toBe("as-is");
    for (const word of [/auto/, /a length/, /a ratio/, /a relative length/, /a fraction/])
      expect(r.when).toMatch(word);
    expect(cites(r, GRID, 462)).toBe(true);
    expect(cites(r, CONTAINER, 518, 520)).toBe(true);
  });
});

describe("bare length: the writer's condition on each row (DS2-11, DS2-51)", () => {
  // T4: DS2-11 (typst-emitter-construction.md 5.2) — the length writer writes an ODF length
  // whose unit is pt, mm, cm or in, with or without a leading -; pc and px go
  // through DS2-44 and DS2-47. T1: ODF 1.4's length is
  // -?([0-9]+(\.[0-9]*)?|\.[0-9]+) and one of cm mm in pt pc px
  // (OpenDocument-v1.4-schema.rng:6951-6955). DS2-51 gives each of the six rows
  // the part of that condition it is about, since each row's when is Typst's
  // and wider (DS2-R12).
  it.each([
    ["length.sign", "a leading - or no sign; U+2212 is left out", "DS2-11; DS2-13; DS2-51"],
    // T4: DS2-60 adds the bound of 30 digits before the point, and its ruling to the choice.
    [
      "length.number",
      "ODF's number: ASCII digits with an optional . and ASCII digits after it, which may be none, or a . and ASCII digits; no exponent; at most 30 digits before the decimal point, leading zeros among them, in the number as written, which for pc and px is core's form",
      "DS2-11; DS2-51; DS2-60",
    ],
    ["length.unit-suffix", "pt, mm, cm or in, with nothing after it", "DS2-11; DS2-51"],
    [
      "length.other-suffix",
      "pc or px, written in another form; any other suffix is left out",
      "DS2-11; DS2-44; DS2-47; DS2-51",
    ],
    ["length.page-size", "a length; auto is not written from a document value", "DS2-11; DS2-51"],
    ["length.table-column", "a length", "DS2-11; DS2-51"],
  ])("DS2-51: %s has writerWhen %j, choice %s", (id, writerWhen, choice) => {
    const r = row(id);
    expect(r.context).toBe("bare-length");
    expect(r.writerWhen).toBe(writerWhen);
    expect(r.choice).toBe(choice);
  });

  // T4: DS2-51 — no row's when changes: each still states Typst's condition.
  // DS2-60 then adds to length.number's when what the lines on the bound say;
  // that row is checked in the part on DS2-60.
  it.each([
    [
      "length.sign",
      "before the number: a token of its own (lexer.rs:883), read inside an argument list as a unary operator (parser.rs:610-621)",
    ],
    [
      "length.unit-suffix",
      "directly after the number: the run of ASCII letters, digits and % that follows it (lexer.rs:1003) is one of these",
    ],
    [
      "length.other-suffix",
      "directly after the number, a suffix that is not among those of row length.unit-suffix, as pc or px",
    ],
    [
      "length.page-size",
      "the value given to page's width or height, each declared Smart<Length> (page.rs:81-88, 97-103): it takes auto or a length (auto.rs:241-243, 255-262; value.rs:592-595, 622); pt, mm, cm and in make a length (value.rs:100-106; abs.rs:242-245; length.rs:207-210), and a ratio (%, value.rs:111), a relative length or a fraction (fr, value.rs:110) is not one and is refused",
    ],
    [
      "length.table-column",
      "an item of the array given to table's columns (table.rs:139-141): each is cast to Sizing (grid/mod.rs:462), which takes auto, a Rel<Length> or an Fr (container.rs:468-479, 511-521), so auto, a length, a ratio, a relative length (value.rs:625-629) or a fraction (value.rs:630; auto.rs:48-49); the grid's docs list the same three kinds of track size (grid/mod.rs:39-58)",
    ],
  ])("DS2-51: %s keeps its when", (id, when) => {
    expect(row(id).when).toBe(when);
  });

  // T4: DS2-18, DS2-51 — length.page-margin keeps its writerWhen and choice.
  it("DS2-18: length.page-margin keeps writerWhen and choice DS2-18", () => {
    const r = row("length.page-margin");
    expect(r.writerWhen).toBe("the margin is a length; a margin given in % is left out");
    expect(r.choice).toBe("DS2-18");
  });

  // T4: DS2-15, DS2-51 — length.trailing-dot is not changed.
  it("DS2-15: length.trailing-dot has no writerWhen and keeps its when", () => {
    const r = row("length.trailing-dot");
    expect(r.writerWhen).toBeUndefined();
    expect(r.choice).toBeUndefined();
    expect(r.writer).toBe("other-form");
    expect(r.when).toBe(
      "a . directly after the digits and directly before the unit's letters, as in 21.cm: the . is followed by an identifier start, so it is not read as a decimal point (lexer.rs:986-992)",
    );
  });

  // T4: DS2-11 (typst-emitter-construction.md 5.3) — the font-size writer writes String(n)
  // with an optional leading -, never U+2212, though Typst's sign takes both
  // (lexer.rs:883): the same difference as length.sign's.
  it("DS2-11: font-size.sign has writerWhen a leading - or no sign, choice DS2-11, and keeps its when", () => {
    const r = row("font-size.sign");
    expect(r.writerWhen).toBe("a leading - or no sign; U+2212 is left out");
    expect(r.choice).toBe("DS2-11");
    expect(r.chars).toEqual(["-", "−"]);
    expect(r.when).toBe(
      "before the number: a token of its own (lexer.rs:883), read inside an argument list as a unary operator (parser.rs:610-621)",
    );
  });
});

describe("bare length and font size: the bound (DS2-60)", () => {
  const ABS = LIB + "layout/abs.rs";
  const FRAME = LIB + "layout/frame.rs";
  const SCALAR = "crates/typst-utils/src/scalar.rs";
  const SHAPING = "crates/typst-layout/src/inline/shaping.rs";
  const LINE = "crates/typst-layout/src/inline/line.rs";
  const DISTRIBUTE = "crates/typst-layout/src/flow/distribute.rs";
  const LAYOUTER = "crates/typst-layout/src/grid/layouter.rs";
  const PDF_CONVERT = "crates/typst-pdf/src/convert.rs";
  const PDF_UTIL = "crates/typst-pdf/src/util.rs";

  // T4: DS2-51 — Typst's condition on the number, as it stood, comes first.
  it("DS2-51, DS2-60: length.number's when keeps Typst's condition on the number, then says what the bound's lines say", () => {
    const r = row("length.number");
    expect(
      r.when.startsWith(
        "the number of a length: ASCII digits, with a . and more ASCII digits only when the . is not followed by another . or by an identifier start (lexer.rs:976-992), or a . followed by ASCII digits (857, 984-985); an e or E starts an exponent unless the next two characters are em (995-999); ",
      ),
    ).toBe(true);
    for (const part of [
      /raw scale, 127 for pt, 360 for mm, 3600 for cm and 9144 for in/,
      /64-bit float that keeps an infinite value/,
      /a frame whose size is not finite fails an assertion, which ends the process/,
      /cannot expand into infinite width/,
      /in PDF export a page's width and height are converted to a 32-bit float/,
      /not among the texts at the pin/,
    ])
      expect(r.when).toMatch(part);
  });

  // T3: abs.rs:31-32, 265-273 — the raw scale; scalar.rs:24-31 — infinity is kept;
  // frame.rs:38-39 — the assertion; the margins' and the columns' lines; the PDF conversion.
  it("DS2-60: length.number cites the lines on the scale, the frame, the margins, the columns and PDF export", () => {
    const r = row("length.number");
    expect(cites(r, ABS, 31, 32)).toBe(true);
    expect(cites(r, ABS, 265, 273)).toBe(true);
    expect(cites(r, SCALAR, 24, 31)).toBe(true);
    expect(cites(r, FRAME, 38, 39)).toBe(true);
    expect(cites(r, LINE, 615, 616)).toBe(true);
    expect(cites(r, DISTRIBUTE, 556, 559)).toBe(true);
    expect(cites(r, FLOW, 124, 125)).toBe(true);
    expect(cites(r, LAYOUTER, 249, 250)).toBe(true);
    expect(cites(r, PDF_CONVERT, 107, 116)).toBe(true);
    expect(cites(r, PDF_UTIL, 117, 121)).toBe(true);
  });

  it("DS2-60: font-size.number has writerWhen its value without its sign below 10^30, choice DS2-60", () => {
    const r = row("font-size.number");
    expect(r.writerWhen).toBe(
      "a number of the form of when, whose value without its sign is below 10^30",
    );
    expect(r.choice).toBe("DS2-60");
  });

  // T3: shaping.rs:468-469 — a run's width is the sum of its glyphs' advances at
  // their size; abs.rs:224-226 — the sum is not checked; shaping.rs:332-336 and
  // frame.rs:38-39 — the run's frame asserts a finite size.
  it("DS2-60: font-size.number's when says how a size reaches the frame's assertion, and cites the lines", () => {
    const r = row("font-size.number");
    expect(r.when).toMatch(/sum of each glyph's advance at its size/);
    expect(r.when).toMatch(/a sum that is not checked/);
    expect(r.when).toMatch(/ends the process/);
    expect(cites(r, ABS, 31, 32)).toBe(true);
    expect(cites(r, ABS, 224, 226)).toBe(true);
    expect(cites(r, SHAPING, 468, 469)).toBe(true);
    expect(cites(r, SHAPING, 1098)).toBe(true);
    expect(cites(r, SHAPING, 332, 336)).toBe(true);
    expect(cites(r, FRAME, 38, 39)).toBe(true);
  });
});

describe("heading in function form (DS2-22)", () => {
  // T4: DS2-22 — the writer writes depth:, the field the = run sets; level is another field.
  it("DS2-22: heading.function-form: depth is the = run's field; a set level replaces offset + depth", () => {
    const r = row("heading.function-form");
    expect(r.context).toBe("heading-marker");
    expect(r.writer).toBe("as-is");
    expect(r.when).toMatch(/depth/);
    expect(r.effect).toMatch(/level/);
    expect(r.effect).toMatch(/offset \+ depth/);
    expect(cites(r, HEADING, 96)).toBe(true);
    expect(cites(r, HEADING, 101, 106)).toBe(true);
    expect(cites(r, HEADING, 230, 235)).toBe(true);
  });
});

describe("identifier: the alignment words (DS2-24)", () => {
  // T4: DS2-24 — the five words are the global names prelude binds to the five horizontal alignments.
  it("DS2-24: identifier.alignment cites the lines that bind the five words", () => {
    const r = row("identifier.alignment");
    expect(r.chars).toEqual(["left", "right", "center", "start", "end"]);
    expect(cites(r, LIBRARY, 387, 391)).toBe(true);
    expect(cites(r, ALIGN, 178, 182)).toBe(true);
    expect(cites(r, ALIGN, 297, 304)).toBe(true);
    expect(r.effect).toMatch(/horizontal alignment/);
  });

  // T4: DS2-24 — which names are bound is now among the texts; what they leave open stays open.
  it("DS2-24: identifier.other says how a name is looked up and what stays open", () => {
    const r = row("identifier.other");
    expect(r.effect).not.toMatch(/not among the texts at the pin/);
    expect(r.effect).toMatch(/unknown variable/);
    expect(r.effect).toMatch(/do not settle/);
    expect(cites(r, SCOPE, 46, 57)).toBe(true);
    expect(cites(r, LIBRARY, 329, 354)).toBe(true);
  });
});

describe("markup: a U+FEFF that opens a file's text (DS2-71)", () => {
  // T3: typst-kit files.rs:209-210 — a file's bytes lose one leading EF BB BF,
  // the UTF-8 form of U+FEFF, before the source is made (213-223; 150-151).
  const FILES = "crates/typst-kit/src/files.rs";

  it("DS2-71: markup.file-start is a markup-text row for U+FEFF, parsed from the byte string at files.rs:209", () => {
    const r = row("markup.file-start");
    expect(r.context).toBe("markup-text");
    expect(r.chars).toEqual(["\ufeff"]);
    expect(r.literal).toEqual(["\ufeff"]);
    expect(r.source[0]).toMatchObject({ root: TYPST, file: FILES, lines: "209-210" });
  });

  it("DS2-71: it cites where the mark is taken off, on both paths that make a source, and the comment that says so", () => {
    const r = row("markup.file-start");
    expect(cites(r, FILES, 209, 210)).toBe(true);
    expect(cites(r, FILES, 213, 223)).toBe(true);
    expect(cites(r, FILES, 150, 151)).toBe(true);
  });

  // T4: DS2-71 — written in another form, the escape of markup.backslash,
  // which Typst reads back as the code point.
  it("DS2-71: the writer writes it in another form, and the row cites the escape's lexing, its character and its evaluation", () => {
    const r = row("markup.file-start");
    expect(r.writer).toBe("other-form");
    expect(r.writerWhen).toBeUndefined();
    expect(cites(r, LEXER, 524, 540)).toBe(true);
    expect(cites(r, AST, 614, 629)).toBe(true);
    expect(cites(r, EVAL_MARKUP, 121, 126)).toBe(true);
    expect(r.when).toMatch(/first character of a file's text/);
    expect(r.effect).toMatch(/\\u\{feff\}/);
  });
});

describe("the engine's table against the extraction (typst-emitter-construction.md 3.3; DS2-R12)", () => {
  // T4: typst-emitter-construction.md 3.3, last row — the engine's table and the extraction
  // agree. DS2-R12 — the engine's condition for a row is its writerWhen where it
  // has one, and its when where it has none.
  // Rows that only the mapping of slice 3 uses and nothing in the engine: none.
  const WAITING_FOR_SLICE_3: string[] = [];

  it("typst-emitter-construction.md 3.3: every row the engine's table names exists, with the same context, chars, writer and condition", () => {
    for (const [id, rule] of Object.entries(ENGINE_RULES)) {
      const r = byId.get(id);
      expect([id, r !== undefined]).toEqual([id, true]);
      if (r === undefined) continue;
      expect([id, rule.context]).toEqual([id, r.context]);
      expect([id, rule.chars]).toEqual([id, r.chars]);
      expect([id, rule.writer]).toEqual([id, r.writer]);
      expect([id, rule.condition]).toEqual([id, r.writerWhen ?? r.when]);
    }
  });

  it("typst-emitter-construction.md 3.3: every row of the extraction is named by the engine's table, or waits for slice 3", () => {
    const named = new Set(Object.keys(ENGINE_RULES));
    for (const r of data.rows)
      expect([r.id, named.has(r.id) || WAITING_FOR_SLICE_3.includes(r.id)]).toEqual([r.id, true]);
    for (const id of WAITING_FOR_SLICE_3) expect([id, named.has(id)]).toEqual([id, false]);
  });
});
