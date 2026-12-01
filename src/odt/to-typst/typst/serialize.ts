/**
 * The serializer of the Typst write engine, and its loss list
 * (typst-emitter-construction.md part 6).
 *
 * T4: DS2-1 — the only code that turns the tree into text; every document
 * value goes through its writer. DS2-3, DS2-11 — every value left out is
 * recorded as { where, field, rule } (DS2-R18 (3)), in document order, and counts
 * as absent wherever presence is tested (DS1-21's principle); a wrapper whose
 * only argument is left out is not written, and its body is.
 *
 * It works in three steps. First every value is written by its writer, in
 * document order, so what is left out is known. Then, as the output is laid
 * down left to right, each choice that depends on what has been written is
 * made from it: DS2-34 and DS2-53 (a list after a list), DS2-42 (a newline after [),
 * DS2-R3 (a newline after a line comment), DS2-50 (a single space), DS2-58 (#[]
 * before a block comment that starts a block after a list item) and DS2-68
 * (the spaces and digits a stretch of markup follows on its line). Last, each
 * stretch of markup text is escaped from right to left, so that its writer
 * sees the two characters that follow it (DS2-R7).
 */
import type {
  Block,
  Inline,
  List,
  SetPage,
  Site,
  Slot,
  TableCell,
  TypstDocument,
} from "./nodes.js";
import { MAX_COLUMN_SPAN, NEWLINE_CHARS, TAB } from "./table.js";
import type { RuleId } from "./table.js";
import {
  asText,
  createOut,
  writeBlockComment,
  writeFontSize,
  writeHeadingMarker,
  writeIdentifier,
  writeLabel,
  writeLength,
  writeLineComment,
  writeMarkup,
  writePositiveInteger,
  writeString,
} from "./writers.js";
import type { Out, StringReceiver, WriteResult } from "./writers.js";

/** A value left out (T4: DS2-3, DS2-R18 (3)). */
export interface Loss {
  readonly where: string;
  readonly field: string;
  readonly rule: RuleId;
}

export interface Serialized {
  readonly text: string;
  readonly losses: readonly Loss[];
}

// ─── Step 1: every value through its writer ────────────────────────────

/** A single space, a run of two or more, or other text (DS2-17, DS2-50). */
type Piece =
  | { readonly k: "chars"; readonly s: string }
  | { readonly k: "run"; readonly s: string }
  | { k: "space"; plain: boolean };

type PInline =
  | { readonly k: "text"; readonly pieces: Piece[] }
  | { readonly k: "call"; readonly open: string; readonly body: PInline[] }
  | { readonly k: "label"; readonly text: string; readonly literal: boolean }
  | { readonly k: "comment"; readonly text: string }
  | { readonly k: "linebreak" }
  | { readonly k: "footnote"; readonly blocks: PBlock[] }
  | { readonly k: "counter"; readonly text: string };

interface PList {
  readonly ordered: boolean;
  readonly items: { readonly inlines: PInline[]; readonly children?: PList }[];
}

type PBlock =
  | { readonly k: "paragraph"; readonly open?: string; readonly inlines: PInline[] }
  | {
      readonly k: "heading";
      readonly open: string;
      readonly functionForm: boolean;
      readonly inlines: PInline[];
    }
  | { readonly k: "list"; readonly list: PList }
  | {
      readonly k: "table";
      readonly columns?: string;
      readonly cells: { readonly open: string; readonly blocks: PBlock[] }[];
    }
  | { readonly k: "section"; readonly comment: string; readonly blocks: PBlock[] }
  | { readonly k: "change"; readonly open: string; readonly blocks: PBlock[] };

/** A run of two or more spaces (T3: markup.space-run). */
const SPACE_RUN = / {2,}/g;

/** Fixed syntax around a value; no document value becomes one of these (typst-emitter-construction.md part 4). */
const PAGE_COUNTER = {
  current: "#context counter(page).display()", // typst-emitter-construction.md line 8.1
  final: "#context counter(page).final().first()", // typst-emitter-construction.md line 8.2
} as const;

/** An empty content block, an expression at the start of its line (row markup.comment-after-list; DS2-58). */
const END_ITEM = "#[]";

class Preparer {
  readonly losses: Loss[] = [];

  /** Run a writer on a slot; on refusal record the loss and return undefined. */
  private write(slot: Site, run: (out: Out) => WriteResult): string | undefined {
    const out = createOut();
    const result = run(out);
    if (result.ok) return out.text();
    this.losses.push({ where: slot.where, field: slot.field, rule: result.rule });
    return undefined;
  }

