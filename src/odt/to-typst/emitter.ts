/**
 * Typst emitter for the ODT document model.
 *
 * Converts the structured document model produced by the ODT parser into
 * a Typst markup string (.typ). Zero runtime dependencies — the emitter is
 * a pure function over OdtDocumentModel and produces output written for and
 * tested with Typst 0.15.1:
 *
 *   typst compile document.typ document.pdf
 *
 * Structural coverage:
 *  - Headings levels 1–6 (= through ======), or #heading(depth: n)[…]
 *    when the heading's own text holds a <name> label
 *  - Paragraphs with text-align via #align(), and justified ones via
 *    #par(justify: true)
 *  - Bold, italic, underline, strikethrough, superscript, subscript
 *  - Hyperlinks via #link()
 *  - Footnotes and endnotes via #footnote[]
 *  - Bookmarks as Typst labels for point and start positions: <name> for a
 *    name of ASCII letters, digits, _ - . and : that does not start with
 *    . or :, and #label("…") for any other name that is not empty
 *  - Text fields: pageNumber and pageCount mapped to Typst counters;
 *    all others rendered as their stored evaluated value
 *  - Unordered and ordered lists with nested sub-lists
 *  - Tables via #table(), merged cells via table.cell(colspan:, rowspan:),
 *    and column widths when the first row has one cell for each column
 *  - Named sections with comment headers
 *  - Tracked changes: final (default), original, and changes modes
 *
 * Tier 2 character style coverage (SpanStyle):
 *  - fontColor       → #text(fill: rgb("..."))[]
 *  - fontSize        → #text(size: Npt)[]
 *  - fontFamily      → #text(font: "...")[]
 *  - highlightColor  → #highlight(fill: rgb("..."))[]
 *
 * Page geometry (PageLayout) → #set page(width:, height:, margin: (...))
 *
 * Not written: the model's metadata, header, footer, firstPageHeader and
 * firstPageFooter; PageLayout.orientation; on a paragraph, its styleName,
 * textStyle and every paragraphStyle field but textAlign; on a heading, its
 * styleName, textStyle and paragraphStyle, textAlign included; a table's
 * styleName; a row's rowStyle and isHeader; a cell's styleName, textStyle
 * and cellStyle other than columnWidth, and its spans when it has a body;
 * SpanStyle's textTransform, fontVariant, textShadow and letterSpacing; the
 * text of a span marked hidden; an image's data, mediaType, description,
 * anchorType and wrapMode; a note's noteClass, id and citation (Typst
 * numbers its footnotes); a tracked change's changeId, author and date; a
 * field's fixed and name, and the stored value of a pageNumber or pageCount
 * field.
 *
 * Images: base64 image data cannot be embedded inline in Typst without
 * filesystem access. Each image is emitted as a block comment placeholder
 * preserving its document position. It holds the image's name (else its
 * title, else the word image) and, when both are written, its width and
 * height; here the comment's closing characters are shown as *\/:
 *
 *   /* [image: name 17cm × 5.74cm] *\/
 *
 * Consumers that need images in the PDF should extract ImageNode.data
 * (base64) from the model, write the files alongside the .typ output,
 * and substitute the placeholders with #image("filename") calls.
 *
 * Text content is escaped for Typst markup mode. These characters are
 * always prefixed with a backslash: \ # [ ] $ ` * _ ' " ~ < @
 * Others are escaped only where Typst would read them as markup, among
 * them: at the start of a line, = and, before white space, - + / and the
 * . after a number; elsewhere, - before - or ?, / before / or *, and the
 * first . of ...; and a ( . or ; right after an embedded expression. The
 * rows of spec/typst-syntax.md give every condition in full.
 *
 * A tab or a newline character in text is written as a space. A run of two
 * or more spaces, and a single space that Typst would drop, such as one at
 * the start or the end of a paragraph or beside a line break, is written as
 * a string, #"…".
 */

import { readOdt } from "../read/index.js";
import type {
  BodyNode,
  FieldNode,
  ImageNode,
  InlineNode,
  ListNode,
  OdtDocumentModel,
  PageLayout,
  ParagraphNode,
  ReadOdtOptions,
  TableCellNode,
  TableNode,
  TextSpan,
  TrackedChangeNode,
} from "../read/index.js";
import { serialize, spanColumns, spanRows } from "./typst/index.js";
import type {
  Block,
  Inline,
  List,
  SetPage,
  Slot,
  StyleName,
  Table,
  TableCell,
  TypstDocument,
} from "./typst/index.js";

