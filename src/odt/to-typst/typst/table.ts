/**
 * The Typst write engine's table: for each rule the engine applies, the id of
 * its row in spec/typst-syntax.json, with the row's context, chars and writer,
 * and the engine's condition.
 *
 * T3: each row records Typst's implementation at v0.15.1 (canon FA-1).
 * T4: DS2-1, DS2-2 — what is significant in each context is data, and the
 * extraction comes before the engine; DS2-R12 — the engine's condition for a row
 * is its writerWhen where it has one, and its when where it has none;
 * typst-emitter-construction.md 3.3 — tests/typst/typst-extraction.test.ts holds this table
 * to the extraction, field for field, and requires every row to be named.
 * DS2-R18 (3) — a loss names the row the value failed, by the id used here.
 */

/** The four writer actions of a row (typst-emitter-construction.md 3.1). */
export type WriterAction = "as-is" | "escape" | "other-form" | "leave-out";

export interface EngineRule {
  readonly context: string;
  readonly chars: readonly string[];
  readonly writer: WriterAction;
  readonly condition: string;
}

export const ENGINE_RULES = {
  "string.end-and-escape": {
    context: "string",
    chars: ['"', "\\"],
    writer: "escape",
    condition: "anywhere in the string's text",
  },
  "string.escape-sequences": {
    context: "string",
    chars: ["\\\\", '\\"', "\\n", "\\r", "\\t", "\\u{"],
    writer: "escape",
    condition: "a \\ in the string's text followed by \\, \", n, r, t, or u and {",
  },
  "string.rgb-hex": {
    context: "string",
    chars: [
      "#",
      "0",
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
      "9",
      "a",
      "b",
      "c",
      "d",
      "e",
      "f",
      "A",
      "B",
      "C",
      "D",
      "E",
      "F",
    ],
    writer: "leave-out",
    condition:
      "the string given to rgb, after one leading # is removed if present, holds a character that is not an ASCII hex digit, or has a length other than 3, 4, 6 or 8",
  },
  "string.link-target": {
    context: "string",
    chars: [],
    writer: "leave-out",
    condition: "the string given to link is empty, or longer than 8000 bytes in UTF-8",
  },
  "length.number": {
    context: "bare-length",
    chars: ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "."],
    writer: "as-is",
    condition:
      "ODF's number: ASCII digits with an optional . and ASCII digits after it, which may be none, or a . and ASCII digits; no exponent; at most 30 digits before the decimal point, leading zeros among them, in the number as written, which for pc and px is core's form",
  },
  "length.trailing-dot": {
    context: "bare-length",
    chars: ["."],
    writer: "other-form",
    condition:
      "a . directly after the digits and directly before the unit's letters, as in 21.cm: the . is followed by an identifier start, so it is not read as a decimal point (lexer.rs:986-992)",
  },
  "length.unit-suffix": {
    context: "bare-length",
    chars: ["pt", "mm", "cm", "in", "deg", "rad", "em", "fr", "%"],
    writer: "as-is",
    condition: "pt, mm, cm or in, with nothing after it",
  },
  "length.other-suffix": {
    context: "bare-length",
    chars: [],
    writer: "other-form",
    condition: "pc or px, written in another form; any other suffix is left out",
  },
  "length.sign": {
    context: "bare-length",
    chars: ["-", "\u2212"],
    writer: "as-is",
    condition: "a leading - or no sign; U+2212 is left out",
  },
  "length.page-size": {
    context: "bare-length",
    chars: [],
    writer: "as-is",
    condition: "a length; auto is not written from a document value",
  },
  "length.page-margin": {
    context: "bare-length",
    chars: [],
    writer: "as-is",
    condition: "the margin is a length; a margin given in % is left out",
  },
  "length.table-column": {
    context: "bare-length",
    chars: [],
    writer: "as-is",
    condition: "a length",
  },
  "font-size.number": {
    context: "font-size",
    chars: ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "e", "E", "+", "-"],
    writer: "as-is",
    condition: "a number of the form of when, whose value without its sign is below 10^30",
  },
  "font-size.sign": {
    context: "font-size",
    chars: ["-", "\u2212"],
    writer: "as-is",
    condition: "a leading - or no sign; U+2212 is left out",
  },
  "font-size.not-a-number": {
    context: "font-size",
    chars: [],
    writer: "leave-out",
    condition:
      "the text of the size is not a number of the form of row font-size.number, as Infinity or NaN",
  },
  "integer.decimal": {
    context: "positive-integer",
    chars: ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"],
    writer: "as-is",
    condition: "from 1 to 2^32 \u2212 1",
  },
  "integer.overflow": {
    context: "positive-integer",
    chars: [],
    writer: "leave-out",
    condition: "above 2^32 \u2212 1",
  },
  "integer.not-positive": {
    context: "positive-integer",
    chars: [],
    writer: "leave-out",
    condition:
      "zero or a negative given to one of the four arguments the writer writes an integer into, each declared NonZeroUsize: a table's columns, as a count (table.rs:137-141, through the count arm of TrackSizings, grid/mod.rs:455-463), a table cell's colspan and rowspan (table.rs:747-753), and a heading's depth (heading.rs:105-106)",
  },
  "integer.too-large": {
    context: "positive-integer",
    chars: [],
    writer: "leave-out",
    condition: "above 2^32 \u2212 1",
  },
  "table.cell-order": {
    context: "positive-integer",
    chars: [],
    writer: "other-form",
    condition:
      "every row is written full: after a row's own cells, one empty cell for each of its columns that no cell of its own and no row span from above covers",
  },
  "table.span-past-columns": {
    context: "positive-integer",
    chars: [],
    writer: "other-form",
    condition:
      "a cell's colspan is greater than the columns from its column to the last one, its column being where the search put it (resolve.rs:1409-1412)",
  },
  "table.span-over-cell": {
    context: "positive-integer",
    chars: [],
    writer: "other-form",
    condition:
      "a position a cell's colspan and rowspan cover, other than the cell's own, already holds an entry, of a cell or of a span (resolve.rs:1512-1523)",
  },
  "table.rowspan-rows": {
    context: "positive-integer",
    chars: [],
    writer: "other-form",
    condition:
      "a row span is at most the rows left in the table, from the cell's own row to the last",
  },
  "table.colspan-size": {
    context: "positive-integer",
    chars: [],
    writer: "other-form",
    condition: "a column span is at most 1000",
  },
  "label.literal": {
    context: "label",
    chars: [],
    writer: "other-form",
    condition:
      "the name holds a character other than an ASCII letter, an ASCII digit, _, -, . and :, or starts with a character other than an ASCII letter, an ASCII digit, _ and -",
  },
  "label.empty-name": {
    context: "label",
    chars: [],
    writer: "leave-out",
    condition: "the name is empty",
  },
  "block-comment.delimiters": {
    context: "block-comment",
    chars: ["/*", "*/"],
    writer: "leave-out",
    condition: "anywhere in the comment's text",
  },
  "newline.chars": {
    context: "line-comment",
    chars: ["\n", "\u000b", "\f", "\r", "\u0085", "\u2028", "\u2029"],
    writer: "leave-out",
    condition: "anywhere in the comment's text",
  },
  "markup.backslash": {
    context: "markup-text",
    chars: ["\\"],
    writer: "escape",
    condition: "always (lexer.rs:489)",
  },
  "markup.hash": {
    context: "markup-text",
    chars: ["#"],
    writer: "escape",
    condition:
      "always (lexer.rs:503); at the start of the file, # followed by ! starts a shebang line (101)",
  },
  "markup.file-start": {
    context: "markup-text",
    chars: ["\ufeff"],
    writer: "other-form",
    condition:
      "the first character of a file's text: one leading EF BB BF, the UTF-8 form of U+FEFF, is taken off the file's bytes before the source is made from them (typst-kit files.rs:209-210), on both paths that make a source (213-223), so that it stays in the file and not in the source (150-151)",
  },
  "markup.brackets": {
    context: "markup-text",
    chars: ["[", "]"],
    writer: "escape",
    condition: "always (lexer.rs:504-505)",
  },
  "markup.dollar": {
    context: "markup-text",
    chars: ["$"],
    writer: "escape",
    condition: "always (lexer.rs:508)",
  },
  "markup.backtick": {
    context: "markup-text",
    chars: ["`"],
    writer: "escape",
    condition: "always (lexer.rs:112)",
  },
  "markup.star": {
    context: "markup-text",
    chars: ["*"],
    writer: "escape",
    condition: "always",
  },
  "markup.underscore": {
    context: "markup-text",
    chars: ["_"],
    writer: "escape",
    condition: "always",
  },
  "markup.quotes": {
    context: "markup-text",
    chars: ["'", '"'],
    writer: "escape",
    condition: "always (lexer.rs:506-507)",
  },
  "markup.tilde": {
    context: "markup-text",
    chars: ["~"],
    writer: "escape",
    condition: "always (lexer.rs:509)",
  },
  "markup.less-than": {
    context: "markup-text",
    chars: ["<"],
    writer: "escape",
    condition: "always",
  },
  "markup.at": {
    context: "markup-text",
    chars: ["@"],
    writer: "escape",
    condition: "always",
  },
  "markup.slash": {
    context: "markup-text",
    chars: ["/"],
    writer: "escape",
    condition:
      "the next character is / or *; or at line start, followed by the end of the input, U+0020, U+0009 to U+000D or any character above U+007F, or the start of a comment, // or /*",
  },
  "markup.dash": {
    context: "markup-text",
    chars: ["-"],
    writer: "escape",
    condition:
      "next is - or ?; or next is an ASCII digit or any character above U+007F and the previous output character is not ASCII alphanumeric; or at line start, followed by the end of the input, U+0020, U+0009 to U+000D or any character above U+007F, or the start of a comment, // or /*",
  },
  "markup.dot": {
    context: "markup-text",
    chars: ["."],
    writer: "escape",
    condition:
      "the next two characters are ..; or after ASCII digits at line start whose value an unsigned 64-bit integer holds, followed by the end of the input, U+0020, U+0009 to U+000D or any character above U+007F, or the start of a comment, // or /*",
  },
  "markup.equals": {
    context: "markup-text",
    chars: ["="],
    writer: "escape",
    condition: "at line start",
  },
  "markup.plus": {
    context: "markup-text",
    chars: ["+"],
    writer: "escape",
    condition:
      "at line start, followed by the end of the input, U+0020, U+0009 to U+000D or any character above U+007F, or the start of a comment, // or /*",
  },
  "markup.after-expression": {
    context: "markup-text",
    chars: ["(", "[", ".", ";"],
    writer: "escape",
    condition: "the first character directly after an embedded expression is (, [, . or ;",
  },
  "markup.newline": {
    context: "markup-text",
    chars: ["\n", "\u000b", "\f", "\r", "\u0085", "\u2028", "\u2029"],
    writer: "other-form",
    condition: "anywhere (lexer.rs:1137)",
  },
  "markup.space-run": {
    context: "markup-text",
    chars: [" "],
    writer: "other-form",
    condition: "two or more in a row (lexer.rs:134-148)",
  },
  "markup.tab": {
    context: "markup-text",
    chars: ["\t"],
    writer: "other-form",
    condition: "anywhere (lexer.rs:1137)",
  },
  "markup.edge-space": {
    context: "markup-text",
    chars: [" "],
    writer: "other-form",
    condition:
      "a single space from document text that has, on either side of it, with nothing between but comments, labels, the brackets of inline calls and nodes that write nothing: the start or the end of a paragraph, a heading body, a list item's text, a table cell's content or a footnote's content; a line break; or, when the space comes before it, a footnote call",
  },
  "markup.space-after-space": {
    context: "markup-text",
    chars: [" "],
    writer: "other-form",
    condition:
      "a single space from document text that has on its left, with nothing between but comments, labels, the brackets of inline calls and nodes that write nothing, another single space that was written plain",
  },
  "markup.other": {
    context: "markup-text",
    chars: [":", ">", "h", " "],
    writer: "as-is",
    condition:
      "a : outside a term item, which the writer never opens (parser.rs:126-130, 201-212); a > (lexer.rs:520); an h not followed by ttp:// or ttps:// (490-491), which row markup.slash keeps from forming; a single space not at an edge of row markup.edge-space and not after a space as row markup.space-after-space says; and every other character",
  },
  "markup.list-after-list": {
    context: "markup-text",
    chars: [],
    writer: "other-form",
    condition:
      "since the last item of a list of the same kind in the same container, the serializer has written nothing but white space, comments, labels and the brackets of calls that add only a style: a tracked change's underline or strike around blocks, and the inline calls strong, emph, underline, strike, super, sub, link, text and highlight",
  },
  "markup.list-item-end": {
    context: "markup-text",
    chars: [],
    writer: "other-form",
    condition:
      "when a list in marker form is the first thing written inside a content block's [, a newline is written right after the [, and nested lists are indented two spaces per level from the start of the line",
  },
  "markup.comment-after-list": {
    context: "markup-text",
    chars: [],
    writer: "other-form",
    condition:
      "when a block's text would start with a block comment and the last thing written before it, passing over white space and line comments, is an item of a list in marker form, the writer writes #[] first",
  },
  "markup.list-function-item": {
    context: "markup-text",
    chars: [],
    writer: "other-form",
    condition:
      "an item that has a child list is written as [, the item's text, a newline, the child list in marker form with its first marker at column 0, then ]; levels below the child keep two spaces per level from the start of the line",
  },
  "heading.marker": {
    context: "heading-marker",
    chars: ["="],
    writer: "as-is",
    condition:
      "the heading's depth is from 1 to 6; a larger depth is written in function form (row heading.function-form)",
  },
  "heading.function-form": {
    context: "heading-marker",
    chars: [],
    writer: "as-is",
    condition:
      "a heading written in function form: depth is the field the = run sets (heading.rs:98-106); level is another field (78-96)",
  },
  "heading.body-label": {
    context: "heading-marker",
    chars: [],
    writer: "other-form",
    condition:
      "a label directly in the heading's own markup, which stops at a label (parser.rs:175); a label inside a content block within the heading, as in a footnote's brackets, is in the block's own markup, which stops only at ] and the end (778-786), so it does not end the heading",
  },
  "identifier.alignment": {
    context: "identifier",
    chars: ["left", "right", "center", "start", "end"],
    writer: "as-is",
    condition:
      "in code, a word is lexed as an identifier and read as a variable (lexer.rs:941-953); none of these five is a keyword (1086-1111); each is a global name that prelude binds to one of the five horizontal alignments (lib.rs:357-358, 387-391; align.rs:176-182, 295-304)",
  },
  "identifier.other": {
    context: "identifier",
    chars: [],
    writer: "leave-out",
    condition: "a word not among those of row identifier.alignment",
  },
} as const satisfies Record<string, EngineRule>;