  private str(slot: Slot<string>, receiver?: StringReceiver): string | undefined {
    return this.write(slot, (o) => writeString(slot.value, o, receiver));
  }

  private length(slot: Slot<string> | undefined): string | undefined {
    return slot === undefined ? undefined : this.write(slot, (o) => writeLength(slot.value, o));
  }

  private integer(slot: Slot<number> | undefined): string | undefined {
    return slot === undefined
      ? undefined
      : this.write(slot, (o) => writePositiveInteger(slot.value, o));
  }

  private comment(slot: Slot<string> | undefined): string | undefined {
    return slot === undefined
      ? undefined
      : this.write(slot, (o) => writeBlockComment(slot.value, o));
  }

  setPage(page: SetPage): string | undefined {
    const args: string[] = [];
    const width = this.length(page.width);
    if (width !== undefined) args.push(`width: ${width}`);
    const height = this.length(page.height);
    if (height !== undefined) args.push(`height: ${height}`);
    const margins: string[] = [];
    const sides = [
      ["top", page.marginTop],
      ["bottom", page.marginBottom],
      ["left", page.marginLeft],
      ["right", page.marginRight],
    ] as const;
    for (const [side, slot] of sides) {
      const v = this.length(slot);
      if (v !== undefined) margins.push(`${side}: ${v}`);
    }
    if (margins.length > 0) args.push(`margin: (${margins.join(", ")})`);
    // T4: DS2-11 — with no argument written there is nothing to set.
    return args.length > 0 ? `#set page(${args.join(", ")})` : undefined;
  }

  blocks(blocks: readonly Block[]): PBlock[] {
    return blocks.map((b) => this.block(b));
  }

  private block(block: Block): PBlock {
    switch (block.kind) {
      case "paragraph": {
        let open: string | undefined;
        if (block.wrap?.kind === "align") {
          const slot = block.wrap.align;
          const word = this.write(slot, (o) => writeIdentifier(slot.value, o));
          if (word !== undefined) open = `#align(${word})[`;
        } else if (block.wrap?.kind === "justify") {
          open = "#par(justify: true)["; // typst-emitter-construction.md line 8.3
        }
        return {
          k: "paragraph",
          ...(open !== undefined ? { open } : {}),
          inlines: this.inlines(block.inlines),
        };
      }
      case "heading": {
        const depth = this.integer(block.depth);
        const inlines = this.inlines(block.inlines);
        // T4: DS2-22 — a depth the integer writer cannot carry writes a paragraph.
        if (depth === undefined) return { k: "paragraph", inlines };
        // T4: DS2-52, DS2-R15 (1) — a <name> label directly in the heading's own markup ends it.
        const label = inlines.some((x) => x.k === "label" && x.literal);
        const marker = createOut();
        if (!label && writeHeadingMarker(depth, marker).ok)
          return { k: "heading", open: `${marker.text()} `, functionForm: false, inlines };
        // T4: DS2-22, DS2-41 — row heading.function-form.
        return { k: "heading", open: `#heading(depth: ${depth})[`, functionForm: true, inlines };
      }
      case "list":
        return { k: "list", list: this.list(block) };
      case "table": {
        let columns: string | undefined;
        if (block.widths !== undefined) {
          const widths = block.widths.map((w) => this.length(w));
          // T4: DS2-11, DS1-21's principle — a width left out counts as absent;
          // with no width written, the count is written instead.
          if (widths.some((w) => w !== undefined))
            columns = `columns: (${widths.map((w) => w ?? "1fr").join(", ")})`;
        }
        // The columns the cells are placed against: as many as the widths
        // written, else the count written (T3: grid/mod.rs:455-463, a track for
        // each); none when neither is written, which counts as absent (DS2-11).
        let grid: number | undefined;
        if (columns !== undefined) {
          grid = block.widths?.length;
        } else {
          const count = this.integer(block.columns);
          if (count !== undefined) {
            columns = `columns: ${count}`;
            grid = Number(count);
          }
        }
        const cells = this.cells(block.rows, grid);
        return { k: "table", ...(columns !== undefined ? { columns } : {}), cells };
      }
      case "section": {
        const slot = block.name;
        const name =
          slot === undefined ? undefined : this.write(slot, (o) => writeLineComment(slot.value, o));
        // T4: DS2-8 — a name left out, or none, gives the header // Section.
        const comment = name !== undefined ? `// Section: ${name}` : "// Section";
        return { k: "section", comment, blocks: this.blocks(block.blocks) };
      }
      case "change":
        return { k: "change", open: `#${block.call}[`, blocks: this.blocks(block.blocks) };
      default: {
        const unknown: never = block;
        throw new Error(
          `Typst engine: unknown block kind "${String((unknown as { kind: unknown }).kind)}"`,
        );
      }
    }
  }