// ============================================================
// Public options type
// ============================================================

/**
 * Options for the Typst emitter.
 */
export interface TypstEmitOptions {
  /**
   * Controls how tracked changes are emitted. Mirrors ReadOdtOptions.trackedChanges.
   *
   * "final" (default): TrackedChangeNode values render as their insertion body;
   *   deletions produce no output. Matches the "final" parse mode behavior.
   * "original": TrackedChangeNode values render as their deletion body;
   *   insertions produce no output. Matches the "original" parse mode behavior.
   * "changes": insertions → #underline[], deletions → #strike[],
   *   format-change → body content only with no wrapper.
   *
   * Set readOdt and modelToTypst to the same mode for consistent results.
   * When readOdt is called with "final" (default), no TrackedChangeNode values
   * are emitted by the parser and this option has no effect.
   */
  trackedChanges?: "final" | "original" | "changes";
}

// ============================================================
// The mapping: model nodes to the Typst write engine's tree
// ============================================================
//
// T4: DS2-1 — each function below returns nodes of the engine's tree and
// builds no Typst text; a document value goes only into a typed slot, and the
// serializer writes it through that slot's writer. DS2-R18 (3) — each slot names
// where its value came from: the model type and the field's path in it, the
// way the DOCX reader's warnings name an element and its attribute.

/** A model value in a slot, or no slot when the model has no value. */
function maybe<T>(value: T | undefined, where: string, field: string): Slot<T> | undefined {
  return value === undefined ? undefined : { value, where, field };
}

/**
 * A block that writes nothing and is joined like any other block, where the
 * emitter wrote an empty string for one (T4: DS2-R19 (3)).
 */
const EMPTY_BLOCK: Block = { kind: "paragraph", inlines: [] };

// ─── The page ──────────────────────────────────────────────────────────

/** The fields of PageLayout that are page geometry; orientation is not written. */
const PAGE_FIELDS = [
  "width",
  "height",
  "marginTop",
  "marginBottom",
  "marginLeft",
  "marginRight",
] as const;

/** Each length as the model holds it (T4: DS2-12; rows length.page-size, length.page-margin). */
function mapPage(layout: PageLayout): SetPage {
  const page: { -readonly [K in keyof SetPage]: SetPage[K] } = {};
  for (const field of PAGE_FIELDS) page[field] = maybe(layout[field], "PageLayout", field);
  return page;
}

// ─── Blocks ────────────────────────────────────────────────────────────

function mapBlocks(nodes: readonly BodyNode[], options?: TypstEmitOptions): Block[] {
  return nodes.flatMap((node) => mapBlock(node, options));
}

/**
 * One model block as engine blocks. A tracked change shown without a wrapper
 * gives its blocks in place, so this returns a list.
 *
 * The switch is exhaustive (T4: DS2-4, LEAD-058): the `never` assignment in
 * `default` makes a new BodyNode kind a compile error here, and a model built
 * outside the type system throws naming the kind, as inline dispatch does
 * (LEAD-044).
 */
function mapBlock(node: BodyNode, options?: TypstEmitOptions): Block[] {
  switch (node.kind) {
    case "paragraph":
      return [mapParagraph(node, options)];
    case "heading":
      // T4: DS2-22, DS2-41, DS2-52 — the engine picks the form from the depth and the body.
      return [
        {
          kind: "heading",
          depth: { value: node.level, where: "HeadingNode", field: "level" },
          inlines: mapInlines(node.spans, options),
        },
      ];
    case "list":
      return [mapList(node, options)];
    case "table":
      // T4: DS2-30, DS2-R19 (3) — a table with no rows writes nothing.
      return [node.rows.length === 0 ? EMPTY_BLOCK : mapTable(node, options)];
    case "section":
      // T4: DS2-8, DS2-49 — the name goes to the line comment's slot.
      return [
        {
          kind: "section",
          name: maybe(node.name, "SectionNode", "name"),
          blocks: mapBlocks(node.body, options),
        },
      ];
    case "tracked-change":
      return mapTrackedChange(node, options);
    default: {
      const unhandled: never = node;
      throw new Error(
        `modelToTypst: unknown BodyNode kind "${String((unhandled as { kind: unknown }).kind)}"`,
      );
    }
  }
}

