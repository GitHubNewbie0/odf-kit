/**
 * The tree the Typst write engine serializes.
 *
 * T4: DS2-1 — the mapping builds these nodes and writes no Typst text; the
 * serializer is the only code that turns them into text. A document value
 * enters the tree only in a typed slot, and from there the output only
 * through the writer for that slot's context. Fixed syntax (call names,
 * markers, the alignment words' slot aside) is a closed set of constants in
 * the serializer, so no document value can become one (typst-emitter-construction.md part
 * 4). DS2-R18 (2): the tree has a paragraph node.
 */

/** Where a value came from, as the mapping names it (T4: DS2-R18 (3)). */
export interface Site {
  readonly where: string;
  readonly field: string;
}

/**
 * A document value in a typed slot. `T` is the type the model declares; a
 * value of another type is converted to text once by its writer (T4: DS2-5).
 */
export interface Slot<T> extends Site {
  readonly value: T;
}

// ─── The document ──────────────────────────────────────────────────────

export interface TypstDocument {
  /** Page geometry, written as `#set page(…)` (typst-emitter-construction.md part 4). */
  readonly setPage?: SetPage;
  readonly blocks: readonly Block[];
}

/** Each value goes through the length writer (rows length.page-size, length.page-margin). */
export interface SetPage {
  readonly width?: Slot<string>;
  readonly height?: Slot<string>;
  readonly marginTop?: Slot<string>;
  readonly marginBottom?: Slot<string>;
  readonly marginLeft?: Slot<string>;
  readonly marginRight?: Slot<string>;
}

// ─── Blocks ────────────────────────────────────────────────────────────

export type Block = Paragraph | Heading | List | Table | Section | Change;

export interface Paragraph {
  readonly kind: "paragraph";
  /** `#align(…)[…]` or `#par(justify: true)[…]` around the paragraph (typst-emitter-construction.md lines 8.3, 8.13). */
  readonly wrap?: Align | Justify;
  readonly inlines: readonly Inline[];
}

/** The alignment word goes through the identifier writer (row identifier.alignment). */
export interface Align {
  readonly kind: "align";
  readonly align: Slot<string>;
}

export interface Justify {
  readonly kind: "justify";
}

/** `= …` or `#heading(depth: n)[…]` (DS2-22, DS2-41, DS2-52). */
export interface Heading {
  readonly kind: "heading";
  /** Goes through the positive-integer writer. */
  readonly depth: Slot<number>;
  readonly inlines: readonly Inline[];
}

/** `- …` / `+ …`, or `#list(…)` / `#enum(…)` (DS2-23, DS2-34). */
export interface List {
  readonly kind: "list";
  readonly ordered: boolean;
  readonly items: readonly ListItem[];
}

export interface ListItem {
  readonly inlines: readonly Inline[];
  readonly children?: List;
}

/** `#table(…)` (typst-emitter-construction.md lines 8.8 to 8.10; DS2-56, DS2-57, DS2-61). */
export interface Table {
  readonly kind: "table";
  /** The column count, through the positive-integer writer. */
  readonly columns: Slot<number>;
  /**
   * One width per column, through the length writer (row
   * length.table-column); `undefined` for a column with no width, which is
   * written as the fixed `1fr`. When no width is written, the count is.
   */
  readonly widths?: readonly (Slot<string> | undefined)[];
  /**
   * The cells row by row, each with its spans as the model has them. The
   * serializer places them as Typst does (row table.cell-order), so it can cut
   * a span that does not fit and record the cut, and pad a short row.
   */
  readonly rows: readonly (readonly TableCell[])[];
}

/** `[…]`, or `table.cell(colspan: …, rowspan: …)[…]` when a span is given. */
export interface TableCell {
  readonly colspan?: Slot<number>;
  readonly rowspan?: Slot<number>;
  readonly blocks: readonly Block[];
}

/** `// Section: name`, then the section's blocks (DS2-8, DS2-49). */
export interface Section {
  readonly kind: "section";
  /** Goes through the line-comment writer. */
  readonly name?: Slot<string>;
  readonly blocks: readonly Block[];
}

/** A tracked change in "changes" mode: `#underline[…]` or `#strike[…]` around blocks. */
export interface Change {
  readonly kind: "change";
  readonly call: "underline" | "strike";
  readonly blocks: readonly Block[];
}

// ─── Inline nodes ──────────────────────────────────────────────────────

export type Inline =
  | Text
  | Linebreak
  | StyleCall
  | Link
  | TextStyle
  | Highlight
  | Footnote
  | Label
  | ImagePlaceholder
  | PageCounter;

/** Markup text, through the markup writer. */
export interface Text extends Slot<string> {
  readonly kind: "text";
}

/** `\ ` (typst-emitter-construction.md lines 8.5, 8.6). */
export interface Linebreak {
  readonly kind: "linebreak";
}

/** The calls that take no argument (DS2-7 for strong and emph). */
export type StyleName = "strong" | "emph" | "underline" | "strike" | "super" | "sub";

export interface StyleCall {
  readonly kind: "style";
  readonly name: StyleName;
  readonly body: readonly Inline[];
}

/** `#link("…")[…]`; the target goes through the string writer (row string.link-target). */
export interface Link {
  readonly kind: "link";
  readonly target: Slot<string>;
  readonly body: readonly Inline[];
}

/** `#text(fill: rgb("…"), size: …pt, font: "…")[…]`. */
export interface TextStyle {
  readonly kind: "text-style";
  /** Through the string writer, as rgb's argument (row string.rgb-hex). */
  readonly fill?: Slot<string>;
  /** Through the font-size writer. */
  readonly size?: Slot<number>;
  /** Through the string writer. */
  readonly font?: Slot<string>;
  readonly body: readonly Inline[];
}

/** `#highlight(fill: rgb("…"))[…]`. */
export interface Highlight {
  readonly kind: "highlight";
  readonly fill: Slot<string>;
  readonly body: readonly Inline[];
}

/** `#footnote[…]` around blocks. */
export interface Footnote {
  readonly kind: "footnote";
  readonly blocks: readonly Block[];
}

/** `<name>` or `#label("…")`, through the label writer (DS2-21). */
export interface Label {
  readonly kind: "label";
  readonly name: Slot<string>;
}

/** `/* [image: name width × height] *\/`, each value through the block-comment writer (DS2-8). */
export interface ImagePlaceholder {
  readonly kind: "image";
  readonly name?: Slot<string>;
  readonly title?: Slot<string>;
  readonly width?: Slot<string>;
  readonly height?: Slot<string>;
}

/** The page number or the page count (typst-emitter-construction.md lines 8.1, 8.2). */
export interface PageCounter {
  readonly kind: "page-counter";
  readonly form: "current" | "final";
}