  private list(list: List): PList {
    return {
      ordered: list.ordered,
      items: list.items.map((item) => {
        const inlines = this.inlines(item.inlines);
        const children = item.children !== undefined ? this.list(item.children) : undefined;
        // T4: DS2-54 — an empty child list writes nothing, so the item has no child.
        return children !== undefined && children.items.length > 0
          ? { inlines, children }
          : { inlines };
      }),
    };
  }

  /** Record a value cut to what its context carries (T4: DS2-57, DS2-61; DS2-R18 (3)). */
  private cut(slot: Site, rule: RuleId): void {
    this.losses.push({ where: slot.where, field: slot.field, rule });
  }

  /**
   * A column span: an integer above 1000 is written 1000 and recorded (T4:
   * DS2-61, row table.colspan-size); any other through the integer writer. A
   * span left out covers one column (DS2-R25 (1)).
   */
  private columnSpan(slot: Slot<number> | undefined): Span {
    if (slot === undefined) return { n: 1 };
    if (aboveColumnLimit(slot.value)) {
      this.cut(slot, "table.colspan-size");
      return { text: String(MAX_COLUMN_SPAN), n: Number(MAX_COLUMN_SPAN) };
    }
    const text = this.integer(slot);
    return text === undefined ? { n: 1 } : { text, n: Number(text) };
  }

  /** A row span, through the integer writer; one left out covers one row (DS2-R25 (1)). */
  private rowSpan(slot: Slot<number> | undefined): Span {
    const text = this.integer(slot);
    return text === undefined ? { n: 1 } : { text, n: Number(text) };
  }

  /**
   * A table's cells, row by row. With the table's columns known, each cell
   * stands where Typst puts it, in its row's first column that no cell before
   * it and no row span from above covers (row table.cell-order). There its
   * column span is cut to the free run, which a held column or the row's end
   * ends (rows table.span-over-cell, table.span-past-columns), and its row span
   * to the rows left (row table.rowspan-rows); each cut is recorded (T4:
   * DS2-57). After a row's own cells comes one empty cell for each of its
   * columns still free (T4: DS2-56). With no columns written there is nothing
   * to place against, and the cells are written as they stand (DS2-11).
   */
  private cells(
    rows: readonly (readonly TableCell[])[],
    columns: number | undefined,
  ): { readonly open: string; readonly blocks: PBlock[] }[] {
    const out: { readonly open: string; readonly blocks: PBlock[] }[] = [];
    /** held[r]: the runs of columns, [from, to), that row spans from rows above hold in row r. */
    const held: [number, number][][] = rows.map(() => []);
    rows.forEach((row, r) => {
      let at = 0; // the column after this row's last cell
      for (const cell of row) {
        let colspan = this.columnSpan(cell.colspan);
        let rowspan = this.rowSpan(cell.rowspan);
        if (columns !== undefined) {
          const start = firstFree(held[r], at);
          // The mapping counts the columns so that every cell has one.
          if (start >= columns)
            throw new Error(
              "Typst engine: a table row holds more cells than the table has columns",
            );
          const next = nextHeld(held[r], start);
          const end = next !== undefined && next < columns ? next : columns;
          if (colspan.n > end - start) {
            this.cut(
              cell.colspan!,
              end < columns ? "table.span-over-cell" : "table.span-past-columns",
            );
            colspan = { n: end - start };
          }
          if (rowspan.n > rows.length - r) {
            this.cut(cell.rowspan!, "table.rowspan-rows");
            rowspan = { n: rows.length - r };
          }
          for (let below = r + 1; below < r + rowspan.n; below++)
            held[below].push([start, start + colspan.n]);
          at = start + colspan.n;
        }
        const spans: string[] = [];
        const colspanText = spanText(colspan);
        if (colspanText !== undefined) spans.push(`colspan: ${colspanText}`);
        const rowspanText = spanText(rowspan);
        if (rowspanText !== undefined) spans.push(`rowspan: ${rowspanText}`);
        // T4: typst-emitter-construction.md line 8.8; DS2-11 — a span left out is not written, and the cell is.
        const open = spans.length > 0 ? `table.cell(${spans.join(", ")})[` : "[";
        out.push({ open, blocks: this.blocks(cell.blocks) });
      }
      if (columns !== undefined)
        for (let i = freeColumns(held[r], at, columns); i > 0; i--)
          out.push({ open: "[", blocks: [] });
    });
    return out;
  }