/**
 * T4: typst-emitter-construction.md line 8.3 — justify is written #par(justify: true)[…];
 * line 8.13 — any other alignment goes to the identifier writer as the model
 * holds it, which writes the five words it knows and leaves out any other.
 */
function mapParagraph(node: ParagraphNode, options?: TypstEmitOptions): Block {
  const inlines = mapInlines(node.spans, options);
  const textAlign = node.paragraphStyle?.textAlign;
  if (textAlign === undefined) return { kind: "paragraph", inlines };
  if (textAlign === "justify") return { kind: "paragraph", wrap: { kind: "justify" }, inlines };
  return {
    kind: "paragraph",
    wrap: {
      kind: "align",
      align: { value: textAlign, where: "ParagraphNode", field: "paragraphStyle.textAlign" },
    },
    inlines,
  };
}

/** T4: DS2-23, DS2-34, DS2-42, DS2-43, DS2-53, DS2-54, DS2-R23 — the engine decides the form. */
function mapList(node: ListNode, options?: TypstEmitOptions): List {
  return {
    kind: "list",
    ordered: node.ordered,
    items: node.items.map((item) => ({
      inlines: mapInlines(item.spans, options),
      ...(item.children !== undefined ? { children: mapList(item.children, options) } : {}),
    })),
  };
}

/**
 * T4: typst-emitter-construction.md part 4 — in "changes" mode an insertion is underlined
 * and a deletion struck through; a format change, and a change in any other
 * mode, gives its blocks with no wrapper, or the empty block when it has none
 * (DS2-R19 (3)). Line 8.14 — any other changeType in "changes" mode throws,
 * naming it (DS2-4's form).
 */
function mapTrackedChange(node: TrackedChangeNode, options?: TypstEmitOptions): Block[] {
  const blocks = mapBlocks(node.body, options);
  if (options?.trackedChanges === "changes") {
    switch (node.changeType) {
      case "insertion":
        return [{ kind: "change", call: "underline", blocks }];
      case "deletion":
        return [{ kind: "change", call: "strike", blocks }];
      case "format-change":
        break;
      default: {
        const unhandled: never = node.changeType;
        throw new Error(
          `modelToTypst: unknown TrackedChangeNode changeType "${String(unhandled)}"`,
        );
      }
    }
  }
  return blocks.length > 0 ? blocks : [EMPTY_BLOCK];
}

// ─── Tables ────────────────────────────────────────────────────────────

/**
 * A span the engine is handed: any but an absent one or a number of 1 or less
 * (typst-emitter-construction.md line 8.8; DS2-R25 (1)). T4: DS2-69 — a value of another type,
 * which only a model built in code holds, goes to the integer writer, which
 * writes it or leaves it out and records the loss (DS2-3, DS2-5, DS2-11).
 */
function span(value: number | undefined, field: string): Slot<number> | undefined {
  const unhanded = value === undefined || (typeof value === "number" && value <= 1);
  return unhanded ? undefined : { value, where: "TableCellNode", field };
}

/**
 * T4: typst-emitter-construction.md lines 8.8 to 8.10, DS2-24.
 * - The column count is the widest row's: in each row, the columns each cell
 *   covers, plus the columns that a row span from a row above still holds. A
 *   span covers what the engine writes for it (spanColumns, spanRows): a span
 *   left out counts as absent, so one column or one row (DS2-11, DS2-R25 (1)), and
 *   a column span above 1000 covers 1000 (DS2-61).
 * - The cells are handed row by row; the engine places them, pads a short row
 *   and cuts a span that does not fit (DS2-56, DS2-57).
 * - A cell's content is its body when the model has one, else its spans as
 *   one paragraph.
 * - The widths are handed only when the first row gives one cell for each
 *   column: the model keeps no list of the table's columns, and the reader
 *   puts a column's width on the cell that starts at that column. An entry is
 *   undefined where that cell has no width; the engine writes 1fr there
 *   (DS2-R22 (3)). Otherwise no width is handed, and none is recorded as lost
 *   (DS2-55).
 */