/** The id of a row the engine applies; a loss names one (DS2-R18 (3)). */
export type RuleId = keyof typeof ENGINE_RULES;

// ─── The sets the writers read ─────────────────────────────────────────

/** Markup characters escaped wherever they stand (their rows' condition is "always"; DS2-R1 for * _ < @). */
export const ALWAYS_ESCAPED: ReadonlySet<string> = new Set([
  ...ENGINE_RULES["markup.backslash"].chars,
  ...ENGINE_RULES["markup.hash"].chars,
  ...ENGINE_RULES["markup.brackets"].chars,
  ...ENGINE_RULES["markup.dollar"].chars,
  ...ENGINE_RULES["markup.backtick"].chars,
  ...ENGINE_RULES["markup.star"].chars,
  ...ENGINE_RULES["markup.underscore"].chars,
  ...ENGINE_RULES["markup.quotes"].chars,
  ...ENGINE_RULES["markup.tilde"].chars,
  ...ENGINE_RULES["markup.less-than"].chars,
  ...ENGINE_RULES["markup.at"].chars,
]);

/** Written as the escape \u{…} when it is the output's first character (row markup.file-start; DS2-71). */
export const FILE_START: ReadonlySet<string> = new Set(ENGINE_RULES["markup.file-start"].chars);