  /**
   * The inline nodes of one container. Adjacent text nodes are merged
   * (typst-emitter-construction.md part 6), after each has had its newline characters and
   * tabs made spaces (DS2-16, DS2-17, DS2-37).
   */
  inlines(nodes: readonly Inline[]): PInline[] {
    const out: PInline[] = [];
    let text: string | undefined;
    const flush = (): void => {
      if (text !== undefined) out.push({ k: "text", pieces: pieces(text) });
      text = undefined;
    };
    for (const node of nodes) {
      if (node.kind === "text") {
        text = (text ?? "") + this.spaced(node);
        continue;
      }
      flush();
      this.inline(node, out);
    }
    flush();
    return out;
  }

  /** T4: DS2-16, DS2-17, DS2-37 — each newline character and each tab becomes a space; a tab is recorded. */
  private spaced(node: Slot<string>): string {
    let tab = false;
    let s = "";
    for (const c of String(node.value)) {
      if (c === TAB) tab = true;
      s += c === TAB || NEWLINE_CHARS.has(c) ? " " : c;
    }
    if (tab) this.losses.push({ where: node.where, field: node.field, rule: "markup.tab" });
    return s;
  }

  private inline(node: Exclude<Inline, { kind: "text" }>, out: PInline[]): void {
    switch (node.kind) {
      case "linebreak":
        out.push({ k: "linebreak" });
        return;
      case "style":
        out.push({ k: "call", open: `#${node.name}[`, body: this.inlines(node.body) });
        return;
      case "link": {
        const target = this.str(node.target, "link");
        this.wrapped(target === undefined ? undefined : `#link(${target})[`, node.body, out);
        return;
      }
      case "text-style": {
        const args: string[] = [];
        if (node.fill !== undefined) {
          const fill = this.str(node.fill, "rgb");
          if (fill !== undefined) args.push(`fill: rgb(${fill})`);
        }
        if (node.size !== undefined) {
          const slot = node.size;
          const size = this.write(slot, (o) => writeFontSize(slot.value, o));
          if (size !== undefined) args.push(`size: ${size}`);
        }
        if (node.font !== undefined) {
          const font = this.str(node.font);
          if (font !== undefined) args.push(`font: ${font}`);
        }
        this.wrapped(args.length > 0 ? `#text(${args.join(", ")})[` : undefined, node.body, out);
        return;
      }
      case "highlight": {
        const fill = this.str(node.fill, "rgb");
        this.wrapped(
          fill === undefined ? undefined : `#highlight(fill: rgb(${fill}))[`,
          node.body,
          out,
        );
        return;
      }
      case "footnote":
        out.push({ k: "footnote", blocks: this.blocks(node.blocks) });
        return;
      case "label": {
        const slot = node.name;
        const label = this.write(slot, (o) => writeLabel(slot.value, o));
        if (label !== undefined)
          out.push({ k: "label", text: label, literal: label.startsWith("<") });
        return;
      }
      case "image": {
        // T4: DS2-8, DS2-11 — the name, else the title, else "image"; the size
        // only when both values are written.
        const name = this.comment(node.name);
        const title = name === undefined ? this.comment(node.title) : undefined;
        const width = this.comment(node.width);
        const height = this.comment(node.height);
        const size = width !== undefined && height !== undefined ? ` ${width} × ${height}` : "";
        out.push({ k: "comment", text: `/* [image: ${name ?? title ?? "image"}${size}] */` });
        return;
      }
      case "page-counter":
        out.push({ k: "counter", text: PAGE_COUNTER[node.form] });
        return;
      default: {
        const unknown: never = node;
        throw new Error(
          `Typst engine: unknown inline kind "${String((unknown as { kind: unknown }).kind)}"`,
        );
      }
    }
  }

  /** A call around a body; with its only argument left out, the body alone (DS2-11). */
  private wrapped(open: string | undefined, body: readonly Inline[], out: PInline[]): void {
    const inner = this.inlines(body);
    if (open === undefined) out.push(...inner);
    else out.push({ k: "call", open, body: inner });
  }
}