function mapTable(node: TableNode, options?: TypstEmitOptions): Table {
  const rows: TableCell[][] = [];
  /** held[r]: the columns of row r that row spans from rows above it hold. */
  const held: number[] = [];
  let columns = 0;
  let firstRowFits = false;

  node.rows.forEach((row, r) => {
    let width = held[r] ?? 0;
    let eachCoversOne = true;
    const cells: TableCell[] = [];
    for (const cell of row.cells) {
      const colspan = span(cell.colSpan, "colSpan");
      const rowspan = span(cell.rowSpan, "rowSpan");
      const across = spanColumns(colspan);
      const last = Math.min(r + spanRows(rowspan), node.rows.length);
      for (let below = r + 1; below < last; below++) held[below] = (held[below] ?? 0) + across;
      width += across;
      if (across !== 1) eachCoversOne = false;
      cells.push({ colspan, rowspan, blocks: mapCellContent(cell, options) });
    }
    rows.push(cells);
    if (r === 0) firstRowFits = eachCoversOne;
    columns = Math.max(columns, width);
  });

  const firstRow = node.rows[0].cells;
  const widths =
    firstRowFits && firstRow.length === columns
      ? firstRow.map((cell) =>
          maybe(cell.cellStyle?.columnWidth, "TableCellNode", "cellStyle.columnWidth"),
        )
      : undefined;
  return {
    kind: "table",
    columns: { value: columns, where: "TableNode", field: "rows" },
    widths,
    rows,
  };
}

function mapCellContent(cell: TableCellNode, options?: TypstEmitOptions): Block[] {
  return cell.body !== undefined
    ? mapBlocks(cell.body, options)
    : [{ kind: "paragraph", inlines: mapInlines(cell.spans, options) }];
}

// ─── Inline nodes ──────────────────────────────────────────────────────

function mapInlines(nodes: readonly InlineNode[], options?: TypstEmitOptions): Inline[] {
  return nodes.flatMap((node) => mapInline(node, options));
}

/**
 * One model inline node as engine inline nodes; a node that writes nothing
 * gives none, so the text on its two sides meets (T4: DS2-R22 (6)).
 *
 * TextSpan has no `kind` property; all other InlineNode types do. The switch
 * is exhaustive over the remaining kinds (T4: LEAD-044): the `never`
 * assignment in `default` makes a new InlineNode kind a compile error here. At
 * runtime `default` is reached only by a model built outside the type system,
 * and throws naming the kind rather than emitting the node as text or dropping
 * it (T4: Scott, 2026-10-15, option B).
 */
function mapInline(node: InlineNode, options?: TypstEmitOptions): Inline[] {
  if (!("kind" in node)) return mapSpan(node);
  switch (node.kind) {
    case "image":
      return [mapImage(node)];
    case "note":
      // T4: typst-emitter-construction.md part 4 — a footnote around the note's blocks; an endnote too.
      return [{ kind: "footnote", blocks: mapBlocks(node.body, options) }];
    case "bookmark":
      // T4: DS2-21 — a point or a start is a label, an end writes nothing;
      // typst-emitter-construction.md line 8.12 is carried.
      return node.position === "end"
        ? []
        : [{ kind: "label", name: { value: node.name, where: "BookmarkNode", field: "name" } }];
    case "field":
      return [mapField(node)];
    default: {
      const unhandled: never = node;
      throw new Error(
        `modelToTypst: unknown InlineNode kind "${String((unhandled as { kind: unknown }).kind)}"`,
      );
    }
  }
}

/** The calls around a span's text, innermost first, with the flag that asks for each (T4: DS2-R5; DS2-7). */
const SPAN_CALLS: readonly (readonly [StyleName, keyof TextSpan])[] = [
  ["super", "superscript"],
  ["sub", "subscript"],
  ["strike", "strikethrough"],
  ["underline", "underline"],
  ["emph", "italic"],
  ["strong", "bold"],
];

/**
 * T4: DS2-R5 — the span's text wrapped, innermost first, in super, sub, strike,
 * underline, emph and strong, then highlight, then text(fill, size, font),
 * then link outermost. typst-emitter-construction.md part 4 — a line break is a line break
 * and nothing else (lines 8.5, 8.6); a hidden span gives no node.
 */