/** Escaped when first after an embedded expression (row markup.after-expression; DS2-20). */
export const AFTER_EXPRESSION: ReadonlySet<string> = new Set(
  ENGINE_RULES["markup.after-expression"].chars,
);

/** Typst's seven newline characters (rows newline.chars, markup.newline; DS2-8, DS2-16). */
export const NEWLINE_CHARS: ReadonlySet<string> = new Set(ENGINE_RULES["newline.chars"].chars);

/** The tab, written as a space and recorded (row markup.tab; DS2-17). */
export const TAB = ENGINE_RULES["markup.tab"].chars[0];

/** The five alignment words (row identifier.alignment). */
export const ALIGNMENT_WORDS: ReadonlySet<string> = new Set(
  ENGINE_RULES["identifier.alignment"].chars,
);

/** The two comment delimiters a block comment cannot carry (row block-comment.delimiters; DS2-8). */
export const COMMENT_DELIMITERS = ENGINE_RULES["block-comment.delimiters"].chars;

/** The sign the length and font-size writers take (rows length.sign, font-size.sign: a leading -). */
export const SIGN = ENGINE_RULES["length.sign"].chars[0];

/** Typst's nine unit suffixes (row length.unit-suffix, parsed from lexer.rs:1017). */
export const TYPST_UNITS: ReadonlySet<string> = new Set(ENGINE_RULES["length.unit-suffix"].chars);