/** Split text into single spaces, runs of two or more (DS2-17) and the rest. */
function pieces(text: string): Piece[] {
  const out: Piece[] = [];
  let at = 0;
  const other = (s: string): void => {
    let start = 0;
    for (let i = 0; i <= s.length; i++) {
      if (i === s.length || s[i] === " ") {
        if (i > start) out.push({ k: "chars", s: s.slice(start, i) });
        if (i < s.length) out.push({ k: "space", plain: true });
        start = i + 1;
      }
    }
  };
  for (const m of text.matchAll(SPACE_RUN)) {
    other(text.slice(at, m.index));
    out.push({ k: "run", s: m[0] });
    at = m.index + m[0].length;
  }
  other(text.slice(at));
  return out;
}

// ─── Tables: spans and placement (DS2-56, DS2-57, DS2-61) ──────────────

/** A span as written: `text` as its writer wrote it, absent once cut; `n` the columns or rows it covers. */
interface Span {
  readonly text?: string;
  readonly n: number;
}

/** What a span is written as: its writer's text, or after a cut the number, and nothing for one. */
function spanText(span: Span): string | undefined {
  if (span.text !== undefined) return span.text;
  return span.n > 1 ? String(span.n) : undefined; // typst-emitter-construction.md line 8.8
}

/** T4: DS2-61, DS2-5 — a column span whose text is an integer above 1000, however large. */
function aboveColumnLimit(value: unknown): boolean {
  const text = asText(value);
  return /^[0-9]+$/.test(text) && BigInt(text) > MAX_COLUMN_SPAN;
}

/** The first column at or after `from` that no run in `held` covers. */
function firstFree(held: readonly [number, number][], from: number): number {
  let column = from;
  for (let moved = true; moved;) {
    moved = false;
    for (const [a, b] of held)
      if (column >= a && column < b) {
        column = b;
        moved = true;
      }
  }
  return column;
}

/** The first column after a free column `from` that a run in `held` covers, if any. */
function nextHeld(held: readonly [number, number][], from: number): number | undefined {
  let next: number | undefined;
  for (const [a] of held) if (a > from && (next === undefined || a < next)) next = a;
  return next;
}

/**
 * The columns from `from` to the row's end that no run in `held` covers. The
 * runs never overlap: a cell takes only columns free in its own row, and a
 * run from above covers its column in every row it reaches.
 */
function freeColumns(held: readonly [number, number][], from: number, columns: number): number {
  let free = columns - from;
  for (const [a, b] of held) free -= Math.max(0, Math.min(b, columns) - Math.max(a, from));
  return free;
}

/** What a span covers when the integer writer writes it, else 1 (T4: DS2-R25 (1)). */
function written(value: unknown): number {
  const out = createOut();
  return writePositiveInteger(value, out).ok ? Number(out.text()) : 1;
}

/**
 * How many columns a column span covers, as the serializer writes it: 1000
 * for an integer above 1000 (T4: DS2-61), else the integer the writer writes,
 * else 1 (DS2-R25 (1)). The mapping counts a table's columns with this, so that
 * the count and the placement agree.
 */
export function spanColumns(slot: Slot<number> | undefined): number {
  if (slot === undefined) return 1;
  return aboveColumnLimit(slot.value) ? Number(MAX_COLUMN_SPAN) : written(slot.value);
}

/** How many rows a row span covers, as the serializer writes it before any cut (T4: DS2-R25 (1)). */
export function spanRows(slot: Slot<number> | undefined): number {
  return slot === undefined ? 1 : written(slot.value);
}

// ─── DS2-50: which single spaces are strings ───────────────────────────

/**
 * What stands next to a single space once comments, labels, the brackets of
 * inline calls and nodes that write nothing are passed over (T4: DS2-50).
 * "edge" is the start or the end of a paragraph, a heading body or a list
 * item's text; a table cell's and a footnote's content are blocks, whose
 * paragraphs have those edges (typst-emitter-construction.md part 4).
 */
type Neighbour =
  | { readonly t: "edge" }
  | { readonly t: "linebreak" }
  | { readonly t: "footnote" }
  | { readonly t: "solid" }
  | { readonly t: "space"; readonly piece: { plain: boolean } };