function mapSpan(span: TextSpan): Inline[] {
  if (span.lineBreak) return [{ kind: "linebreak" }];
  if (span.hidden) return [];
  let out: Inline = { kind: "text", value: span.text, where: "TextSpan", field: "text" };
  for (const [name, flag] of SPAN_CALLS) {
    if (span[flag]) out = { kind: "style", name, body: [out] };
  }
  const style = span.style;
  if (style?.highlightColor !== undefined) {
    out = {
      kind: "highlight",
      fill: { value: style.highlightColor, where: "TextSpan", field: "style.highlightColor" },
      body: [out],
    };
  }
  if (
    style !== undefined &&
    (style.fontColor !== undefined ||
      style.fontSize !== undefined ||
      style.fontFamily !== undefined)
  ) {
    out = {
      kind: "text-style",
      fill: maybe(style.fontColor, "TextSpan", "style.fontColor"),
      size: maybe(style.fontSize, "TextSpan", "style.fontSize"),
      // T4: typst-emitter-construction.md line 8.11, carried — the reader's family list is one font name.
      font: maybe(style.fontFamily, "TextSpan", "style.fontFamily"),
      body: [out],
    };
  }
  if (span.href !== undefined) {
    out = {
      kind: "link",
      target: { value: span.href, where: "TextSpan", field: "href" },
      body: [out],
    };
  }
  return [out];
}

/** T4: DS2-8 — the placeholder, each value in the block comment's slot. */
function mapImage(node: ImageNode): Inline {
  return {
    kind: "image",
    name: maybe(node.name, "ImageNode", "name"),
    title: maybe(node.title, "ImageNode", "title"),
    width: maybe(node.width, "ImageNode", "width"),
    height: maybe(node.height, "ImageNode", "height"),
  };
}

/** T4: typst-emitter-construction.md lines 8.1 and 8.2 for the page fields; any other field is its value as text. */
function mapField(node: FieldNode): Inline {
  switch (node.fieldType) {
    case "pageNumber":
      return { kind: "page-counter", form: "current" };
    case "pageCount":
      return { kind: "page-counter", form: "final" };
    default:
      return { kind: "text", value: node.value, where: "FieldNode", field: "value" };
  }
}

// ============================================================
// Public API
// ============================================================

/**
 * Convert an OdtDocumentModel to a Typst markup string.
 *
 * This is the primary emitter function. It accepts a pre-parsed document
 * model and returns a .typ string with no side effects and no filesystem
 * access. Use this when you already have a model from readOdt() or when
 * you need fine-grained control over read options.
 *
 * @param model - The parsed ODT document model from readOdt().
 * @param options - Typst emitter options.
 * @returns Typst markup string (.typ).
 *
 * @example
 * ```typescript
 * import { readOdt } from "odf-kit/reader";
 * import { modelToTypst } from "odf-kit/typst";
 * import { readFileSync, writeFileSync } from "node:fs";
 *
 * const bytes = new Uint8Array(readFileSync("document.odt"));
 * const model = readOdt(bytes);
 * const typ = modelToTypst(model);
 * writeFileSync("document.typ", typ);
 * // then: typst compile document.typ document.pdf
 * ```
 */
export function modelToTypst(model: OdtDocumentModel, options?: TypstEmitOptions): string {
  // T4: DS2-3 — the engine collects every value it leaves out; publishing that
  // list waits for the warnings channel (LEAD-070), so the text alone is returned.
  return serialize(mapDocument(model, options)).text;
}

/**
 * The engine's tree for a model (T4: DS2-1). Internal: the pathway's barrel
 * publishes modelToTypst and odtToTypst only; the tests read the engine's
 * losses through this until LEAD-070 gives them a channel.
 */
export function mapDocument(model: OdtDocumentModel, options?: TypstEmitOptions): TypstDocument {
  return {
    setPage: model.pageLayout !== undefined ? mapPage(model.pageLayout) : undefined,
    blocks: mapBlocks(model.body, options),
  };
}

/**
 * Convert an .odt file directly to a Typst markup string.
 *
 * Convenience wrapper around readOdt() + modelToTypst(). Use modelToTypst()
 * directly when you need access to the document model, metadata, or want to
 * share a single readOdt() call between multiple emitters.
 *
 * @param bytes - The raw .odt file as a Uint8Array.
 * @param options - Combined emitter and read options. The trackedChanges
 *   field is forwarded to both readOdt() and modelToTypst() — set it once
 *   for consistent results across both steps.
 * @returns Typst markup string (.typ).
 *
 * @example
 * ```typescript
 * import { odtToTypst } from "odf-kit/typst";
 * import { readFileSync, writeFileSync } from "node:fs";
 *
 * const bytes = new Uint8Array(readFileSync("document.odt"));
 * const typ = odtToTypst(bytes);
 * writeFileSync("document.typ", typ);
 * // then: typst compile document.typ document.pdf
 * ```
 */
export function odtToTypst(bytes: Uint8Array, options?: TypstEmitOptions & ReadOdtOptions): string {
  const model = readOdt(bytes, options);
  return modelToTypst(model, options);
}
