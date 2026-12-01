// tests/typst/typst-emitter.property.test.ts
//
// Property test for the Typst emitter with an oracle (T4: DS2-9, DS2-26). For
// any model, in each tracked-changes mode, modelToTypst's text is handed to a
// Typst compiler, @myriaddreamin/typst-ts-node-compiler 0.8.0-rc4, a build that
// reports Typst 0.15.1 (T4: DS2-63; devDependency, declared exact; DS1-23's form).
// What Typst reads back must be the model's structure and values, as the
// rulings change them, and nothing else (typst-emitter-construction.md 9.1).
//
// The properties:
//  1. The compiler is the pinned one: it loads, and sys.version is 0.15.1
//     (T4: DS2-26). If it cannot be loaded, or reports another version, every
//     test here fails and says so; none is skipped (T4: DS2-P18).
//  2. The text compiles with no error (warnings are allowed: line 8.11 and
//     line 8.12 are carried and warn).
//  3. Typst reads back the model's structure and nothing else: blocks and
//     their kinds, heading depths, list items and their nesting, the calls
//     around text, footnotes, line breaks, page counters, tables with their
//     cells and spans, where Typst places each cell, lists grouped as the
//     model groups them, and the number of labels; and no kind of element the
//     emitter never writes.
//  4. Typst reads back the values: the text of each paragraph, heading, list
//     item, table cell and footnote, link targets, highlight colours, label
//     names, and every length (page geometry, column widths) as Typst holds it.
//
// How Typst's reading is taken, each from a run kept with this slice's record:
//  - Property 2 compiles the text alone, exactly as the emitter wrote it.
//  - Properties 3 and 4 read the emitter's text for the same model without its
//    page layout, the body text, on a page of automatic height (T4: DS2-66;
//    the limits below). They first check that the full text is its page rule
//    followed by exactly the body text, but for a U+FEFF that opens the body,
//    which stands in the full text as the character and in the body text as
//    its escape (T4: DS2-71; pagePrefix below). They put the body
//    text as a source in memory, and each main file they compile sets
//    PAGE_AUTO before including it. The first main file only includes it.
//    Queries on that document count each kind the engine writes that Typst
//    can locate, give the realized lists with their items (DS2-23, DS2-34:
//    which items Typst groups into one list), and find no element of a kind
//    the emitter never writes (ABSENT below). Typst's warnings name each label
//    it could not attach (typst-eval/src/markup.rs:51-71); they are the same
//    through the include.
//  - A second main file includes the body text and puts the
//    evaluated content into metadata, so a query returns the whole content
//    tree. Every node of it must be of a kind in READ_KEYS, with only the
//    fields listed there; an empty sequence, which is what DS2-58's #[] holds
//    (DS2-R28), is nothing wherever it stands. The same main file includes the
//    text once more, with a show rule on table that records each table's
//    columns exactly and gives the table a number, and a show rule on
//    table.cell that records the column, row, column span and row span Typst
//    gives each cell, with its table's number. The number reaches the cell as
//    a style, figure.supplement, so a cell inside a cell or a footnote gets
//    its own table's and not the outer one (no figure is ever written).
//  - A third compile appends a context read of the page's width, height and
//    margins to the full text, as the emitter wrote it. It is not an include:
//    a read after an include does not see the page the included text sets.
//  - Spaces: the tree holds every space element as the parser made it. Which
//    ones Typst lays out is decided at realization, by collapse_spaces
//    (typst-realize/src/spaces.rs:30-100), ported below as collapse(). It runs
//    over each paragraph, heading body, list item's text, table cell's content
//    and footnote's content, the ranges DS2-50 names; a call's brackets put
//    nothing between (DS2-50). A space that Typst would not lay out is absent
//    from what is compared.
//  - Lengths: Typst holds a length as value × scale in raw units, and
//    `x / 1pt` is raw / 127 (typst-library/src/layout/abs.rs:31-33, :203-208,
//    :265-274; length.rs:64-72). The expected side computes the same IEEE
//    operations from the text Typst is handed (T4: DS2-36).
//
// The expected side is computed in this file from the model and the rulings:
// the mapping of typst-emitter-construction.md part 4 (DS2-R5's order of calls, DS2-R25 (4)), the
// rewrites of DS2-16, DS2-17 and DS2-37 (each newline character and each tab
// is a space; every other space is kept, DS2-17, DS2-50), the table rules of
// line 8.9 with DS2-R22 (3), DS2-R25 (1), DS2-55 and DS2-61, the placement of each
// table's cells (DS2-56, DS2-57, DS2-R27 (5) and (6)), and DS2-11 (a value a
// writer leaves out is absent). Where it has to know whether a writer leaves
// a value out, it asks the engine's own writer, as style-attr.property.test.ts
// asks the check itself. So this test catches a value that gets through and
// changes what Typst reads; it does not catch a writer that leaves out too
// much, which tests/typst/typst-writers.test.ts covers. The placement is
// computed here a second time, from the rulings, and never asks the engine's
// spanColumns, spanRows or serializer.
//
// Limits, stated:
//  - #text(...)'s fill, size and font read back as a `styled` node whose
//    styles are opaque (`styles(..)`). Their presence is compared; their
//    values are not. The page's values are compared through the page read.
//  - Each table's placement is compared as one entry of a multiset, beside the
//    other tables' (as the column widths are): Typst numbers the tables in
//    layout order, where a footnote's table comes after the page's text, and
//    the model's order is another.
//  - Typst deduplicates its warning "content labelled multiple times": for
//    `a<x><y><z>` it reports one warning for two labels dropped. Where that
//    warning appears, a label missing from what Typst holds is accepted.
//  - That #[] stands exactly where DS2-58 says and nowhere else is not checked
//    here: it holds an empty sequence, which is nothing in what is compared.
//    What is checked is what the ruling is for, that the paragraph after the
//    list is a block of its own and not part of an item.
//    tests/typst/typst-serialize.test.ts checks where #[] is written.
//  - Values of a declared type only: a model value of another type (DS2-5) is
//    not generated; the writers' tests cover DS2-5.
//  - Strings are well-formed (T4: DS2-59): no lone surrogate is drawn, so a
//    string that is not well-formed UTF-16 is not tested.
//  - Nesting is at most 3 deep (the generators below). Typst's own limits of
//    nesting (T4: DS2-62) are far above it and are not tested.
//  - A model is drawn only when its page leaves a text area at least 200pt
//    high, as Typst computes it from what the emitter writes (T4: DS2-64):
//    Typst 0.15.1 does not end on some texts whose list has a region of no
//    height, and the emitter does not guard against that. A model with no
//    page layout always passes.
//  - Properties 3 and 4 read Typst back on a page of automatic height, from
//    the text without its page rule, because Typst 0.15.1 can leave content on
//    no page where a table or list runs over a page break, and the emitter
//    does not guard against that (T4: DS2-66). So they do not check the layout
//    on the document's own page, and the check that the full text is its page
//    rule followed by exactly that text, but for a U+FEFF that opens the body,
//    which stands in the full text as the character and in the body text as
//    its escape (T4: DS2-71), ties what they read to the text as written.
//  - After the page rule, an empty body text may follow one newline or two,
//    because a block can write no text (a list with no items), so the
//    serializer's join before an empty body text is not fixed by the body
//    (T4: DS2-R29; pagePrefix below).
//  - The compiler takes its fonts from the machine it runs on, so line heights
//    and line breaks can differ between machines. The properties compare
//    structure and values, not layout.