function flatten(inlines: readonly PInline[], out: Neighbour[]): void {
  for (const x of inlines) {
    switch (x.k) {
      case "text":
        for (const p of x.pieces)
          out.push(p.k === "space" ? { t: "space", piece: p } : { t: "solid" });
        break;
      case "call":
        flatten(x.body, out); // its brackets put nothing between (DS2-50)
        break;
      case "label":
      case "comment":
        break; // nothing between (DS2-50)
      case "linebreak":
        out.push({ t: "linebreak" });
        break;
      case "footnote":
        out.push({ t: "footnote" });
        break;
      case "counter":
        out.push({ t: "solid" }); // a page counter displays text (supportive)
        break;
    }
  }
}

/**
 * T4: DS2-50 — a single space is a string when, on either side, there is the
 * edge of its range (case 1) or a line break (case 2); when a footnote call is
 * on its right (case 3); or when on its left there is a single space that was
 * written plain (case 4). Otherwise it is plain. Decided left to right, so
 * case 4 sees what the space on the left became.
 */
function decideSpaces(range: readonly PInline[]): void {
  const n: Neighbour[] = [{ t: "edge" }];
  flatten(range, n);
  n.push({ t: "edge" });
  for (let i = 1; i < n.length - 1; i++) {
    const here = n[i];
    if (here.t !== "space") continue;
    const left = n[i - 1];
    const right = n[i + 1];
    const string =
      left.t === "edge" ||
      left.t === "linebreak" ||
      (left.t === "space" && left.piece.plain) ||
      right.t === "edge" ||
      right.t === "linebreak" ||
      right.t === "footnote";
    here.piece.plain = !string;
  }
}

// ─── Step 2: laying the output down ────────────────────────────────────

/**
 * What a written stretch counts as for DS2-34 and DS2-53: white space, a
 * comment, a label, a bracket of a call that adds only a style, DS2-58's #[],
 * which those rules and DS2-50 do not count as written, or anything else.
 */
type Kind = "space" | "comment" | "label" | "style" | "separator" | "other";

type Token =
  | { readonly lit: string }
  | {
      readonly markup: string;
      readonly prev: string;
      readonly lineStart: boolean;
      readonly lead: string;
      readonly afterExpression: boolean;
    };

/** What a line may hold before its token's marker: plain spaces, then ASCII digits (markup.dot). */
const LEAD = /^ *[0-9]*$/;

interface LitOptions {
  /** It ends an embedded expression (DS2-20). */
  readonly expression?: boolean;
  /** It opens a content block, so what follows is at a line start (parser.rs:782). */
  readonly opensBlock?: boolean;
  /** What follows is at a line start: right after a list or enum marker (parser.rs:185, 195). */
  readonly lineStartAfter?: boolean;
  /** It is a line comment, which DS2-58 passes over. */
  readonly lineComment?: boolean;
}

class Emitter {
  private readonly tokens: Token[] = [];
  private last = "";
  /**
   * What has been written since the line start, or since a comment that kept
   * it, when that is markup text of plain spaces and then ASCII digits; ""
   * right at a line start; undefined once anything else has been written.
   * Plain spaces and comments are trivia and keep the line start (kind.rs:369-378;
   * DS2-R26). Digits end it, but Typst reads them and the markup written next as
   * one token, since a node that writes nothing puts nothing between (T4:
   * DS2-68; markup.dot).
   */
  private lead: string | undefined = ""; // the start of the output
  private afterExpression = false;
  /** Nothing has been written since a content block's [ (DS2-42). */
  private justOpened = false;
  /** A line comment was written; a newline is due before anything else (DS2-R3). */
  private newlineDue = false;
  /**
   * The kind of the last list written, and whether only white space, comments,
   * labels and the brackets of calls that add only a style followed it (DS2-34, DS2-53).
   */
  private lastList: "list" | "enum" | undefined;
  private onlyTrivia = false;
  /**
   * The last thing written, passing over white space and line comments, is an
   * item of a list in marker form (DS2-58).
   */
  private afterMarkerItem = false;

  lit(text: string, kind: Kind = "other", options: LitOptions = {}): void {
    if (text === "") return;
    this.writeDueNewline();
    this.tokens.push({ lit: text });
    this.last = lastChar(text);
    if (options.opensBlock === true || options.lineStartAfter === true) this.lead = "";
    else if (text.endsWith("\n")) this.lead = "";
    else if (kind === "comment")
      this.lead = this.atLineStart() ? "" : undefined; // a comment keeps the line start (kind.rs:369-378)
    else this.lead = undefined;
    this.justOpened = options.opensBlock === true;
    this.afterExpression = options.expression === true;
    if (kind === "other") this.onlyTrivia = false;
    if (kind !== "space" && options.lineComment !== true) this.afterMarkerItem = false;
  }