/** The units the length writer writes as handed (row length.unit-suffix's writerWhen; DS2-11). */
export const WRITTEN_UNITS: ReadonlySet<string> = new Set(["pt", "mm", "cm", "in"]);

/** The ODF units Typst lacks, written in core's canonical form (row length.other-suffix's writerWhen; DS2-44). */
export const OTHER_FORM_UNITS: ReadonlySet<string> = new Set(["pc", "px"]);

/** The most digits before the decimal point a length is written with (row length.number's writerWhen; DS2-60). */
export const MAX_LENGTH_INTEGER_DIGITS = 30;

/** A font size is written only below 10 to this power, without its sign (row font-size.number's writerWhen; DS2-60). */
export const FONT_SIZE_LIMIT_EXPONENT = 30n;

/** The highest integer the positive-integer writer writes, 2^32 − 1 (row integer.decimal's writerWhen; DS2-40). */
export const MAX_POSITIVE_INTEGER = 2n ** 32n - 1n;

/** The widest column span written; a larger integer is written as this (row table.colspan-size's writerWhen; DS2-61). */
export const MAX_COLUMN_SPAN = 1000n;

/** The highest a 64-bit signed integer holds (row integer.overflow's when). */
export const MAX_I64 = 2n ** 63n - 1n;

/** The highest an unsigned 64-bit integer holds (row markup.dot's when, an enum marker's number). */
export const MAX_U64 = 2n ** 64n - 1n;

/** The longest link target link takes, in UTF-8 bytes (row string.link-target). */
export const MAX_LINK_TARGET_BYTES = 8000;

/** The deepest heading the marker form is written for (row heading.marker's writerWhen; DS2-41). */
export const MAX_MARKER_DEPTH = 6n;