import { describe, expect, test } from "@jest/globals";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import fc from "fast-check";
import type { NodeCompiler as Compiler } from "@myriaddreamin/typst-ts-node-compiler";
import { canonicalForm, parseOdfValue } from "../../src/core/index.js";
import { modelToTypst } from "../../src/odt/to-typst/index.js";
import type { TypstEmitOptions } from "../../src/odt/to-typst/index.js";
import {
  createOut,
  writeFontSize,
  writeIdentifier,
  writeLabel,
  writeLength,
  writePositiveInteger,
  writeString,
} from "../../src/odt/to-typst/typst/index.js";
import type {
  BodyNode,
  BookmarkNode,
  FieldNode,
  HeadingNode,
  ImageNode,
  InlineNode,
  ListItemNode,
  ListNode,
  NoteNode,
  OdtDocumentModel,
  PageLayout,
  ParagraphNode,
  SectionNode,
  TableCellNode,
  TableNode,
  TextSpan,
  TrackedChangeNode,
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
  console.log(`typst-emitter property seed: ${seed}`);
fc.configureGlobal({ seed });

// T4: DS2-70 — enough cases to reach each kind of node in several contexts,
// and the file stays within about thirty seconds in the gate.
const NUM_RUNS = 150;
const TIMEOUT_MS = 120_000;

// ─── The compiler (T4: DS2-26, DS2-P18) ───────────────────────────────────

/** The version the emitter's output is written for and tested with (T4: DS2-25, DS2-26). */
const PINNED_TYPST = "0.15.1";

let loaded: Compiler | undefined;
let loadError: string | undefined;
try {
  const require = createRequire(import.meta.url);
  const mod = require("@myriaddreamin/typst-ts-node-compiler") as {
    NodeCompiler: typeof Compiler;
  };
  loaded = mod.NodeCompiler.create();
} catch (error) {
  loadError = String(error);
}

/** The compiler, or an error that says it could not be loaded (T4: DS2-P18 — never a skip). */
function typst(): Compiler {
  if (loaded === undefined)
    throw new Error(`the Typst compiler could not be loaded (T4: DS2-26, DS2-P18): ${loadError}`);
  return loaded;
}

interface Compiled {
  readonly ok: boolean;
  readonly doc: unknown;
  readonly errors: readonly string[];
  readonly warnings: readonly string[];
}

type Doc = Parameters<Compiler["query"]>[0];

function messages(nc: Compiler, diagnostics: unknown): string[] {
  if (diagnostics === null || diagnostics === undefined) return [];
  const list = nc.fetchDiagnostics(diagnostics as Parameters<Compiler["fetchDiagnostics"]>[0]);
  return list.map((d: { message?: unknown }) => String(d.message));
}

/** Compile a main file given as text (hasError() is read before takeError() empties it: a kept run). */
function compile(main: string): Compiled {
  const nc = typst();
  const result = nc.compile({ mainFileContent: main });
  const failed = result.hasError();
  const errors = failed ? messages(nc, result.takeError()) : [];
  const warnings = messages(nc, result.takeWarnings());
  return { ok: !failed, doc: result.result, errors, warnings };
}

function query(compiled: Compiled, selector: string, field?: string): unknown[] {
  const args = field === undefined ? { selector } : { selector, field };
  return typst().query(compiled.doc as Doc, args) as unknown[];
}

// ─── Reading what Typst holds ──────────────────────────────────────────

/** Where the text is put as a source in memory: a path under the compiler's root (a kept run). */
const BODY_PATH = `${process.cwd()}/odf-kit-body.typ`;

/**
 * T4: DS2-66 — the page every main file of properties 3 and 4 sets before the
 * body text. T1: typst-library/src/layout/page.rs:88-96 — with a height of
 * auto, a page breaks only at a written page break or at another non-empty
 * page set rule. The body text holds no page rule of its own, so this one is
 * in force for all of it (a kept run, on the main files below).
 */
const PAGE_AUTO = "#set page(height: auto)";

/** The main file whose document properties 3 and 4 query: the page, then the body text (T4: DS2-66). */
const LAID_OUT_MAIN = [PAGE_AUTO, '#include "/odf-kit-body.typ"', ""].join("\n");

/**
 * The main file that reads the content tree, the exact column widths and
 * where each cell stands. The text is included twice: once into metadata,
 * whose value a query returns as the content tree (a kept run), and once into
 * the document. There the show rule on table records each realized table's
 * columns (a kept run) and numbers the table; the show rule on table.cell
 * records the place Typst gave the cell, with its table's number, which comes
 * to the cell as the style figure.supplement, so the innermost table's number
 * wins (T3: a kept run, with tables in a cell, in a footnote and across pages).
 */
const READ_MAIN = [
  PAGE_AUTO, // T4: DS2-66; it styles the metadata element and not its value (a kept run)
  '#let odf-kit-table = counter("odf-kit-table")',
  "#show table: it => {",
  "  odf-kit-table.step()",
  "  context {",
  "    set figure(supplement: [#odf-kit-table.get().first()])",
  "    [#metadata(it.columns.map(c => (",
  "      type: str(type(c)),",
  "      pt: if type(c) == relative { c.length.abs / 1pt } else if type(c) == length { c.abs / 1pt } else { none },",
  "      ratio: if type(c) == relative { c.ratio / 1% } else { none },",
  "      em: if type(c) == relative { c.length.em } else if type(c) == length { c.em } else { none },",
  "    ))) <odf-kit-columns>]",
  "    it",
  "  }",
  "}",
  "#show table.cell: it => context [#metadata((table: figure.supplement.text, x: it.x, y: it.y, colspan: it.colspan, rowspan: it.rowspan)) <odf-kit-cell>#it]",
  '#metadata(include "/odf-kit-body.typ") <odf-kit-tree>',
  '#include "/odf-kit-body.typ"',
  "",
].join("\n");

/** Appended to the text: the page geometry the text sets, in pt (a kept run). */
const PAGE_READ = [
  "",
  "",
  "#context [#metadata((",
  "  width: page.width / 1pt,",
  "  height: page.height / 1pt,",
  "  margin: if type(page.margin) == dictionary {",
  "    page.margin.pairs().map(((k, v)) => (k, if type(v) == relative { (v.ratio / 1%, v.length.abs / 1pt, v.length.em) } else { repr(v) }))",
  "  } else { repr(page.margin) },",
  ")) <odf-kit-page>]",
  "",
].join("\n");

/**
 * Kinds of element Typst can locate that the emitter never writes, from what
 * Typst's markup can make (raw, equation, reference, term list, a bare URL's
 * link is counted below) and what an embedded expression could (T3: a kept run
 * lists which of them are locatable). The tree check covers the rest.
 */
const ABSENT = [
  "raw",
  "math.equation",
  "ref",
  "terms",
  "image",
  "metadata",
  "figure",
  "quote",
  "cite",
  "bibliography",
  "outline",
  "overline",
];

/** Kinds the engine writes that Typst can locate; their number must be the model's. */
const COUNTED = [
  "heading",
  "footnote",
  "link",
  "table",
  "strong",
  "emph",
  "underline",
  "strike",
  "highlight",
] as const;
type Counted = (typeof COUNTED)[number];

/**
 * Each kind of node the content tree may hold, with the fields it may have
 * (T3: kept runs). Any other kind, such as smartquote, raw,
 * equation, ref, terms, box or metadata, or any other field, is something the
 * emitter does not write.
 */
const READ_KEYS: Readonly<Record<string, readonly string[]>> = {
  sequence: ["children"],
  text: ["text"],
  symbol: ["text"], // an escape (lexer.rs:542-547) reads back as a symbol node
  space: [],
  parbreak: [],
  linebreak: [],
  strong: ["body"],
  emph: ["body"],
  underline: ["body"],
  strike: ["body"],
  super: ["body"],
  sub: ["body"],
  highlight: ["body", "fill"],
  link: ["body", "dest"],
  styled: ["child", "styles"],
  footnote: ["body"],
  context: [],
  heading: ["body", "depth"],
  item: ["body"],
  list: ["children"],
  enum: ["children"],
  table: ["children", "columns"],
  cell: ["body", "colspan", "rowspan"],
  align: ["body", "alignment"],
  par: ["body", "justify"],
};

/** Marks: the calls around a leaf, outermost first. A value after ":" is compared in property 4 only. */
type Marks = readonly string[];

type Leaf =
  | { readonly k: "text"; readonly s: string; readonly m: Marks }
  | { readonly k: "space"; readonly m: Marks }
  | { readonly k: "linebreak"; readonly m: Marks }
  | { readonly k: "footnote"; readonly m: Marks; readonly blocks: readonly Block[] }
  | { readonly k: "counter"; readonly m: Marks };

interface Cell {
  readonly colspan?: number;
  readonly rowspan?: number;
  readonly content: readonly Block[];
}

type Block =
  | { readonly k: "par"; readonly leaves: readonly Leaf[] }
  | { readonly k: "heading"; readonly depth: number; readonly content: readonly Block[] }
  | { readonly k: "item"; readonly content: readonly Block[] }
  | {
      readonly k: "table";
      readonly columns: readonly string[] | null;
      readonly cells: readonly Cell[];
    }
  | { readonly k: "align"; readonly word: string; readonly content: readonly Block[] }
  | { readonly k: "justify"; readonly content: readonly Block[] };

type Node = { readonly func: string } & Readonly<Record<string, unknown>>;

const isNode = (v: unknown): v is Node =>
  typeof v === "object" && v !== null && typeof (v as { func?: unknown }).func === "string";

/**
 * A label as Typst writes it, `<name>` or `label("…")` (T3: a kept run). The
 * string is Typst's repr (typst-library/src/foundations/str.rs:730-745), which
 * escapes with Rust's char::escape_debug: \0 \t \r \n \\ \" \' and \u{…}
 * (spec/rust/1.95.0 library/core/src/char/methods.rs:474-489).
 */
function labelName(repr: string): string {
  if (repr.startsWith("<") && repr.endsWith(">")) return repr.slice(1, -1);
  const m = /^label\("(.*)"\)$/s.exec(repr);
  if (m === null) throw new Error(`a label Typst wrote in an unknown form: ${repr}`);
  const simple: Readonly<Record<string, string>> = { "0": "\0", t: "\t", r: "\r", n: "\n" };
  return m[1].replace(/\\(?:u\{([0-9a-f]+)\}|(.))/gs, (_all, hex?: string, c?: string) =>
    hex !== undefined ? String.fromCodePoint(parseInt(hex, 16)) : (simple[c!] ?? c!),
  );
}

interface Gathering {
  readonly blocks: Block[];
  par: Leaf[];
}

/** Reads the content tree into blocks; records labels and anything the emitter does not write. */
class TreeReader {
  readonly labels: string[] = [];
  readonly unexpected: string[] = [];
  /** The table cells the text holds, each of which Typst must give a place. */
  cells = 0;

  blocks(node: unknown, marks: Marks): Block[] {
    const g: Gathering = { blocks: [], par: [] };
    this.walk(node, marks, g);
    this.flush(g);
    return g.blocks;
  }

  private flush(g: Gathering): void {
    if (g.par.length > 0) g.blocks.push({ k: "par", leaves: g.par });
    g.par = [];
  }

  private leaf(g: Gathering, leaf: Leaf): void {
    g.par.push(leaf);
  }

  private block(g: Gathering, block: Block): void {
    this.flush(g);
    g.blocks.push(block);
  }

  /**
   * A call around content: its body, with one more mark. A call with an empty
   * body adds nothing here; its element is counted by the COUNTED queries.
   */
  private wrapped(body: unknown, marks: Marks, mark: string, g: Gathering): void {
    this.walk(body, [...marks, mark], g);
  }

  private walk(node: unknown, marks: Marks, g: Gathering): void {
    if (!isNode(node)) {
      this.unexpected.push(`a value that is not an element: ${JSON.stringify(node)}`);
      return;
    }
    const allowed = READ_KEYS[node.func];
    if (allowed === undefined) {
      this.unexpected.push(`an element the emitter never writes: ${node.func}`);
      return;
    }
    for (const key of Object.keys(node)) {
      if (key === "func") continue;
      if (key === "label") this.labels.push(labelName(String(node.label)));
      else if (!allowed.includes(key))
        this.unexpected.push(`a field the emitter never writes: ${node.func}.${key}`);
    }
    switch (node.func) {
      case "sequence":
        // An empty sequence, such as DS2-58's #[] (DS2-R28), adds nothing wherever it stands.
        for (const child of node.children as unknown[]) this.walk(child, marks, g);
        return;
      case "text":
      case "symbol":
        this.leaf(g, { k: "text", s: String(node.text), m: marks });
        return;
      case "space":
        this.leaf(g, { k: "space", m: marks });
        return;
      case "parbreak":
        this.flush(g);
        return;
      case "linebreak":
        this.leaf(g, { k: "linebreak", m: marks });
        return;
      case "context":
        this.leaf(g, { k: "counter", m: marks });
        return;
      case "strong":
      case "emph":
      case "underline":
      case "strike":
      case "super":
      case "sub":
        this.wrapped(node.body, marks, node.func, g);
        return;
      case "highlight":
        this.wrapped(node.body, marks, `highlight:${String(node.fill)}`, g);
        return;
      case "link":
        this.wrapped(node.body, marks, `link:${JSON.stringify(node.dest)}`, g);
        return;
      case "styled":
        this.wrapped(node.child, marks, "styled", g);
        return;
      case "footnote":
        // A footnote's content is laid out by itself (DS2-50; rules.rs:392-402): its own range, no marks.
        this.leaf(g, { k: "footnote", m: marks, blocks: this.blocks(node.body, []) });
        return;
      case "heading":
        this.block(g, {
          k: "heading",
          depth: Number(node.depth),
          content: this.blocks(node.body, marks),
        });
        return;
      case "item":
        this.block(g, { k: "item", content: this.blocks(node.body, marks) });
        return;
      case "list":
      case "enum":
        // Function form (DS2-23): its items are items like any other; which
        // items Typst groups is read from the compiled document's queries.
        for (const child of node.children as unknown[]) this.walk(child, marks, g);
        return;
      case "table": {
        const columns =
          node.columns === undefined ? null : (node.columns as unknown[]).map(trackKind);
        const cells: Cell[] = [];
        for (const child of node.children as unknown[]) {
          if (!isNode(child) || child.func !== "cell") {
            this.unexpected.push(`a table child that is not a cell: ${JSON.stringify(child)}`);
            continue;
          }
          for (const key of Object.keys(child)) {
            if (key === "label") this.labels.push(labelName(String(child.label)));
            else if (!["func", ...READ_KEYS.cell].includes(key))
              this.unexpected.push(`a field the emitter never writes: cell.${key}`);
          }
          this.cells++;
          cells.push({
            ...(child.colspan !== undefined ? { colspan: Number(child.colspan) } : {}),
            ...(child.rowspan !== undefined ? { rowspan: Number(child.rowspan) } : {}),
            content: this.blocks(child.body, marks),
          });
        }
        this.block(g, { k: "table", columns, cells });
        return;
      }
      case "cell":
        this.unexpected.push("a cell outside a table");
        return;
      case "align":
        this.block(g, {
          k: "align",
          word: String(node.alignment),
          content: this.blocks(node.body, marks),
        });
        return;
      case "par":
        if (node.justify !== true) this.unexpected.push(`a par that is not justify: true`);
        this.block(g, { k: "justify", content: this.blocks(node.body, marks) });
        return;
    }
  }
}

/** A column as the tree writes it: a count gives auto, a width a relative length, 1fr a fraction (a kept run). */
function trackKind(track: unknown): string {
  const s = String(track);
  if (s === "auto") return "auto";
  if (/^[0-9.]+fr$/.test(s)) return s;
  return "length";
}

/**
 * T3: typst-realize/src/spaces.rs:30-100 — collapse_spaces over one range.
 * State starts destructive. A space is kept only after a supportive element,
 * and dropped when a destructive element or the end of the range follows it,
 * or when it follows another kept space. A line break is destructive; a
 * footnote call is weak spacing, destructive, then its number, supportive
 * (typst-layout/src/rules.rs:385-390; layout/spacing.rs:68-73). A call's
 * brackets and an empty call leave only tags, invisible (spaces.rs:79-80), so
 * they are not leaves here. Kept spaces become text.
 */
function collapse(leaves: readonly Leaf[]): Leaf[] {
  const out: Leaf[] = [];
  let state: "destructive" | "supportive" | "space" = "destructive";
  let pending = -1;
  const dropPending = (): void => {
    if (state === "space") out.splice(pending, 1);
  };
  for (const leaf of leaves) {
    switch (leaf.k) {
      case "linebreak":
        dropPending();
        state = "destructive";
        out.push(leaf);
        break;
      case "footnote":
        dropPending();
        state = "supportive";
        out.push(leaf);
        break;
      case "space":
        if (state !== "supportive") break;
        pending = out.length;
        state = "space";
        out.push(leaf);
        break;
      default:
        state = "supportive";
        out.push(leaf);
    }
  }
  dropPending();
  return out.map((leaf) => (leaf.k === "space" ? { k: "text", s: " ", m: leaf.m } : leaf));
}

// ─── The comparison form ───────────────────────────────────────────────
//
// Both sides are written in one form: blocks, and in each paragraph its leaves
// with adjacent text of the same marks joined. With values off, text is "T",
// a mark's value after ":" is dropped and a column width is "length" — that is
// property 3; with values on it is property 4.

function markText(marks: Marks, values: boolean): string {
  return (values ? marks : marks.map((m) => m.split(":")[0])).join(">");
}

function renderLeaves(leaves: readonly Leaf[], values: boolean): unknown[] {
  const out: unknown[] = [];
  for (const leaf of leaves) {
    const m = markText(leaf.m, values);
    if (leaf.k === "text") {
      if (leaf.s === "") continue;
      const last = out.at(-1) as [string, string, string] | undefined;
      if (last !== undefined && last[0] === "text" && last[1] === m) {
        if (values) last[2] += leaf.s;
      } else out.push(["text", m, values ? leaf.s : "T"]);
    } else if (leaf.k === "footnote") out.push(["footnote", m, renderBlocks(leaf.blocks, values)]);
    else out.push([leaf.k, m]);
  }
  return out;
}

function renderBlocks(blocks: readonly Block[], values: boolean): unknown[] {
  const out: unknown[] = [];
  for (const b of blocks) {
    switch (b.k) {
      case "par": {
        const leaves = renderLeaves(b.leaves, values);
        if (leaves.length > 0) out.push(["par", ...leaves]); // an empty paragraph is nothing
        break;
      }
      case "heading":
        out.push(["heading", b.depth, renderBlocks(b.content, values)]);
        break;
      case "item":
        out.push(["item", renderBlocks(b.content, values)]);
        break;
      case "table":
        out.push([
          "table",
          b.columns,
          b.cells.map((c) => [
            "cell",
            c.colspan ?? null,
            c.rowspan ?? null,
            renderBlocks(c.content, values),
          ]),
        ]);
        break;
      case "align":
        out.push(["align", b.word, renderBlocks(b.content, values)]);
        break;
      case "justify":
        out.push(["justify", renderBlocks(b.content, values)]);
        break;
    }
  }
  return out;
}

/** The read side's blocks with collapse() applied to every range. */
function collapsed(blocks: readonly Block[]): Block[] {
  return blocks.map((b): Block => {
    switch (b.k) {
      case "par":
        return {
          k: "par",
          leaves: collapse(b.leaves).map((l) =>
            l.k === "footnote" ? { ...l, blocks: collapsed(l.blocks) } : l,
          ),
        };
      case "table":
        return { ...b, cells: b.cells.map((c) => ({ ...c, content: collapsed(c.content) })) };
      default:
        return { ...b, content: collapsed(b.content) };
    }
  });
}

// ─── The expected side: the model and the rulings ──────────────────────

/** T4: DS2-16, DS2-17, DS2-37 — each of Typst's seven newline characters and each tab is a space (lexer.rs:1143-1152). */
const NEWLINE_OR_TAB: ReadonlySet<string> = new Set([
  "\n",
  "\u000b",
  "\f",
  "\r",
  "\u0085",
  "\u2028",
  "\u2029",
  "\t",
]);
const rewrite = (text: unknown): string =>
  Array.from(String(text), (c) => (NEWLINE_OR_TAB.has(c) ? " " : c)).join("");

const writes = (
  run: (out: ReturnType<typeof createOut>) => { ok: boolean },
): string | undefined => {
  const out = createOut();
  return run(out).ok ? out.text() : undefined;
};

/** A colour as Typst writes it back: lower case, 3 and 4 digits doubled, an alpha of ff dropped (T3: a kept run). */
function colourRepr(text: string): string {
  let hex = (text.startsWith("#") ? text.slice(1) : text).toLowerCase();
  if (hex.length <= 4) hex = Array.from(hex, (c) => c + c).join("");
  if (hex.length === 8 && hex.endsWith("ff")) hex = hex.slice(0, 6);
  return `rgb("#${hex}")`;
}

/** Raw units per unit (T3: typst-library/src/layout/abs.rs:265-274). */
const RAW_SCALE: Readonly<Record<string, number>> = { pt: 127, mm: 360, cm: 3600, in: 9144 };

/**
 * A length text as Typst holds it, in pt: the number read as a 64-bit float,
 * times the unit's scale, divided by 1pt's 127 (abs.rs:31-33, :203-208); a
 * non-finite result reads back as null (T3: a kept run).
 */
function typstPt(text: string): number | null {
  const m = /^(-?)([0-9]*\.?[0-9]*)(pt|mm|cm|in)$/.exec(text);
  if (m === null) throw new Error(`not a length the writer writes: ${text}`);
  const raw = Number(m[1] + m[2]) * RAW_SCALE[m[3]];
  const pt = raw / RAW_SCALE.pt;
  return Number.isFinite(pt) ? pt : null;
}

/**
 * The em part Typst holds for a length text: a leading - negates the whole
 * length, its zero em part too (T3: typst-library/src/layout/length.rs:219-225).
 */
const emPart = (text: string): string => (text.startsWith("-") ? "-0" : "0");

/** A number in a form that keeps -0 apart from 0. */
const num = (n: unknown): string =>
  n === null
    ? "null"
    : typeof n === "number"
      ? Object.is(n, -0)
        ? "-0"
        : String(n)
      : JSON.stringify(n);

/**
 * The text Typst is handed for a length the writer writes: the model's text
 * without DS2-15's trailing `.` for pt, mm, cm and in (DS2-36), core's
 * canonical form for pc and px (DS2-44).
 */
function lengthHanded(value: string): string | undefined {
  if (writes((o) => writeLength(value, o)) === undefined) return undefined;
  const text = value.replace(/^(-?[0-9]+)\.(cm|mm|in|pt|pc|px)$/, "$1$2");
  if (/(pc|px)$/.test(text)) {
    const held = parseOdfValue(text);
    if (held === undefined || held.kind !== "length") throw new Error(`core cannot take ${text}`);
    return canonicalForm(held);
  }
  return text;
}

/** T4: DS2-61 — the largest column span written. */
const COLUMN_SPAN_LIMIT = 1000n;

/**
 * A span as the integer writer writes it, or undefined for none: line 8.8
 * hands no span of 1 or less, and a span the writer leaves out counts as
 * absent, so it covers one (T4: DS2-R25 (1), DS2-11).
 */
function writtenSpan(v: number | undefined): number | undefined {
  if (v === undefined || !(v > 1)) return undefined;
  const text = writes((o) => writePositiveInteger(v, o));
  return text === undefined ? undefined : Number(text);
}

/**
 * What a column span covers before any cut. Its value is made text once
 * (DS2-5); an integer above 1000 in plain digits, however large, covers 1000
 * (T4: DS2-61); one whose text is not plain digits, such as 1e21, is left to
 * the integer writer (DS2-R27 (3)).
 */
function columnSpan(v: number | undefined): number | undefined {
  if (v === undefined || !(v > 1)) return undefined;
  const text = String(v);
  if (/^[0-9]+$/.test(text) && BigInt(text) > COLUMN_SPAN_LIMIT) return Number(COLUMN_SPAN_LIMIT);
  return writtenSpan(v);
}

/** What a row span covers before any cut: it has no number of its own (T4: DS2-61, DS2-57). */
const rowSpan = writtenSpan;

/** Where a cell stands: its column, its row, and the spans it is written with. */
interface Place {
  readonly x: number;
  readonly y: number;
  readonly colspan: number;
  readonly rowspan: number;
}

interface PlacedRow {
  readonly cells: readonly Place[];
  /** The empty cells written after the row's own (T4: DS2-56). */
  readonly padding: readonly Place[];
}

/**
 * Where each cell of a table stands, from the rulings (T4: DS2-56, DS2-57, DS2-R27
 * (5) and (6)). Row by row, each cell takes its row's first column, after the
 * cells before it, that no row span from above holds; its column span is cut
 * to the run of free columns from there to the first held column or the
 * row's end, and its row span to the rows left in the table. After the row's
 * own cells comes one empty cell for each of its columns still free. With no
 * columns to place against, nothing is placed, cut or padded.
 */
function placeCells(
  node: TableNode,
  grid: number | undefined,
): { readonly grid: number | undefined; readonly rows: readonly PlacedRow[] } {
  /** held[r][x]: a row span from a row above holds column x of row r. */
  const held: boolean[][] = node.rows.map(() => []);
  const rows = node.rows.map((row, r): PlacedRow => {
    const cells: Place[] = [];
    let at = 0;
    for (const cell of row.cells) {
      let colspan = columnSpan(cell.colSpan) ?? 1;
      let rowspan = rowSpan(cell.rowSpan) ?? 1;
      if (grid === undefined) {
        cells.push({ x: -1, y: r, colspan, rowspan });
        continue;
      }
      let x = at;
      while (held[r][x] === true) x++;
      // Line 8.9's count is the widest row's demand, so every cell has a column.
      if (x >= grid) throw new Error(`no column left for a cell of row ${r} of ${grid}`);
      let end = x + 1;
      while (end < grid && held[r][end] !== true) end++;
      colspan = Math.min(colspan, end - x);
      rowspan = Math.min(rowspan, node.rows.length - r);
      for (let below = r + 1; below < r + rowspan; below++)
        for (let c = x; c < x + colspan; c++) held[below][c] = true;
      cells.push({ x, y: r, colspan, rowspan });
      at = x + colspan;
    }
    const padding: Place[] = [];
    if (grid !== undefined)
      for (let x = at; x < grid; x++)
        if (held[r][x] !== true) padding.push({ x, y: r, colspan: 1, rowspan: 1 });
    return { cells, padding };
  });
  return { grid, rows };
}

const rowPlaces = (row: PlacedRow): Place[] => [...row.cells, ...row.padding];

/** One table's places as one comparable text, in Typst's order of positions (row, then column). */
function placement(places: readonly Place[]): string {
  return [...places]
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((p) => `${p.x},${p.y},${p.colspan},${p.rowspan}`)
    .join(";");
}

/**
 * A table with cells and no columns written: the rulings place nothing (DS2-R27
 * (6)), so no place is expected. The generators below cannot draw one (the
 * count is left out only above 2^32 - 1 columns, DS2-40); if one is drawn,
 * the comparison reports it rather than leaving its cells out.
 */
const UNPLACED = "a table whose cells are not placed (DS2-R27 (6))";

type Mode = TypstEmitOptions["trackedChanges"];

/** What Typst must read back, computed from the model. */
class Expected {
  readonly labels: string[] = [];
  readonly lists: string[] = [];
  readonly columns: string[] = [];
  readonly placements: string[] = [];
  readonly counts: Record<Counted, number> = {
    heading: 0,
    footnote: 0,
    link: 0,
    table: 0,
    strong: 0,
    emph: 0,
    underline: 0,
    strike: 0,
    highlight: 0,
  };

  constructor(private readonly mode: Mode) {}

  blocks(nodes: readonly BodyNode[], marks: Marks): Block[] {
    return nodes.flatMap((n) => this.block(n, marks));
  }

  private par(spans: readonly InlineNode[], marks: Marks): Block {
    return { k: "par", leaves: this.inlines(spans, marks) };
  }

  private block(node: BodyNode, marks: Marks): Block[] {
    switch (node.kind) {
      case "paragraph": {
        const p = this.par(node.spans, marks);
        const align = node.paragraphStyle?.textAlign;
        if (align === undefined) return [p];
        if (align === "justify") return [{ k: "justify", content: [p] }]; // line 8.3
        const word = writes((o) => writeIdentifier(align, o)); // line 8.13: another word, no wrapper
        return word === undefined ? [p] : [{ k: "align", word, content: [p] }];
      }
      case "heading": {
        const p = this.par(node.spans, marks);
        const depth = writes((o) => writePositiveInteger(node.level, o));
        if (depth === undefined) return [p]; // DS2-22: a paragraph
        this.counts.heading++;
        return [{ k: "heading", depth: Number(depth), content: [p] }];
      }
      case "list":
        return this.list(node, marks);
      case "table":
        return node.rows.length === 0 ? [] : [this.table(node, marks)]; // DS2-30, DS2-R19 (3)
      case "section":
        return this.blocks(node.body, marks); // DS2-8, DS2-49: a comment, then the blocks
      case "tracked-change": {
        // typst-emitter-construction.md part 4; DS2-R19 (3): an empty change in other modes writes nothing.
        if (this.mode !== "changes" || node.changeType === "format-change")
          return this.blocks(node.body, marks);
        const call = node.changeType === "insertion" ? "underline" : "strike";
        this.counts[call]++;
        const inner = this.blocks(node.body, [...marks, call]);
        return inner; // an empty change is its counted element only
      }
    }
  }

  /** T4: DS2-23, DS2-34, DS2-53, DS2-54, DS2-R23 — each list with items is one list of its kind in Typst. */
  private list(node: ListNode, marks: Marks): Block[] {
    if (node.items.length === 0) return [];
    this.lists.push(`${node.ordered ? "enum" : "list"}:${node.items.length}`);
    return node.items.map((item: ListItemNode): Block => ({
      k: "item",
      content: [
        this.par(item.spans, marks),
        ...(item.children !== undefined ? this.list(item.children, marks) : []),
      ],
    }));
  }

  /**
   * T4: typst-emitter-construction.md lines 8.8 to 8.10, DS2-24, DS2-R22 (3), DS2-R25 (1), DS2-55,
   * DS2-61. The columns are the widest row's, counting what each span covers
   * and the columns row spans from above hold. Widths only when the first row
   * gives one cell per column, 1fr where none is written; else the count. The
   * cells are then placed against those columns (placeCells).
   */
  private table(node: TableNode, marks: Marks): Block {
    this.counts.table++;
    const held: number[] = [];
    let columns = 0;
    let firstRowFits = false;
    node.rows.forEach((row, r) => {
      let width = held[r] ?? 0;
      let eachCoversOne = true;
      for (const cell of row.cells) {
        const across = columnSpan(cell.colSpan) ?? 1;
        const last = Math.min(r + (rowSpan(cell.rowSpan) ?? 1), node.rows.length);
        for (let below = r + 1; below < last; below++) held[below] = (held[below] ?? 0) + across;
        width += across;
        if (across !== 1) eachCoversOne = false;
      }
      if (r === 0) firstRowFits = eachCoversOne;
      columns = Math.max(columns, width);
    });

    const first = node.rows[0].cells;
    const widths =
      firstRowFits && first.length === columns
        ? first.map((c) => {
            const w = c.cellStyle?.columnWidth;
            return w === undefined ? undefined : lengthHanded(w);
          })
        : undefined;
    let tracks: string[] | null;
    let exact: string[];
    if (widths !== undefined && widths.some((w) => w !== undefined)) {
      tracks = widths.map((w) => (w === undefined ? "1fr" : "length"));
      exact = widths.map((w) =>
        w === undefined ? "fraction" : `relative length:${num(typstPt(w))}:0:${emPart(w)}`,
      );
    } else if (writes((o) => writePositiveInteger(columns, o)) !== undefined) {
      tracks = Array.from({ length: columns }, () => "auto");
      exact = tracks.map(() => "auto");
    } else {
      tracks = null;
      exact = [];
    }
    this.columns.push(exact.join(","));
    // DS2-R27 (6): placed against the widths' count when the tuple is written, else the count written.
    const placed = placeCells(node, tracks === null ? undefined : tracks.length);
    const cells: Cell[] = [];
    node.rows.forEach((row, r) => {
      row.cells.forEach((cell, i) => {
        const at = placed.rows[r].cells[i];
        cells.push({
          ...(at.colspan > 1 ? { colspan: at.colspan } : {}), // DS2-R27 (5): a span of 1 is not written
          ...(at.rowspan > 1 ? { rowspan: at.rowspan } : {}),
          content: this.cell(cell, marks),
        });
      });
      for (let i = 0; i < placed.rows[r].padding.length; i++) cells.push({ content: [] }); // DS2-56
    });
    if (cells.length > 0)
      this.placements.push(
        placed.grid === undefined ? UNPLACED : placement(placed.rows.flatMap(rowPlaces)),
      );
    return { k: "table", columns: tracks, cells };
  }

  private cell(cell: TableCellNode, marks: Marks): Block[] {
    return cell.body !== undefined ? this.blocks(cell.body, marks) : [this.par(cell.spans, marks)];
  }

  inlines(nodes: readonly InlineNode[], marks: Marks): Leaf[] {
    return nodes.flatMap((n) => this.inline(n, marks));
  }

  private inline(node: InlineNode, marks: Marks): Leaf[] {
    if (!("kind" in node)) return this.span(node, marks);
    switch (node.kind) {
      case "image":
        return []; // DS2-8: a block comment
      case "note":
        this.counts.footnote++;
        return [{ k: "footnote", m: marks, blocks: this.blocks(node.body, []) }];
      case "bookmark": {
        // DS2-21: a point or a start is a label, an end writes nothing.
        if (node.position !== "end" && writes((o) => writeLabel(node.name, o)) !== undefined)
          this.labels.push(String(node.name));
        return [];
      }
      case "field": {
        // Lines 8.1, 8.2: the page fields are page counters; any other is its value as text.
        if (node.fieldType === "pageNumber" || node.fieldType === "pageCount")
          return [{ k: "counter", m: marks }];
        const s = rewrite(node.value);
        return s === "" ? [] : [{ k: "text", s, m: marks }];
      }
    }
  }

  /** T4: DS2-R5's order, outermost first: link, text, highlight, strong, emph, underline, strike, sub, super. */
  private span(span: TextSpan, marks: Marks): Leaf[] {
    if (span.lineBreak) return [{ k: "linebreak", m: marks }]; // DS2-R25 (4): no wrapper
    if (span.hidden) return [];
    const calls: string[] = [];
    if (span.href !== undefined && writes((o) => writeString(span.href, o, "link")) !== undefined) {
      calls.push(`link:${JSON.stringify(span.href)}`);
      this.counts.link++;
    }
    const style = span.style;
    if (style !== undefined) {
      // #text(...) is written when one of its arguments is (DS2-11); the font is a string, always carried.
      const fill =
        style.fontColor !== undefined &&
        writes((o) => writeString(style.fontColor, o, "rgb")) !== undefined;
      const size =
        style.fontSize !== undefined &&
        writes((o) => writeFontSize(style.fontSize, o)) !== undefined;
      if (fill || size || style.fontFamily !== undefined) calls.push("styled");
      if (
        style.highlightColor !== undefined &&
        writes((o) => writeString(style.highlightColor, o, "rgb")) !== undefined
      ) {
        calls.push(`highlight:${colourRepr(String(style.highlightColor))}`);
        this.counts.highlight++;
      }
    }
    for (const [flag, call] of [
      [span.bold, "strong"],
      [span.italic, "emph"],
      [span.underline, "underline"],
      [span.strikethrough, "strike"],
      [span.subscript, "sub"],
      [span.superscript, "super"],
    ] as const) {
      if (!flag) continue;
      calls.push(call);
      if (call in this.counts) this.counts[call as Counted]++;
    }
    const s = rewrite(span.text);
    // An empty text: its calls are counted elements only.
    return s === "" ? [] : [{ k: "text", s, m: [...marks, ...calls] }];
  }
}

// ─── One observation: compile, read back, compute what is expected ───

interface Observation {
  /** The full text, as the emitter wrote it. */
  readonly text: string;
  /** Property 2's compile: the full text alone, exactly as the emitter wrote it. */
  readonly compiled: () => Compiled;
  /** Properties 3 and 4: the body text read on a page of automatic height (T4: DS2-66). */
  readonly problems: (values: boolean) => string[];
}

/** T4: DS2-71 — how a U+FEFF that opens the output is written (row markup.file-start). */
const FIRST_FEFF = "\\u{feff}";

/** One `#set page(…)` rule on one line: arguments, and the margin's parenthesized dictionary. */
const PAGE_RULE = /^#set page\((?:[^()\n]|\([^()\n]*\))*\)$/;

/**
 * T4: DS2-66 — the full text is its page rule followed by exactly the body
 * text, the emitter's text for the same model without its page layout. The
 * form is the serializer's join (DS2-R9, DS2-R15 (2)): when a page argument is
 * written, the rule and then a blank line when blocks follow, one newline
 * when none do; when none is written, nothing (DS2-11). A block can write no
 * text (a list with no items), so an empty body text may follow either; a
 * body text that is not empty follows a blank line.
 *
 * T4: DS2-71 — a U+FEFF that opens the output is written as the escape
 * \u{feff}, and any other as it is. So when the page rule is written, a body
 * text that opens with that escape stands after it with the character in the
 * escape's place, and with nothing else changed. A document's \ is written \\
 * (markup.backslash), so a body text opens with \u{feff} only by DS2-71.
 */
function pagePrefix(full: string, body: string, pageWritten: boolean): string[] {
  const tail =
    pageWritten && body.startsWith(FIRST_FEFF) ? "\ufeff" + body.slice(FIRST_FEFF.length) : body;
  if (!full.endsWith(tail))
    return [`the full text does not end with the text written without the page layout`];
  const before = full.slice(0, full.length - tail.length);
  if (!pageWritten)
    return before === ""
      ? []
      : [
          `${JSON.stringify(before)} stands before the body text, where no page argument is written`,
        ];
  const ends = body === "" ? ["\n\n", "\n"] : ["\n\n"];
  const end = ends.find((e) => before.endsWith(e));
  return end !== undefined && PAGE_RULE.test(before.slice(0, -end.length))
    ? []
    : [
        `${JSON.stringify(before)} stands before the body text, not one page rule and ${ends.map((e) => JSON.stringify(e)).join(" or ")}`,
      ];
}

let defaultPage: string | undefined;

/** The page geometry Typst holds, as one comparable text. */
function readPage(text: string): string {
  const c = compile(text + PAGE_READ);
  if (!c.ok) return `the page read did not compile: ${JSON.stringify(c.errors)}`;
  const [page] = query(c, "<odf-kit-page>", "value") as {
    width: unknown;
    height: unknown;
    margin: unknown;
  }[];
  const margin = Array.isArray(page.margin)
    ? (page.margin as [string, unknown][])
        .map(([side, v]) => `${side}:${Array.isArray(v) ? v.map(num).join("/") : String(v)}`)
        .join(",")
    : String(page.margin);
  return `width ${num(page.width)}; height ${num(page.height)}; margin ${margin}`;
}

/** The page geometry expected: each written length as Typst holds it, the default where none is written. */
function expectedPage(layout: PageLayout | undefined): string {
  defaultPage ??= readPage("");
  const [, dw, dh] = /^width (\S+); height (\S+);/.exec(defaultPage)!;
  const handed = (v: string | undefined) => (v === undefined ? undefined : lengthHanded(v));
  const width = handed(layout?.width);
  const height = handed(layout?.height);
  const sides = (
    [
      ["top", handed(layout?.marginTop)],
      ["bottom", handed(layout?.marginBottom)],
      ["left", handed(layout?.marginLeft)],
      ["right", handed(layout?.marginRight)],
    ] as const
  ).filter(([, v]) => v !== undefined);
  const margin =
    sides.length === 0
      ? "auto"
      : sides.map(([s, v]) => `${s}:0/${num(typstPt(v!))}/${emPart(v!)}`).join(",");
  return `width ${width === undefined ? dw : num(typstPt(width))}; height ${height === undefined ? dh : num(typstPt(height))}; margin ${margin}`;
}

/** The items of `a` that `b` does not match one for one. */
function minus(a: readonly string[], b: readonly string[]): string[] {
  const rest = [...a];
  for (const x of b) {
    const i = rest.indexOf(x);
    if (i >= 0) rest.splice(i, 1);
  }
  return rest;
}

const sorted = (xs: readonly string[]): string[] => [...xs].sort();

function observe(model: OdtDocumentModel, mode: Mode): Observation {
  const options = mode === undefined ? undefined : { trackedChanges: mode };
  const text = modelToTypst(model, options);
  // T4: DS2-66 — the same model without its page layout, with the same options.
  const { pageLayout: _layout, ...withoutPage } = model;
  const body = modelToTypst(withoutPage, options);
  const problems = (values: boolean): string[] => {
    const page = model.pageLayout;
    const pageWritten =
      page !== undefined &&
      [
        page.width,
        page.height,
        page.marginTop,
        page.marginBottom,
        page.marginLeft,
        page.marginRight,
      ].some((v) => v !== undefined && writes((o) => writeLength(v, o)) !== undefined);
    const out = pagePrefix(text, body, pageWritten);

    putSource(body);
    const compiled = compile(LAID_OUT_MAIN);
    if (!compiled.ok)
      return [...out, `the text does not compile: ${JSON.stringify(compiled.errors)}`];

    // The expected side. The body text holds no page rule, and the main file's
    // rule styles the metadata element and not its value, so nothing wraps
    // the tree (a kept run).
    const want = new Expected(mode);
    const base: Marks = [];
    const wantTop = want.blocks(model.body, base);

    // The read side.
    const read = compile(READ_MAIN);
    if (!read.ok)
      return [...out, `the reading main file does not compile: ${JSON.stringify(read.errors)}`];
    const [tree] = query(read, "<odf-kit-tree>", "value");
    const reader = new TreeReader();
    const gotBlocks = collapsed(reader.blocks(tree, []));
    out.push(...reader.unexpected);

    const got = JSON.stringify(renderBlocks(gotBlocks, values));
    const exp = JSON.stringify(renderBlocks(wantTop, values));
    if (got !== exp) out.push(`Typst holds\n  ${got}\nwhere the model gives\n  ${exp}`);

    // Queries on the body text as laid out on a page of automatic height.
    for (const kind of ABSENT) {
      const n = query(compiled, kind).length;
      if (n > 0) out.push(`${n} ${kind} element(s), a kind the emitter never writes`);
    }
    for (const kind of COUNTED) {
      const n = query(compiled, kind).length;
      if (n !== want.counts[kind])
        out.push(`${n} ${kind} element(s) where the model gives ${want.counts[kind]}`);
    }
    const lists = [
      ...query(compiled, "list").map(
        (l) => `list:${(l as { children: unknown[] }).children.length}`,
      ),
      ...query(compiled, "enum").map(
        (l) => `enum:${(l as { children: unknown[] }).children.length}`,
      ),
    ];
    if (JSON.stringify(sorted(lists)) !== JSON.stringify(sorted(want.lists)))
      out.push(
        `lists ${JSON.stringify(sorted(lists))} where the model gives ${JSON.stringify(sorted(want.lists))}`,
      );

    // Where Typst places each cell (rows table.cell-order, table.rowspan-rows; DS2-56, DS2-57).
    const places = query(read, "<odf-kit-cell>", "value") as (Place & { table: string })[];
    if (places.length !== reader.cells)
      out.push(
        `${reader.cells} table cell(s) in the text, and Typst gives a place for ${places.length}`,
      );
    const byTable = new Map<string, Place[]>();
    for (const p of places) byTable.set(p.table, [...(byTable.get(p.table) ?? []), p]);
    const placed = [...byTable.values()].map(placement);
    if (JSON.stringify(sorted(placed)) !== JSON.stringify(sorted(want.placements)))
      out.push(
        `cells placed ${JSON.stringify(sorted(placed))} where the model gives ${JSON.stringify(sorted(want.placements))}`,
      );

    // Labels (markup.rs:51-71): each written label is held, or Typst says it is not attached.
    const unattached = compiled.warnings
      .map((w) => /^label `(.*)` is not attached to anything$/s.exec(w))
      .filter((m): m is RegExpExecArray => m !== null)
      .map((m) => labelName(m[1]));
    const multiple = compiled.warnings.filter((w) =>
      w.startsWith("content labelled multiple times"),
    ).length;
    const accounted = [...reader.labels, ...unattached];
    const extra = minus(accounted, want.labels);
    const missing = minus(want.labels, accounted);
    if (values) {
      if (extra.length > 0)
        out.push(`labels Typst holds that the model does not give: ${JSON.stringify(extra)}`);
      if (missing.length > 0 && multiple === 0)
        out.push(`labels the model gives that Typst does not hold: ${JSON.stringify(missing)}`);
    } else if (
      accounted.length > want.labels.length ||
      (accounted.length < want.labels.length && multiple === 0)
    ) {
      out.push(
        `${accounted.length} label(s) accounted for where the model gives ${want.labels.length}`,
      );
    }

    if (values) {
      // Lengths as Typst holds them (DS2-36).
      const columns = query(read, "<odf-kit-columns>", "value").map((cols) =>
        (cols as { type: string; pt: unknown; ratio: unknown; em: unknown }[])
          .map((c) =>
            c.type === "relative length"
              ? `${c.type}:${num(c.pt)}:${num(c.ratio)}:${num(c.em)}`
              : c.type,
          )
          .join(","),
      );
      if (JSON.stringify(sorted(columns)) !== JSON.stringify(sorted(want.columns)))
        out.push(
          `columns ${JSON.stringify(sorted(columns))} where the model gives ${JSON.stringify(sorted(want.columns))}`,
        );
      const gotPage = readPage(text);
      const wantPage = expectedPage(pageWritten ? page : undefined);
      if (gotPage !== wantPage)
        out.push(`page: Typst holds ${gotPage} where the model gives ${wantPage}`);
    }
    return out;
  };
  return { text, compiled: () => compile(text), problems };
}

function putSource(text: string): void {
  typst().addSource(BODY_PATH, text);
}

// ─── Arbitraries ───────────────────────────────────────────────────────

/** Every character and sequence the extraction's rows name (spec/typst-syntax.json). */
const ROW_CHARS: string[] = Array.from(
  new Set(
    (
      JSON.parse(
        readFileSync(new URL("../../spec/typst-syntax.json", import.meta.url), "utf-8"),
      ) as {
        rows: { chars: string[] }[];
      }
    ).rows.flatMap((r) => r.chars),
  ),
).filter((c) => c !== "");

/** Forms that matter at a line start (rows markup.dash, markup.plus, markup.dot, markup.equals, markup.slash). */
const LINE_START = [
  "- ",
  "+ ",
  "= ",
  "== ",
  "1. ",
  "18446744073709551616. ",
  "/ ",
  "-",
  "+",
  "=",
  "/",
  "1.",
  "-?",
  // DS2-R26: each marker after one plain space, which keeps the line start.
  " - ",
  " + ",
  " = ",
  " / ",
  " 1. ",
  " / a: ",
];

/** Words and marks that start Typst code, a comment, a label, a string, or another markup form. */
const OPENERS = [
  "#",
  "#let x = 1",
  "#set text(red)",
  "#show: x => x",
  '#import "a"',
  "#{",
  "#(",
  "#[",
  '#"',
  "#x.y",
  "#context 1",
  "//",
  "/*",
  "*/",
  "<a>",
  "<a:b.c>",
  "@a",
  "$x$",
  "`r`",
  "```",
  "http://a.b",
  "https://a.b",
  "\\",
  "\\ ",
  "\\u{41}",
  "~",
  "--",
  "---",
  "...",
  "*s*",
  "_e_",
  "/ t: d",
];

/** Characters with a meaning outside ASCII or none: no-break space, BOM, zero-width, combining, astral, controls (no lone surrogate, T4: DS2-59). */
const OTHER = [
  "\u00a0",
  "\ufeff",
  "\u200b",
  "\u0301",
  "\u{1f600}",
  "\u0000",
  "\u0001",
  "\u007f",
  "\u2212",
  "\u0663",
  "\u00e9",
  "a",
  "1",
  " ",
  "  ",
];

/**
 * Any UTF-16 code unit outside the surrogates, or a surrogate pair whole: any
 * well-formed string (T4: DS2-59 — a lone surrogate is not drawn). Weighted
 * as the ranges' sizes, 0xd800, 0x2000 and 0x800 code units (27 : 4 : 1), so
 * the units are drawn as evenly as before and the 2048 surrogates come as pairs.
 */
const anyUnit = fc.oneof(
  {
    arbitrary: fc.integer({ min: 0, max: 0xd7ff }).map((n) => String.fromCharCode(n)),
    weight: 27,
  },
  {
    arbitrary: fc.integer({ min: 0xe000, max: 0xffff }).map((n) => String.fromCharCode(n)),
    weight: 4,
  },
  {
    arbitrary: fc.integer({ min: 0x10000, max: 0x10ffff }).map((n) => String.fromCodePoint(n)),
    weight: 1,
  },
);

// Bound: up to 6 parts, each a weighted fragment or a string of at most 3
// units. Reason: each case compiles three times, and shrinking stays quick; the
// weighted fragments put the forms that matter in reach despite the length.
// fc.string's "binary" unit draws no lone surrogate (DS2-59).
const anyText = fc
  .array(
    fc.oneof(
      { arbitrary: fc.constantFrom(...ROW_CHARS), weight: 4 },
      { arbitrary: fc.constantFrom(...LINE_START, ...OPENERS), weight: 3 },
      { arbitrary: fc.constantFrom(...OTHER), weight: 2 },
      { arbitrary: fc.string({ unit: anyUnit, maxLength: 3 }), weight: 1 },
      { arbitrary: fc.string({ unit: "binary", maxLength: 3 }), weight: 1 },
      { arbitrary: fc.string({ maxLength: 3 }), weight: 2 },
    ),
    { maxLength: 6 },
  )
  .map((parts) => parts.join(""));

const maybe = <T>(arb: fc.Arbitrary<T>) => fc.option(arb, { nil: undefined, freq: 2 });

/** A colour: one rgb takes, in any case and with or without #, or any text. */
const colour = fc.oneof(
  fc
    .tuple(
      fc.constantFrom("", "#"),
      fc.constantFrom(3, 4, 6, 8, 5),
      fc.array(fc.constantFrom(..."0123456789abcdefABCDEF"), { minLength: 8, maxLength: 8 }),
    )
    .map(([hash, n, digits]) => hash + digits.slice(0, n).join("")),
  anyText,
);

/**
 * The digits of a length's number: up to 400 before the point, with extra
 * weight at DS2-60's bound of 30 (30 and 31) and where Typst's own limits lie
 * (300 to 310 digits: a width of 1 and 309 zeros in cm is infinite to it). A
 * leading 0 is drawn too: leading zeros count among the 30 (DS2-R27 (2)).
 */
const longNumber = fc
  .tuple(
    fc.oneof(
      fc.integer({ min: 1, max: 400 }),
      fc.constantFrom(30, 31),
      fc.integer({ min: 300, max: 310 }),
    ),
    fc.constantFrom(..."0123456789"),
    fc.constantFrom("0", "9"),
    fc.constantFrom("", ".", ".5", ".25"),
  )
  .map(([count, lead, fill, fraction]) => lead + fill.repeat(count - 1) + fraction);

/** A length: ODF's form with each of its units and others, odd forms, or any text (rows length.*). */
const lengthText = fc.oneof(
  fc
    .tuple(
      fc.constantFrom("", "", "-", "+", "\u2212"),
      fc.oneof(fc.constantFrom("0", "21", "0.5", ".5", "21.", "2.54"), longNumber),
      fc.constantFrom("pt", "mm", "cm", "in", "pc", "px", "em", "fr", "%", "", "PT", "deg", "cm)"),
    )
    .map((parts) => parts.join("")),
  anyText,
);

/** A number for a font size: any double, NaN and the infinities included. */
const fontSize = fc.oneof(fc.constantFrom(12, 10.5, -3, 0), fc.double(), fc.integer());

/** A heading level: the model's 1 to 6, and any number a model built in code can hold (DS2-22, DS2-40, DS2-41). */
const level = fc.oneof(
  { arbitrary: fc.constantFrom(1, 2, 3, 4, 5, 6), weight: 4 },
  {
    arbitrary: fc.constantFrom(0, -1, 7, 4294967295, 4294967296, 2 ** 53, 1.5, NaN, Infinity, -0),
    weight: 1,
  },
);

// A span: 1 to 4, or every value the integer writer leaves out (DS2-R25 (1)),
// with 1e21, whose text is not plain digits (DS2-R27 (3)), as often as each other;
// and at a weight of 1 in 9 the large spans of DS2-61 and DS2-40 (1000, 1001,
// 65535, 2^32 − 1), for both spans. 2^32, 2^53 and 2^63 are plain digits, so a
// column span of one is written 1000 (DS2-61) and a row span of one is left
// out. Reason for the weight: a table 3000 columns wide takes up to about 2.5s.
const spanValue = maybe(
  fc.oneof(
    { arbitrary: fc.constantFrom(1, 2, 3, 4), weight: 4 },
    { arbitrary: fc.constantFrom(1000, 1001, 65535, 4294967295), weight: 1 },
    {
      arbitrary: fc.constantFrom(
        0,
        -1,
        1.5,
        NaN,
        Infinity,
        -Infinity,
        4294967296,
        2 ** 53,
        -0,
        2 ** 63,
        1e21,
      ),
      weight: 4,
    },
  ),
);

/** Mostly absent: a flag that removes the span's text is drawn one time in eight. */
const rarely = fc.oneof(
  { arbitrary: fc.constant(undefined), weight: 7 },
  { arbitrary: fc.constant(true as const), weight: 1 },
);

const textSpan: fc.Arbitrary<TextSpan> = fc.record(
  {
    text: anyText,
    lineBreak: rarely,
    bold: fc.boolean(),
    italic: fc.boolean(),
    underline: fc.boolean(),
    strikethrough: fc.boolean(),
    superscript: fc.boolean(),
    subscript: fc.boolean(),
    href: anyText,
    hidden: rarely,
    style: fc.record(
      { fontColor: colour, fontSize, fontFamily: anyText, highlightColor: colour },
      { requiredKeys: [] },
    ),
  },
  { requiredKeys: ["text", "lineBreak", "hidden"] },
);

const image: fc.Arbitrary<ImageNode> = fc
  .record(
    { name: anyText, title: anyText, width: lengthText, height: lengthText },
    { requiredKeys: [] },
  )
  .map((r) => ({ kind: "image", data: "", ...r }));

const bookmark: fc.Arbitrary<BookmarkNode> = fc.record({
  kind: fc.constant("bookmark" as const),
  name: anyText,
  position: fc.constantFrom("point" as const, "start" as const, "end" as const),
});

const field: fc.Arbitrary<FieldNode> = fc.record({
  kind: fc.constant("field" as const),
  fieldType: fc.oneof(fc.constantFrom("pageNumber", "pageCount", "date", "title"), anyText),
  value: anyText,
});

/**
 * T4: DS2-68 — a line-start form cut in two around a node the serializer
 * leaves out, at the start of its inline nodes, so at the start of a
 * paragraph, a list item or a cell (and after a heading's marker, where it is
 * text). Between the halves: a bookmark with an empty name (label.empty-name),
 * or a span around one half whose link target or colour is refused
 * (string.link-target, string.rgb-hex), so its wrapper is not written. Each
 * form is cut at any point between its first and last character.
 */
const CUT_FORMS = ["1. x", "12. x", "1.", "007. y", " 1. x", "- x", "+ x", "= x", "/ a: b"];
const cutForm: fc.Arbitrary<InlineNode[]> = fc
  .tuple(
    fc.constantFrom(...CUT_FORMS),
    fc.nat(),
    fc.constantFrom("bookmark", "link", "colour", "highlight"),
    fc.boolean(),
  )
  .map(([form, at, node, first]) => {
    const cut = 1 + (at % (form.length - 1));
    const [a, b] = [form.slice(0, cut), form.slice(cut)];
    if (node === "bookmark")
      return [{ text: a }, { kind: "bookmark", name: "", position: "point" }, { text: b }];
    const leftOut = (text: string): TextSpan =>
      node === "link"
        ? { text, href: "" }
        : { text, style: node === "colour" ? { fontColor: "red" } : { highlightColor: "red" } };
    return first ? [leftOut(a), { text: b }] : [{ text: a }, leftOut(b)];
  });

const modes = fc.constantFrom<Mode>(undefined, "final", "original", "changes");

/** A table's generators, given the content a cell holds (the bounds below). */
function table(
  inlines: fc.Arbitrary<unknown>,
  body: fc.Arbitrary<unknown>,
): fc.Arbitrary<TableNode> {
  const cell = fc.record(
    {
      spans: inlines,
      body,
      colSpan: spanValue,
      rowSpan: spanValue,
      cellStyle: fc.record({ columnWidth: lengthText }, { requiredKeys: [] }),
    },
    { requiredKeys: ["spans"] },
  ) as fc.Arbitrary<TableCellNode>;
  const row = fc.record({ isHeader: fc.boolean(), cells: fc.array(cell, { maxLength: 3 }) });
  const any = fc.array(row, { maxLength: 3 }).map((rows): TableNode => ({ kind: "table", rows }));
  const covering = ({ colSpan: _c, rowSpan: _r, ...rest }: TableCellNode): TableCellNode => rest;
  /**
   * T4: DS2-57 — a column span that runs into a column held from above. Row
   * 0's first cell covers one column and one row, and its second cell holds
   * column 1 below it with a row span of 2 or 3. Row 1's first cell starts at
   * column 0 with a column span of 2 to 4, which is cut at column 1. Every
   * other cell, value and row is drawn as in any table, within the same bounds.
   */
  const crossing = fc
    .tuple(
      fc.tuple(fc.boolean(), cell, cell, fc.array(cell, { maxLength: 1 })),
      fc.tuple(fc.boolean(), cell, fc.array(cell, { maxLength: 2 })),
      fc.array(row, { maxLength: 1 }),
      fc.constantFrom(2, 3),
      fc.constantFrom(2, 3, 4),
    )
    .map(
      ([
        [header0, first, holding, rest0],
        [header1, cut, rest1],
        after,
        rows,
        across,
      ]): TableNode => ({
        kind: "table",
        rows: [
          { isHeader: header0, cells: [covering(first), { ...holding, rowSpan: rows }, ...rest0] },
          { isHeader: header1, cells: [{ ...cut, colSpan: across }, ...rest1] },
          ...after,
        ],
      }),
    );
  // Weight: one table in four is built to cross, so that a run of NUM_RUNS
  // cases draws the cut; the other three are drawn as before.
  return fc.oneof({ arbitrary: any, weight: 3 }, { arbitrary: crossing, weight: 1 });
}

// Bound: blocks, inline nodes and child lists nest at most 3 deep together (one
// depth identifier), with at most 4 blocks, 5 inline nodes, 3 list items, 3 rows
// and 3 cells per container. Reason: each case compiles three times. Typst's
// own limits of nesting are far above 3 and are not tested (T4: DS2-62).
const { blocks } = fc.letrec<{
  block: BodyNode;
  blocks: BodyNode[];
  inline: InlineNode;
  inlines: InlineNode[];
  list: ListNode;
}>((tie) => ({
  blocks: fc.array(tie("block"), { maxLength: 4 }),
  // Weight: one list of inline nodes in eight opens with DS2-68's cut form,
  // so that a run of NUM_RUNS cases draws it at a line start; the other seven
  // are drawn as before. With the cut's three nodes it stays within 5.
  inlines: fc.oneof(
    { arbitrary: fc.array(tie("inline"), { maxLength: 5 }), weight: 7 },
    {
      arbitrary: fc
        .tuple(cutForm, fc.array(tie("inline"), { maxLength: 2 }))
        .map(([cut, rest]) => [...cut, ...rest]),
      weight: 1,
    },
  ),
  inline: fc.oneof(
    { depthIdentifier: "nest", maxDepth: 3, depthSize: "small" },
    { arbitrary: textSpan, weight: 6 },
    { arbitrary: image, weight: 1 },
    { arbitrary: bookmark, weight: 1 },
    { arbitrary: field, weight: 1 },
    {
      arbitrary: tie("blocks").map((body): NoteNode => ({
        kind: "note",
        noteClass: "footnote",
        id: "",
        citation: "",
        body,
      })),
      weight: 1,
    },
  ),
  list: fc
    .record({
      ordered: fc.boolean(),
      items: fc.array(
        fc.record(
          {
            spans: tie("inlines"),
            children: fc.oneof(
              { depthIdentifier: "nest", maxDepth: 3, depthSize: "small" },
              fc.constant(undefined),
              tie("list") as fc.Arbitrary<ListNode>,
            ),
          },
          { requiredKeys: ["spans", "children"] },
        ),
        { maxLength: 3 },
      ),
    })
    .map((r): ListNode => ({ kind: "list", ...r })),
  block: fc.oneof(
    { depthIdentifier: "nest", maxDepth: 3, depthSize: "small" },
    {
      arbitrary: fc
        .record(
          {
            spans: tie("inlines"),
            paragraphStyle: fc.record(
              {
                textAlign: fc.oneof(
                  fc.constantFrom("left", "right", "center", "start", "end", "justify"),
                  anyText,
                ),
              },
              { requiredKeys: [] },
            ),
          },
          { requiredKeys: ["spans"] },
        )
        .map((r): ParagraphNode => ({ kind: "paragraph", ...r })),
      weight: 4,
    },
    {
      arbitrary: fc
        .record({ level, spans: tie("inlines") })
        .map((r) => ({ kind: "heading", ...r }) as HeadingNode),
      weight: 2,
    },
    { arbitrary: tie("list"), weight: 2 },
    { arbitrary: table(tie("inlines"), tie("blocks")), weight: 1 },
    {
      arbitrary: fc
        .record({ name: anyText, body: tie("blocks") }, { requiredKeys: ["body"] })
        .map((r): SectionNode => ({ kind: "section", ...r })),
      weight: 1,
    },
    {
      arbitrary: fc
        .record({
          changeType: fc.constantFrom(
            "insertion" as const,
            "deletion" as const,
            "format-change" as const,
          ),
          body: tie("blocks"),
        })
        .map((r): TrackedChangeNode => ({ kind: "tracked-change", changeId: "", ...r })),
      weight: 1,
    },
  ),
}));

const pageLayout: fc.Arbitrary<PageLayout> = fc.record(
  {
    width: lengthText,
    height: lengthText,
    marginTop: lengthText,
    marginBottom: lengthText,
    marginLeft: lengthText,
    marginRight: lengthText,
  },
  { requiredKeys: [] },
);

/** T4: DS2-64 — the least height of the text area a drawn page leaves, in pt. */
const MIN_TEXT_AREA_PT = 200;

/**
 * The height of the text area Typst gives the page the emitter writes for a
 * layout, in pt, from Typst's own rules at the pin (T3, typst-library and
 * typst-layout at v0.15.1). A side or a size the writer leaves out is not
 * written (DS2-11), so Typst's own applies:
 *  - the default page is A4, 210mm by 297mm (layout/page.rs:86, :101, :829-835,
 *    :893);
 *  - an automatic margin, and a side the margin dictionary does not name, is
 *    2.5/21 of the smaller of the page's width and height, or of A4's width
 *    when that is not finite (pages/run.rs:108-128);
 *  - the text area is the page less its margins (pages/run.rs:189).
 */
function textAreaHeight(layout: PageLayout): number {
  const handed = (v: string | undefined): number | null | undefined => {
    const text = v === undefined ? undefined : lengthHanded(v);
    return text === undefined ? undefined : typstPt(text);
  };
  const a4 = (mm: number): number => (mm * RAW_SCALE.mm) / RAW_SCALE.pt;
  const width = handed(layout.width) ?? a4(210);
  const height = handed(layout.height) ?? a4(297);
  if (width === null || height === null) return Infinity; // the page fits its content (run.rs:106-109)
  const smaller = Math.min(width, height);
  const auto = (2.5 / 21) * (Number.isFinite(smaller) ? smaller : a4(210));
  const top = handed(layout.marginTop) ?? auto;
  const bottom = handed(layout.marginBottom) ?? auto;
  return height - (top ?? Infinity) - (bottom ?? Infinity);
}

const model: fc.Arbitrary<OdtDocumentModel> = fc
  .record({
    body: blocks,
    // T4: DS2-64 — only pages whose text area Typst lays out at least 200pt high.
    pageLayout: maybe(pageLayout.filter((layout) => textAreaHeight(layout) >= MIN_TEXT_AREA_PT)),
  })
  .map(
    ({ body, pageLayout: layout }) =>
      ({
        metadata: {},
        body,
        ...(layout !== undefined ? { pageLayout: layout } : {}),
        toHtml: () => "",
      }) as OdtDocumentModel,
  );

function report(o: Observation, problems: readonly string[]): string {
  return `${problems.join("\n")}\n--- Typst text ---\n${o.text}`;
}

// ─── The properties ────────────────────────────────────────────────────

describe("the Typst emitter's output read back by the pinned compiler (T4: DS2-9, DS2-26)", () => {
  test("property 1: the compiler loads and is Typst 0.15.1 (T4: DS2-26, DS2-P18)", () => {
    const c = compile("#metadata(str(sys.version)) <odf-kit-version>\n");
    expect(c.errors).toEqual([]);
    const [version] = query(c, "<odf-kit-version>", "value");
    expect(version).toBe(PINNED_TYPST);
  });

  test(
    "property 2: the output compiles, whatever the model's fields hold (T4: DS2-11, DS2-12, typst-emitter-construction.md 9.1)",
    () => {
      fc.assert(
        fc.property(model, modes, (m, mode) => {
          const o = observe(m, mode);
          const compiled = o.compiled();
          if (!compiled.ok)
            throw new Error(report(o, [`compile errors: ${JSON.stringify(compiled.errors)}`]));
        }),
        { numRuns: NUM_RUNS },
      );
    },
    TIMEOUT_MS,
  );

  test(
    "property 3: Typst reads back the model's structure and nothing else (T4: DS2-1, DS2-22, DS2-23, DS2-34, typst-emitter-construction.md part 4, line 8.9)",
    () => {
      fc.assert(
        fc.property(model, modes, (m, mode) => {
          const o = observe(m, mode);
          const problems = o.problems(false);
          if (problems.length > 0) throw new Error(report(o, problems));
        }),
        { numRuns: NUM_RUNS },
      );
    },
    TIMEOUT_MS,
  );

  test(
    "property 4: Typst reads back the values (T4: DS2-11, DS2-16, DS2-17, DS2-21, DS2-36, DS2-37, DS2-50)",
    () => {
      fc.assert(
        fc.property(model, modes, (m, mode) => {
          const o = observe(m, mode);
          const problems = o.problems(true);
          if (problems.length > 0) throw new Error(report(o, problems));
        }),
        { numRuns: NUM_RUNS },
      );
    },
    TIMEOUT_MS,
  );

  // T4: DS2-R32 (1) — one fixed case for the page-prefix check's DS2-71 branch,
  // which no drawn case reaches. It draws nothing, so the properties' draws
  // stay as they were (DS2-70).
  test(
    "the page-prefix check with a page rule written and a body that opens with U+FEFF (T4: DS2-66, DS2-71, DS2-R32 (1))",
    () => {
      const m = {
        metadata: {},
        body: [{ kind: "paragraph", spans: [{ text: "\ufeffa" }] }],
        pageLayout: { width: "10cm" },
        toHtml: () => "",
      } as OdtDocumentModel;
      const modesUsed: Mode[] = [undefined, "final", "original", "changes"];
      for (const mode of modesUsed) {
        const o = observe(m, mode);
        // T4: DS2-71 — after the page rule the character is written as it is.
        expect(o.text).toBe("#set page(width: 10cm)\n\n\ufeffa");
        expect(o.compiled().errors).toEqual([]);
        expect(o.problems(false)).toEqual([]);
        expect(o.problems(true)).toEqual([]);
      }
      // The body text opens with the escape; the full text with the escape
      // left in after the page rule, or with the character dropped there, is
      // not the page rule followed by the body text.
      const body = modelToTypst({ ...m, pageLayout: undefined });
      expect(body).toBe("\\u{feff}a");
      expect(pagePrefix("#set page(width: 10cm)\n\n\\u{feff}a", body, true)).toHaveLength(1);
      expect(pagePrefix("#set page(width: 10cm)\n\na", body, true)).toHaveLength(1);
    },
    TIMEOUT_MS,
  );
});