  markup(text: string): void {
    if (text === "") return;
    this.writeDueNewline();
    this.tokens.push({
      markup: text,
      prev: this.last,
      lineStart: this.lead !== undefined,
      lead: this.lead ?? "",
      afterExpression: this.afterExpression,
    });
    this.last = lastChar(text);
    // T4: DS2-R26 — plain spaces are trivia, which keeps the line start
    // (kind.rs:369-378); DS2-68 — digits after them are carried as the lead.
    const line = this.lead === undefined ? undefined : this.lead + text;
    this.lead = line !== undefined && LEAD.test(line) ? line : undefined;
    this.justOpened = false;
    this.afterExpression = false;
    this.onlyTrivia = false;
    this.afterMarkerItem = false;
  }

  /** Whether the line start holds: only trivia has been written since it (DS2-R26). */
  private atLineStart(): boolean {
    return this.lead !== undefined && /^ *$/.test(this.lead);
  }

  /** T4: DS2-R3 — a line comment is followed by a newline before anything else; none at the end. */
  lineComment(text: string): void {
    this.lit(text, "comment", { lineComment: true });
    this.newlineDue = true;
  }

  private writeDueNewline(): void {
    if (!this.newlineDue) return;
    this.newlineDue = false;
    this.lit("\n", "space");
  }

  blocks(blocks: readonly PBlock[]): void {
    blocks.forEach((block, i) => {
      if (i > 0) this.lit("\n\n", "space"); // T3: lexer.rs:143-144, a paragraph break
      this.block(block);
    });
  }

  private block(block: PBlock): void {
    switch (block.k) {
      case "paragraph":
        if (block.open === undefined) {
          // T4: DS2-58 — #[] at column 0 ends the item the comment would leave open.
          if (this.afterMarkerItem && startsWithComment(block.inlines))
            this.lit(END_ITEM, "separator", { expression: true });
          this.range(block.inlines);
        } else {
          this.lit(block.open, "other", { opensBlock: true });
          this.range(block.inlines);
          this.lit("]", "other", { expression: true });
        }
        return;
      case "heading":
        this.lit(block.open, "other", { opensBlock: block.functionForm });
        this.range(block.inlines);
        if (block.functionForm) this.lit("]", "other", { expression: true });
        return;
      case "list":
        this.list(block.list, 0);
        return;
      case "table":
        // T4: DS2-R19 (4) — the table call on several lines, as main writes it.
        this.lit("#table(\n  ");
        if (block.columns !== undefined) this.lit(`${block.columns},\n  `);
        block.cells.forEach((cell, i) => {
          if (i > 0) this.lit(", ");
          this.lit(cell.open, "other", { opensBlock: true });
          this.blocks(cell.blocks);
          this.lit("]");
        });
        this.lit("\n)", "other", { expression: true });
        return;
      case "section":
        // T4: DS2-49 — the comment, DS2-R3's newline, then the section's blocks.
        this.lineComment(block.comment);
        this.blocks(block.blocks);
        return;
      case "change":
        // T4: DS2-53 — underline or strike adds only a style, so its brackets are passed over.
        this.lit(block.open, "style", { opensBlock: true });
        this.blocks(block.blocks);
        this.lit("]", "style", { expression: true });
        return;
    }
  }

  /**
   * A list in marker form, or in function form when, since the last item of a
   * list of the same kind, only white space, comments, labels and the brackets
   * of calls that add only a style have been written (T4: DS2-34, DS2-53,
   * DS2-R19 (1)). A list with no items writes nothing and is not a list for the
   * next one (T4: DS2-54).
   */
  private list(list: PList, depth: number): void {
    if (list.items.length === 0) return;
    const kind = list.ordered ? "enum" : "list";
    const functionForm = this.onlyTrivia && this.lastList === kind;
    if (functionForm) {
      this.lit(`#${kind}(`);
      list.items.forEach((item, i) => {
        if (i > 0) this.lit(", ");
        this.lit("[", "other", { opensBlock: true });
        this.range(item.inlines);
        // T4: DS2-43 — the item's text, a newline, the child at column 0.
        if (item.children !== undefined) {
          this.lit("\n", "space");
          this.list(item.children, 0);
        }
        this.lit("]");
      });
      this.lit(")", "other", { expression: true });
    } else {
      // T4: DS2-42 — first inside a content block's [: a newline right after the [.
      if (this.justOpened) this.lit("\n", "space");
      const marker = `${"  ".repeat(depth)}${list.ordered ? "+" : "-"} `;
      list.items.forEach((item, i) => {
        if (i > 0) this.lit("\n", "space");
        this.lit(marker, "other", { lineStartAfter: true });
        this.range(item.inlines);
        if (item.children !== undefined) {
          this.lit("\n", "space");
          this.list(item.children, depth + 1); // two spaces per level (markup.list-item-end)
        }
      });
    }
    this.lastList = kind;
    this.onlyTrivia = true;
    this.afterMarkerItem = !functionForm;
  }

  /** The inline content of a paragraph, a heading body or a list item's text. */
  private range(inlines: readonly PInline[]): void {
    decideSpaces(inlines);
    this.inlines(inlines);
  }

  private inlines(inlines: readonly PInline[]): void {
    for (const x of inlines) {
      switch (x.k) {
        case "text": {
          let markup = "";
          for (const p of x.pieces) {
            if (p.k === "chars") markup += p.s;
            else if (p.k === "space" && p.plain) markup += " ";
            else {
              this.markup(markup);
              markup = "";
              // T4: DS2-17, DS2-50 — a run of spaces, or a single space that is
              // not plain, is a string, through the string writer.
              const str = createOut();
              writeString(p.k === "run" ? p.s : " ", str);
              this.lit(`#${str.text()}`, "other", { expression: true });
            }
          }
          this.markup(markup);
          break;
        }
        case "call":
          // T4: DS2-50, DS2-53 — a call around inline content adds only a style.
          this.lit(x.open, "style", { opensBlock: true });
          this.inlines(x.body);
          this.lit("]", "style", { expression: true });
          break;
        case "label":
          this.lit(x.text, "label", { expression: !x.literal });
          break;
        case "comment":
          this.lit(x.text, "comment");
          break;
        case "linebreak":
          this.lit("\\ "); // typst-emitter-construction.md line 8.5; lexer.rs:542-543
          break;
        case "footnote":
          this.lit("#footnote[", "other", { opensBlock: true });
          this.blocks(x.blocks);
          this.lit("]", "other", { expression: true });
          break;
        case "counter":
          this.lit(x.text, "other", { expression: true });
          break;
      }
    }
  }

  /** Step 3: escape each stretch of markup text, from right to left (DS2-R7). */
  render(): string {
    const parts: string[] = new Array<string>(this.tokens.length);
    let next = "";
    for (let i = this.tokens.length - 1; i >= 0; i--) {
      const token = this.tokens[i];
      let text: string;
      if ("lit" in token) {
        text = token.lit;
      } else {
        const out = createOut();
        writeMarkup(token.markup, { ...token, next }, out);
        text = out.text();
      }
      parts[i] = text;
      next = firstTwo(text, next);
    }
    return parts.join("");
  }
}

/** Whether the first inline of a block that writes anything is a block comment (DS2-58). */
function startsWithComment(inlines: readonly PInline[]): boolean {
  for (const x of inlines) {
    if (x.k === "text" && x.pieces.length === 0) continue; // an empty text writes nothing
    return x.k === "comment";
  }
  return false;
}

/** The last character of a non-empty text, by code point. */
function lastChar(text: string): string {
  const code = text.codePointAt(text.length - 1) ?? 0;
  // A low surrogate ends a pair; take the whole character.
  return code >= 0xdc00 && code <= 0xdfff && text.length > 1 ? text.slice(-2) : text.slice(-1);
}

/** The first two characters of `text` followed by `next`, by code point. */
function firstTwo(text: string, next: string): string {
  const head = Array.from(text.slice(0, 4)).slice(0, 2).join("");
  return Array.from(head + next.slice(0, 4))
    .slice(0, 2)
    .join("");
}

// ─── The serializer ────────────────────────────────────────────────────

/** Turn the tree into Typst source, and list every value left out (T4: DS2-1, DS2-3). */
export function serialize(doc: TypstDocument): Serialized {
  const prep = new Preparer();
  const page = doc.setPage !== undefined ? prep.setPage(doc.setPage) : undefined;
  const blocks = prep.blocks(doc.blocks);

  const emit = new Emitter();
  if (page !== undefined) {
    emit.lit(page);
    // T4: DS2-R9, DS2-R15 (2) — the blank-line join when blocks follow, one newline when none do.
    emit.lit(blocks.length > 0 ? "\n\n" : "\n", "space");
  }
  emit.blocks(blocks);
  return { text: emit.render(), losses: prep.losses };
}
