/**
 * extract-typst-syntax.mjs
 *
 * Writes the table of what is significant in each Typst context the Typst
 * emitter writes into: one row per character, sequence or value condition,
 * each tied to the lines of Typst's own source that make it significant.
 *
 * T3: Typst has no specification. Its authority is the compiler's behaviour at
 * a pinned version (canon FA-1, the Typst row of format_authorities: v0.15.1,
 * commit 9dfd3a08500b7896045f907433cf7b4b02434fad). Every row records Typst's
 * implementation at that version, and the generated header says so. Where
 * Typst's source calls into Rust's standard library, the row also cites that
 * library's source at tag 1.95.0, the toolchain Typst's release workflow
 * installs (the Typst row's second source, T4: DS2-P9).
 *
 * Usage:
 *   node tools/extract-typst-syntax.mjs           write both files
 *   node tools/extract-typst-syntax.mjs --check   regenerate in memory; fail if
 *                                                 either file on disk differs
 *
 * Reads (T4: DS2-28 — the texts stay in the internal repo, as the ODF schemas
 * do for tools/extract-odf-grammar.mjs; the run HARD-STOPS if any file's sha256
 * differs from the value its root's PROVENANCE.md records for it):
 *   ../odf-kit-internal/spec/typst/PROVENANCE.md
 *   ../odf-kit-internal/spec/typst/v0.15.1/<each Typst file a row cites>
 *   ../odf-kit-internal/spec/rust/PROVENANCE.md
 *   ../odf-kit-internal/spec/rust/1.95.0/<each Rust file a row cites>
 *
 * Writes (T4: DS2-28):
 *   spec/typst-syntax.json   the rows
 *   spec/typst-syntax.md     the same rows as a table
 *
 * The rows are authored below as data, each with its citation. Rows quote no
 * Typst code (DS2-28): a source is a file, a line range and the sha256 of
 * exactly those lines, so a change to the cited lines changes the row's hash.
 * Where the source writes a set as a literal list, the tool parses the set out
 * of the cited lines and stops if it differs from the row.
 *
 * The output holds no date, so `--check` compares bytes across days.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// T4: bump on any change that alters the generated output.
const EXTRACTOR_VERSION = "1.13.0";
const EXTRACTOR_NAME = "tools/extract-typst-syntax.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO = join(__dirname, "..");
const INTERNAL = join(REPO, "..", "odf-kit-internal");

// T4: canon's Typst row (format_authorities), pin ruled 2026-11-16; DS2-2.
const PIN = {
  version: "v0.15.1",
  commit: "9dfd3a08500b7896045f907433cf7b4b02434fad",
  texts: "odf-kit-internal/spec/typst/v0.15.1/",
  provenance: "odf-kit-internal/spec/typst/PROVENANCE.md",
};

// The two sets of texts a source can be under, each named by its path under
// odf-kit-internal (a source's `root`). `pinned` is the line its
// PROVENANCE.md must hold, so a re-pin of either stops the run.
// T4: canon's Typst row, its two `sources:` entries; DS2-P8, DS2-P9.
const TYPST_ROOT = "spec/typst/v0.15.1/";
const RUST_ROOT = "spec/rust/1.95.0/";
const ROOTS = {
  [TYPST_ROOT]: {
    name: "Typst",
    tag: PIN.version,
    provenance: "spec/typst/PROVENANCE.md",
    pinned: `- tag: \`${PIN.version}\`, commit \`${PIN.commit}\``,
  },
  [RUST_ROOT]: {
    name: "Rust's standard library",
    tag: "1.95.0",
    provenance: "spec/rust/PROVENANCE.md",
    pinned: "- tag: `1.95.0`",
  },
};

const CHECK = process.argv.includes("--check");

function fail(msg) {
  console.error(`extract-typst-syntax: HARD STOP — ${msg}`);
  process.exit(1);
}

// ---------------------------------------------------------------------------
// The contexts (T4: DS2-1 — one writer per context, ten in all)
// ---------------------------------------------------------------------------

const CONTEXTS = [
  { id: "string", name: "String literal in code" },
  { id: "bare-length", name: "Bare length in code" },
  { id: "font-size", name: "Font size" },
  { id: "positive-integer", name: "Positive integer" },
  { id: "label", name: "Label" },
  { id: "block-comment", name: "Block comment" },
  { id: "line-comment", name: "Line comment" },
  { id: "markup-text", name: "Markup text" },
  { id: "heading-marker", name: "Heading marker" },
  { id: "identifier", name: "Identifier from a closed list" },
];

// T4: DS2-28 — what the writer does with what the row names.
const WRITERS = ["as-is", "escape", "other-form", "leave-out"];

// ---------------------------------------------------------------------------
// Source files
// ---------------------------------------------------------------------------

// Under spec/typst/v0.15.1/.
const LEXER = "crates/typst-syntax/src/lexer.rs";
const PARSER = "crates/typst-syntax/src/parser.rs";
const AST = "crates/typst-syntax/src/ast.rs";
const KIND = "crates/typst-syntax/src/kind.rs";
const LABEL = "crates/typst-library/src/foundations/label.rs";
const LINK = "crates/typst-library/src/model/link.rs";
const COLOR = "crates/typst-library/src/visualize/color.rs";
const SYNTAX_DOC = "docs/content/reference/language/syntax.typ";
const SCRIPTING_DOC = "docs/content/reference/language/scripting.typ";
const AUTO = "crates/typst-library/src/foundations/auto.rs";
const CAST = "crates/typst-library/src/foundations/cast.rs";
const INT = "crates/typst-library/src/foundations/int.rs";
const SCOPE = "crates/typst-library/src/foundations/scope.rs";
const VALUE = "crates/typst-library/src/foundations/value.rs";
const ABS = "crates/typst-library/src/layout/abs.rs";
const ALIGN = "crates/typst-library/src/layout/align.rs";
const CONTAINER = "crates/typst-library/src/layout/container.rs";
const GRID = "crates/typst-library/src/layout/grid/mod.rs";
const LENGTH = "crates/typst-library/src/layout/length.rs";
const LAYOUT = "crates/typst-library/src/layout/mod.rs";
const PAGE = "crates/typst-library/src/layout/page.rs";
const LIBRARY = "crates/typst-library/src/lib.rs";
const HEADING = "crates/typst-library/src/model/heading.rs";
const TABLE = "crates/typst-library/src/model/table.rs";
const REALIZE = "crates/typst-realize/src/lib.rs";
const SPACES = "crates/typst-realize/src/spaces.rs";
const EVAL_MARKUP = "crates/typst-eval/src/markup.rs";
const EVAL_CODE = "crates/typst-eval/src/code.rs";
const MACRO_ELEM = "crates/typst-macros/src/elem.rs";
const LISTS = "crates/typst-layout/src/lists.rs";
const ARGS = "crates/typst-library/src/foundations/args.rs";
const CONTENT = "crates/typst-library/src/foundations/content/mod.rs";
const LIST = "crates/typst-library/src/model/list.rs";
const ENUM = "crates/typst-library/src/model/enum.rs";
const PAR = "crates/typst-library/src/model/par.rs";
const TAG = "crates/typst-library/src/introspection/tag.rs";
const SPACE_ELEM = "crates/typst-library/src/text/space.rs";
const TEXT_MOD = "crates/typst-library/src/text/mod.rs";
const SPACING = "crates/typst-library/src/layout/spacing.rs";
const RULES = "crates/typst-layout/src/rules.rs";
const LAYOUT_GRID = "crates/typst-layout/src/grid/mod.rs";
const FLOW = "crates/typst-layout/src/flow/mod.rs";
const COMPOSE = "crates/typst-layout/src/flow/compose.rs";
const INLINE = "crates/typst-layout/src/inline/mod.rs";
const RELEASE = ".github/workflows/release.yml";
const SCALAR = "crates/typst-utils/src/scalar.rs";
const FRAME = "crates/typst-library/src/layout/frame.rs";
const SHAPING = "crates/typst-layout/src/inline/shaping.rs";
const LINE = "crates/typst-layout/src/inline/line.rs";
const DISTRIBUTE = "crates/typst-layout/src/flow/distribute.rs";
const LAYOUTER = "crates/typst-layout/src/grid/layouter.rs";
const PDF_CONVERT = "crates/typst-pdf/src/convert.rs";
const PDF_UTIL = "crates/typst-pdf/src/util.rs";
const RESOLVE = "crates/typst-library/src/layout/grid/resolve.rs";
const KIT_FILES = "crates/typst-kit/src/files.rs";

// Under spec/rust/1.95.0/.
const CHAR_METHODS = "library/core/src/char/methods.rs";
const CONVERT = "library/core/src/convert/mod.rs";
const CONVERT_NUM = "library/core/src/convert/num.rs";
const NUM = "library/core/src/num/mod.rs";
const NICHE = "library/core/src/num/niche_types.rs";
const NONZERO = "library/core/src/num/nonzero.rs";
const UINT = "library/core/src/num/uint_macros.rs";

const src = (file, lines) => ({ root: TYPST_ROOT, file, lines });
const rs = (file, lines) => ({ root: RUST_ROOT, file, lines });

// ---------------------------------------------------------------------------
// Literal parsers: each reads a set the source writes as a literal list
// ---------------------------------------------------------------------------

/** A Rust char literal's body (between the quotes) as the character it denotes. */
function rustChar(body) {
  if (body.length === 1) return body;
  const simple = { "\\n": "\n", "\\r": "\r", "\\t": "\t", "\\\\": "\\", "\\'": "'", '\\"': '"', "\\0": "\0" };
  if (body in simple) return simple[body];
  let m = /^\\x([0-9A-Fa-f]{2})$/.exec(body);
  if (m) return String.fromCodePoint(parseInt(m[1], 16));
  m = /^\\u\{([0-9A-Fa-f]{1,6})\}$/.exec(body);
  if (m) return String.fromCodePoint(parseInt(m[1], 16));
  fail(`unrecognised Rust char literal '${body}'`);
}
const CHAR_LITERAL = /'(\\u\{[0-9A-Fa-f]{1,6}\}|\\x[0-9A-Fa-f]{2}|\\[nrt\\'"0]|[^'\\])'/g;

/** Every Rust char literal in the text, in order. */
const charLiterals = (text) => [...text.matchAll(CHAR_LITERAL)].map((m) => rustChar(m[1]));

/** Every Rust string literal in the text, in order (no escapes occur in the cited lines). */
const stringLiterals = (text) => [...text.matchAll(/"([^"\\]*)"/g)].map((m) => m[1]);

/**
 * The arms of a `match s.eat()` over escape letters: `Some('x')` gives x, and
 * `Some('x') if s.eat_if('y')` gives xy.
 */
const escapeArms = (text) =>
  [...text.matchAll(/Some\('((?:[^'\\]|\\.))'\)(?: if s\.eat_if\('((?:[^'\\]|\\.))'\))?/g)].map(
    (m) => rustChar(m[1]) + (m[2] === undefined ? "" : rustChar(m[2])),
  );

/**
 * Every Rust byte-string literal in the text, b"…" with \xHH escapes, decoded
 * as UTF-8: the bytes of files.rs:209 give the one character they encode. The
 * decoder keeps a leading U+FEFF, which is the character read.
 */
const utf8ByteStrings = (text) =>
  [...text.matchAll(/b"((?:\\x[0-9A-Fa-f]{2}|[^"\\])*)"/g)].map((m) => {
    const bytes = [...m[1].matchAll(/\\x([0-9A-Fa-f]{2})|([^\\])/g)].map((b) =>
      b[1] !== undefined ? parseInt(b[1], 16) : b[2].charCodeAt(0),
    );
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(new Uint8Array(bytes));
  });

const PARSERS = { charLiterals, stringLiterals, escapeArms, utf8ByteStrings };

// ---------------------------------------------------------------------------
// The rows
// ---------------------------------------------------------------------------

const DIGITS = [..."0123456789"];
const HEX = [...DIGITS, ..."abcdef", ..."ABCDEF"];
const NEWLINES = ["\n", "\u000B", "\u000C", "\r", "\u0085", "\u2028", "\u2029"];

// DS2-R2: the source's space_or_end (lexer.rs:658-663), in words.
const IS_WHITESPACE = "a character Rust's char::is_whitespace accepts";
const SPACE_OR_END = `the end of the input, ${IS_WHITESPACE}, or the start of a comment, // or /*`;
// T4: DS2-39 — the writer's white space: never narrower than Rust's, whatever
// Unicode version either side has.
const WRITER_SPACE_OR_END = SPACE_OR_END.replace(
  IS_WHITESPACE,
  "U+0020, U+0009 to U+000D or any character above U+007F",
);
// Rust 1.95.0's char::is_whitespace: U+0020 and U+0009 to U+000D, or a
// character above U+007F in its White_Space table.
const IS_WHITESPACE_SOURCE = rs(CHAR_METHODS, "893-898");

// T4: DS2-R26 — what a line start is and what keeps it, for the five rows whose
// condition is "at line start": the parser hands at_start to the first
// expression of the line, and the spaces and comments before that expression
// are trivia, skipped before the next token is taken.
const LINE_START =
  "a line start is where the parser's at_start holds: at the start of the markup and of a content block (parser.rs:40-47, 782), right after a list or enum marker (185, 195), and at a token with a newline among the trivia before it (50-61); markup_exprs hands at_start to the first expression and then sets it again from whether a newline came before the next token (50-61), so it holds until that expression; a space and a comment are trivia (kind.rs:369-378), which the parser skips before it takes the next token (parser.rs:1862-1869), so they do not end a line start; in markup a space is U+0020, a tab or one of the seven newline characters (lexer.rs:1135-1139)";
const LINE_START_SOURCE = [
  src(PARSER, "40-47"),
  src(PARSER, "50-61"),
  src(PARSER, "185"),
  src(PARSER, "195"),
  src(PARSER, "782"),
  src(PARSER, "1862-1869"),
  src(KIND, "369-378"),
  src(LEXER, "1135-1139"),
];

// The arguments the positive-integer writer writes into, each declared
// NonZeroUsize: a table's columns, through TrackSizings' count arm; a table
// cell's colspan and rowspan; a heading's depth. And the one cast they meet.
const NON_ZERO_USIZE_ARGUMENTS = [
  src(TABLE, "137-141"),
  src(GRID, "455-463"),
  src(TABLE, "747-753"),
  src(HEADING, "105-106"),
];
const NON_ZERO_USIZE_CAST = src(INT, "556-567");
// Rust 1.95.0: try_into is the target's TryFrom (convert/mod.rs); i64 to usize
// is bounded below only on a 64-bit target (lower_bounded, applied by rev! at
// convert/num.rs:471), and below and above on a 16- or 32-bit one
// (both_bounded, applied at 424 and 447).
const I64_TO_USIZE = [
  rs(CONVERT, "811-821"),
  rs(CONVERT_NUM, "262-282"),
  rs(CONVERT_NUM, "308-330"),
  rs(CONVERT_NUM, "364-368"),
  rs(CONVERT_NUM, "408-409"),
  rs(CONVERT_NUM, "424"),
  rs(CONVERT_NUM, "430-431"),
  rs(CONVERT_NUM, "447"),
  rs(CONVERT_NUM, "455-456"),
  rs(CONVERT_NUM, "471"),
];

/**
 * Each row (T4: DS2-28): id, context, chars, when, effect, writer, source,
 * literal where the source writes the set as a literal list, and kind "T3".
 * `when` is the source's condition, as the cited lines give it. `writerWhen`
 * and `choice` appear only where the writer's condition differs from `when`
 * (DS2-R12), `choice` naming the ruling that chose it (DS2-R1, DS2-38 and the like).
 * `chars` is empty where the condition is on the whole value, not on a
 * character in it.
 *
 * Tool-only fields, not written out: `basis`, the rulings that shaped the row
 * (its T4 citation); `literal.from`, the index of the source whose lines the
 * set is parsed from, and `literal.parse`, the parser; `keywordsFrom`, the
 * index of the source whose keyword list the row's chars must stay out of.
 */
const ROWS = [
  // ── String literal in code ──────────────────────────────────────────
  {
    id: "string.end-and-escape",
    context: "string",
    chars: ['"', "\\"],
    when: "anywhere in the string's text",
    effect:
      'a " that no \\ escapes ends the string, and nothing else ends it, a newline included; \\ escapes the next character, so \\\\ and \\" read back as \\ and "',
    writer: "escape",
    source: [src(LEXER, "1069-1082"), src(AST, "1436-1479")],
  },
  {
    id: "string.escape-sequences",
    context: "string",
    chars: ["\\\\", '\\"', "\\n", "\\r", "\\t", "\\u{"],
    when: "a \\ in the string's text followed by \\, \", n, r, t, or u and {",
    effect:
      "read as \\, \", a line feed, a carriage return, a tab, or the character whose code point the hex digits before } give; a \\ before any other character is kept as written, and so is a \\u{ whose digits give no character",
    writer: "escape",
    source: [src(AST, "1455-1474")],
    literal: { from: 0, parse: "escapeArms", set: ["\\", '"', "n", "r", "t", "u{"] },
    basis: "DS2-R4",
  },
  {
    id: "string.rgb-hex",
    context: "string",
    chars: ["#", ...HEX],
    when: "the string given to rgb, after one leading # is removed if present, holds a character that is not an ASCII hex digit, or has a length other than 3, 4, 6 or 8",
    effect: "rgb refuses the string with an error",
    writer: "leave-out",
    source: [src(COLOR, "607-608"), src(COLOR, "2078-2107")],
    basis: "DS2-11",
  },
  {
    id: "string.link-target",
    context: "string",
    chars: [],
    when: "the string given to link is empty, or longer than 8000 bytes in UTF-8",
    effect: "link refuses the URL with an error",
    writer: "leave-out",
    source: [src(LINK, "390-400")],
    basis: "DS2-11",
  },

  // ── Bare length in code ─────────────────────────────────────────────
  {
    id: "length.number",
    context: "bare-length",
    chars: [...DIGITS, "."],
    when: "the number of a length: ASCII digits, with a . and more ASCII digits only when the . is not followed by another . or by an identifier start (lexer.rs:976-992), or a . followed by ASCII digits (857, 984-985); an e or E starts an exponent unless the next two characters are em (995-999); the length is stored as its number times a raw scale, 127 for pt, 360 for mm, 3600 for cm and 9144 for in (abs.rs:31-32, 265-273; value.rs:100-106), in a 64-bit float that keeps an infinite value (typst-utils scalar.rs:24-31); a frame whose size is not finite fails an assertion, which ends the process (typst-library frame.rs:38-39, 52-53), and the frames made for a line of text and for a region of the flow take their size from the line and the region (typst-layout inline/line.rs:615-616; flow/distribute.rs:556-559); a region of infinite width that is to expand is the error \"cannot expand into infinite width\" (flow/mod.rs:124-125), and a grid lays its cells out in regions that expand across (grid/layouter.rs:249-250); in PDF export a page's width and height are converted to a 32-bit float (typst-pdf convert.rs:107-116; util.rs:117-121), and what the PDF library does with a value that float does not hold is not among the texts at the pin",
    // T4: DS2-11, DS2-51 — the writer takes ODF's number (ODF 1.4 length,
    // OpenDocument-v1.4-schema.rng:6951-6955), which has no exponent. DS2-60 —
    // at most 30 digits before the point, from the lowest limit found in Typst,
    // PDF export's, with room for more than four million columns.
    writerWhen:
      "ODF's number: ASCII digits with an optional . and ASCII digits after it, which may be none, or a . and ASCII digits; no exponent; at most 30 digits before the decimal point, leading zeros among them, in the number as written, which for pc and px is core's form",
    choice: "DS2-11; DS2-51; DS2-60",
    effect: "one number token; Typst reads the number before the unit into a 64-bit float (ast.rs:1379-1404)",
    writer: "as-is",
    source: [
      src(LEXER, "857"),
      src(LEXER, "963-1013"),
      src(AST, "1379-1404"),
      // T4: DS2-60 — what a length that is too large does.
      src(ABS, "31-32"),
      src(ABS, "265-273"),
      src(VALUE, "100-106"),
      src(SCALAR, "24-31"),
      src(FRAME, "38-39"),
      src(FRAME, "52-53"),
      src(LINE, "615-616"),
      src(DISTRIBUTE, "556-559"),
      src(FLOW, "124-125"),
      src(LAYOUTER, "249-250"),
      src(PDF_CONVERT, "107-116"),
      src(PDF_UTIL, "117-121"),
    ],
    basis: "DS2-36; DS2-12; DS2-11; DS2-51; DS2-60",
  },
  {
    id: "length.trailing-dot",
    context: "bare-length",
    chars: ["."],
    when: "a . directly after the digits and directly before the unit's letters, as in 21.cm: the . is followed by an identifier start, so it is not read as a decimal point (lexer.rs:986-992)",
    effect: "the number ends before the .; the . and the letters after it are read as a field access on the number (parser.rs:634-645)",
    writer: "other-form",
    source: [src(LEXER, "986-992"), src(PARSER, "634-645")],
    basis: "DS2-15",
  },
  {
    id: "length.unit-suffix",
    context: "bare-length",
    chars: ["pt", "mm", "cm", "in", "deg", "rad", "em", "fr", "%"],
    when: "directly after the number: the run of ASCII letters, digits and % that follows it (lexer.rs:1003) is one of these",
    // T4: DS2-11, DS2-51 — of Typst's nine, the writer takes the four that are
    // also ODF units; anything after the unit counts against this row.
    writerWhen: "pt, mm, cm or in, with nothing after it",
    choice: "DS2-11; DS2-51",
    effect: "the number's unit (ast.rs:1391-1401)",
    writer: "as-is",
    source: [src(LEXER, "1017"), src(LEXER, "1003"), src(AST, "1391-1401")],
    literal: { from: 0, parse: "stringLiterals", set: ["pt", "mm", "cm", "in", "deg", "rad", "em", "fr", "%"] },
    basis: "DS2-11; DS2-51",
  },
  {
    id: "length.other-suffix",
    context: "bare-length",
    chars: [],
    when: "directly after the number, a suffix that is not among those of row length.unit-suffix, as pc or px",
    // T4: DS2-11, DS2-44, DS2-47, DS2-51 — only the two ODF units Typst lacks
    // get another form, core's canonical form; any other suffix is left out.
    writerWhen: "pc or px, written in another form; any other suffix is left out",
    choice: "DS2-11; DS2-44; DS2-47; DS2-51",
    effect: "an error: the suffix is not a unit Typst has",
    writer: "other-form",
    source: [src(LEXER, "1003"), src(LEXER, "1015-1019")],
    basis: "DS2-14; DS2-11; DS2-44; DS2-47; DS2-51",
  },
  {
    id: "length.sign",
    context: "bare-length",
    chars: ["-", "\u2212"],
    when: "before the number: a token of its own (lexer.rs:883), read inside an argument list as a unary operator (parser.rs:610-621)",
    // T4: DS2-11, DS2-13, DS2-51 — ODF's length has only an optional leading -.
    writerWhen: "a leading - or no sign; U+2212 is left out",
    choice: "DS2-11; DS2-13; DS2-51",
    effect: "the length negated",
    writer: "as-is",
    source: [src(LEXER, "883"), src(PARSER, "610-621")],
    basis: "DS2-13; DS2-11; DS2-51",
  },
  {
    id: "length.page-size",
    context: "bare-length",
    chars: [],
    when: "the value given to page's width or height, each declared Smart<Length> (page.rs:81-88, 97-103): it takes auto or a length (auto.rs:241-243, 255-262; value.rs:592-595, 622); pt, mm, cm and in make a length (value.rs:100-106; abs.rs:242-245; length.rs:207-210), and a ratio (%, value.rs:111), a relative length or a fraction (fr, value.rs:110) is not one and is refused",
    // T4: DS2-11, DS2-51 — a document value is written only as a length.
    writerWhen: "a length; auto is not written from a document value",
    choice: "DS2-11; DS2-51",
    effect:
      "the page's width or height; anything else is an error that lists what was expected and the type found (cast.rs:309-335; auto.rs:233-235)",
    writer: "as-is",
    source: [
      src(PAGE, "81-88"),
      src(PAGE, "97-103"),
      src(AUTO, "232-243"),
      src(AUTO, "255-262"),
      src(VALUE, "100-113"),
      src(VALUE, "592-595"),
      src(VALUE, "622"),
      src(ABS, "242-245"),
      src(LENGTH, "207-210"),
      src(CAST, "309-335"),
    ],
    basis: "DS2-12; DS2-13; DS2-14; DS2-15; DS2-11; DS2-51",
  },
  {
    id: "length.page-margin",
    context: "bare-length",
    chars: [],
    when: "the value given to page's margin, declared Smart<Margin<Smart<Rel<Length>>>> (page.rs:166-168): auto, or one value for all four sides, or a dictionary whose top, bottom, left and right (and rest, x, y, inside, outside) each take one value (page.rs:667-707); each value is auto or a Rel<Length>, which takes a length, a ratio or a relative length (auto.rs:255-262; value.rs:625-629); the page's docs say the values should be relative lengths or auto (page.rs:151)",
    writerWhen: "the margin is a length; a margin given in % is left out",
    choice: "DS2-18",
    effect: "the page's margin on the sides given",
    writer: "as-is",
    source: [
      src(PAGE, "145-151"),
      src(PAGE, "166-168"),
      src(PAGE, "622-634"),
      src(PAGE, "667-707"),
      src(AUTO, "255-262"),
      src(VALUE, "625-629"),
    ],
    basis: "DS2-12; DS2-13; DS2-14; DS2-15; DS2-18",
  },
  {
    id: "length.table-column",
    context: "bare-length",
    chars: [],
    when: "an item of the array given to table's columns (table.rs:139-141): each is cast to Sizing (grid/mod.rs:462), which takes auto, a Rel<Length> or an Fr (container.rs:468-479, 511-521), so auto, a length, a ratio, a relative length (value.rs:625-629) or a fraction (value.rs:630; auto.rs:48-49); the grid's docs list the same three kinds of track size (grid/mod.rs:39-58)",
    // T4: DS2-11, DS2-51 — a document value is written only as a length; a
    // fixed 1fr for a column with no width is engine syntax, not a value.
    writerWhen: "a length",
    choice: "DS2-11; DS2-51",
    effect: "the column's width",
    writer: "as-is",
    source: [
      src(TABLE, "139-141"),
      src(GRID, "39-58"),
      src(GRID, "455-463"),
      src(CONTAINER, "468-479"),
      src(CONTAINER, "511-521"),
      src(AUTO, "48-49"),
      src(VALUE, "625-630"),
    ],
    basis: "DS2-12; DS2-13; DS2-14; DS2-15; DS2-11; DS2-51",
  },

  // ── Font size ───────────────────────────────────────────────────────
  {
    id: "font-size.number",
    context: "font-size",
    chars: [...DIGITS, ".", "e", "E", "+", "-"],
    when: "the number of a size: ASCII digits, an optional . with ASCII digits, and an optional exponent, e or E with an optional + or - and ASCII digits; e starts no exponent when the next two characters are em (lexer.rs:976-999); the size is a length in pt, stored as the number times pt's raw scale, 127 (value.rs:100-106; abs.rs:31-32, 265-273); each glyph of a run of text takes the text's size (typst-layout inline/shaping.rs:1098), the run is as wide as the sum of each glyph's advance at its size (468-469), a sum that is not checked (abs.rs:224-226), and the frame made for the run asserts that its size is finite (shaping.rs:332-336; typst-library frame.rs:38-39, 52-53), so a run whose width is not finite ends the process",
    // T4: DS2-60 — a size of 10^30 or more, of either sign, is left out.
    writerWhen: "a number of the form of when, whose value without its sign is below 10^30",
    choice: "DS2-60",
    effect: "one number token, read with the suffix that directly follows it (lexer.rs:1003)",
    writer: "as-is",
    source: [
      src(LEXER, "976-999"),
      src(LEXER, "1003"),
      // T4: DS2-60 — what a size that is too large does.
      src(VALUE, "100-106"),
      src(ABS, "31-32"),
      src(ABS, "265-273"),
      src(SHAPING, "1098"),
      src(SHAPING, "468-469"),
      src(ABS, "224-226"),
      src(SHAPING, "332-336"),
      src(FRAME, "38-39"),
      src(FRAME, "52-53"),
    ],
    basis: "DS2-60",
  },
  {
    id: "font-size.sign",
    context: "font-size",
    chars: ["-", "\u2212"],
    when: "before the number: a token of its own (lexer.rs:883), read inside an argument list as a unary operator (parser.rs:610-621)",
    // T4: DS2-11 (typst-emitter-construction.md 5.3) — the writer writes String(n), whose
    // only sign is a leading -.
    writerWhen: "a leading - or no sign; U+2212 is left out",
    choice: "DS2-11",
    effect: "the size negated",
    writer: "as-is",
    source: [src(LEXER, "883"), src(PARSER, "610-621")],
    basis: "DS2-13; DS2-11",
  },
  {
    id: "font-size.not-a-number",
    context: "font-size",
    chars: [],
    when: "the text of the size is not a number of the form of row font-size.number, as Infinity or NaN",
    effect: "it is not lexed as a number; in code a word is lexed as an identifier (lexer.rs:856, 890, 941-953)",
    writer: "leave-out",
    source: [src(LEXER, "856"), src(LEXER, "890"), src(LEXER, "941-953")],
    basis: "DS2-11; DS2-5",
  },

  // ── Positive integer ────────────────────────────────────────────────
  {
    id: "integer.decimal",
    context: "positive-integer",
    chars: DIGITS,
    when: "ASCII digits with no ., exponent or suffix, whose value a 64-bit signed integer holds (lexer.rs:976, 1005-1013)",
    writerWhen: "from 1 to 2^32 − 1",
    choice: "DS2-40",
    effect: "an integer (lexer.rs:1054-1057)",
    writer: "as-is",
    source: [src(LEXER, "976"), src(LEXER, "1005-1013"), src(LEXER, "1054-1057")],
    basis: "DS2-40",
  },
  {
    id: "integer.overflow",
    context: "positive-integer",
    chars: [],
    when: "ASCII digits with no ., exponent or suffix, whose value is above what a 64-bit signed integer holds",
    writerWhen: "above 2^32 − 1",
    choice: "DS2-40",
    effect: "read as a float, not an integer (lexer.rs:1005-1013, 1056)",
    writer: "leave-out",
    source: [src(LEXER, "1005-1013"), src(LEXER, "1054-1057")],
    basis: "DS2-11; DS2-40",
  },
  {
    id: "integer.not-positive",
    context: "positive-integer",
    chars: [],
    when: "zero or a negative given to one of the four arguments the writer writes an integer into, each declared NonZeroUsize: a table's columns, as a count (table.rs:137-141, through the count arm of TrackSizings, grid/mod.rs:455-463), a table cell's colspan and rowspan (table.rs:747-753), and a heading's depth (heading.rs:105-106)",
    effect:
      "the cast reads the value as a 64-bit signed integer and converts it to usize, then to NonZeroUsize (int.rs:556-567); a negative fails the first conversion on a 16-, 32- or 64-bit target (convert/num.rs:262-282, 308-330) and zero fails the second (convert/num.rs:542-559, 567; num/nonzero.rs:401-404; num/niche_types.rs:129), and for a value <= 0 either failure is the error \"number must be positive\" (int.rs:562-563)",
    writer: "leave-out",
    source: [
      ...NON_ZERO_USIZE_ARGUMENTS,
      NON_ZERO_USIZE_CAST,
      ...I64_TO_USIZE,
      rs(CONVERT_NUM, "542-559"),
      rs(CONVERT_NUM, "567"),
      rs(NONZERO, "396-405"),
      rs(NICHE, "129"),
    ],
    basis: "DS2-11; DS2-P9",
  },
  {
    id: "integer.too-large",
    context: "positive-integer",
    chars: [],
    when: "a positive integer given to one of those four arguments that is above usize::MAX of the target Typst was built for: on a 16- or 32-bit target the conversion from a 64-bit signed integer to usize fails above usize::MAX (convert/num.rs:308-330, applied at 424 and 447; num/mod.rs:1336-1344, 1367-1375; num/uint_macros.rs:51); on a 64-bit target that conversion has no upper test (convert/num.rs:262-282, applied at 471), so the cast refuses no positive integer",
    writerWhen: "above 2^32 − 1",
    choice: "DS2-40",
    effect:
      "on a 16- or 32-bit target, the error \"number too large\" (int.rs:564-565); on a 64-bit target, no error from this cast",
    writer: "leave-out",
    source: [
      ...NON_ZERO_USIZE_ARGUMENTS,
      NON_ZERO_USIZE_CAST,
      ...I64_TO_USIZE,
      rs(NUM, "1336-1344"),
      rs(NUM, "1367-1375"),
      rs(NUM, "1398-1406"),
      rs(UINT, "40"),
      rs(UINT, "51"),
    ],
    basis: "DS2-11; DS2-40; DS2-P9",
  },
  // T4: DS2-56, DS2-57, DS2-61 — how a table places its cells, beside the
  // spans and the column count this context's writer writes.
  {
    id: "table.cell-order",
    context: "positive-integer",
    chars: [],
    when: "cells with no x and no y are placed one at a time into the first free position, searched in row-major order from a counter that starts at 0 and moves past each placed cell (resolve.rs:1059, 2185-2198, 2207-2215); a position a placed cell covers, among them those a row span from above covers, holds an entry and is skipped (1512-1532, 2314-2373), and the search never looks at the cell's colspan; the index becomes the column and the row by the column count (1409-1410); positions left over, up to whole rows, are filled with empty cells (1467-1491, 1666-1700)",
    writerWhen:
      "every row is written full: after a row's own cells, one empty cell for each of its columns that no cell of its own and no row span from above covers",
    choice: "DS2-56",
    effect:
      "a row that fills fewer columns than the table has takes cells of the rows after it into its free positions, so every cell after it moves, unless it is the last row; a column span that then stands where it does not fit is an error (rows table.span-past-columns, table.span-over-cell)",
    writer: "other-form",
    source: [
      src(RESOLVE, "1059"),
      src(RESOLVE, "2185-2198"),
      src(RESOLVE, "2207-2215"),
      src(RESOLVE, "1512-1532"),
      src(RESOLVE, "2314-2373"),
      src(RESOLVE, "1409-1410"),
      src(RESOLVE, "1467-1491"),
      src(RESOLVE, "1666-1700"),
    ],
    basis: "DS2-56",
  },
  {
    id: "table.span-past-columns",
    context: "positive-integer",
    chars: [],
    when: "a cell's colspan is greater than the columns from its column to the last one, its column being where the search put it (resolve.rs:1409-1412)",
    effect:
      "the error \"cell's colspan would cause it to exceed the available column(s)\", and the cell is not moved (1412-1418)",
    writer: "other-form",
    source: [src(RESOLVE, "1409-1418")],
    basis: "DS2-57",
  },
  {
    id: "table.span-over-cell",
    context: "positive-integer",
    chars: [],
    when: "a position a cell's colspan and rowspan cover, other than the cell's own, already holds an entry, of a cell or of a span (resolve.rs:1512-1523)",
    effect:
      "the error \"cell would span a previously placed cell\", naming the column and the row, and the cell is not moved (1523-1530)",
    writer: "other-form",
    source: [src(RESOLVE, "1512-1530")],
    basis: "DS2-57",
  },
  {
    id: "table.rowspan-rows",
    context: "positive-integer",
    chars: [],
    when: "a cell's rowspan reaches past the last row given: the positions are grown to hold the last one the cell covers, columns times (rowspan - 1) and colspan - 1 past its own (resolve.rs:1421-1426, 1467-1491), and the table has the larger of the rows given and the rows needed (710-714)",
    writerWhen: "a row span is at most the rows left in the table, from the cell's own row to the last",
    choice: "DS2-57",
    effect:
      "rows are added to the table, each of a size taken from the rows given or auto (720-722, 733-734), and their positions the span does not cover become empty cells (1666-1700)",
    writer: "other-form",
    source: [
      src(RESOLVE, "1421-1426"),
      src(RESOLVE, "1467-1491"),
      src(RESOLVE, "710-714"),
      src(RESOLVE, "720-722"),
      src(RESOLVE, "733-734"),
      src(RESOLVE, "1666-1700"),
    ],
    basis: "DS2-57",
  },
  {
    id: "table.colspan-size",
    context: "positive-integer",
    chars: [],
    when: "the grid keeps one track for each column (grid/mod.rs:455-463; resolve.rs:724-730) and one entry for each position, columns times rows: the positions are allocated in whole rows (1068-1084) and grown to hold the last position each cell covers (1421-1426, 1467-1491); layout keeps a width for each column and visits every position (typst-layout grid/layouter.rs:255-260, 269)",
    writerWhen: "a column span is at most 1000",
    choice: "DS2-61",
    effect:
      "memory and time in proportion to the columns times the rows, so one cell's colspan, which sets the columns of every row, can ask for more memory than there is",
    writer: "other-form",
    source: [
      src(GRID, "455-463"),
      src(RESOLVE, "724-730"),
      src(RESOLVE, "1068-1084"),
      src(RESOLVE, "1421-1426"),
      src(RESOLVE, "1467-1491"),
      src(LAYOUTER, "255-260"),
      src(LAYOUTER, "269"),
    ],
    basis: "DS2-61",
  },

  // ── Label ───────────────────────────────────────────────────────────
  {
    id: "label.literal",
    context: "label",
    chars: [],
    when: "the name holds a character that is not an identifier character, :, or . (an identifier character is one the unicode_ident crate's is_xid_continue accepts, _ or -), or starts with a character that is not an identifier character",
    writerWhen:
      "the name holds a character other than an ASCII letter, an ASCII digit, _, -, . and :, or starts with a character other than an ASCII letter, an ASCII digit, _ and -",
    choice: "DS2-21",
    effect: "the name is not one label literal: < before a character that is not an identifier character is text, and the literal stops at the first character it cannot hold and then needs > (lexer.rs:492, 586-597)",
    writer: "other-form",
    source: [src(LEXER, "5"), src(LEXER, "492"), src(LEXER, "586-597"), src(LEXER, "1252-1254"), src(LEXER, "1270-1272")],
    basis: "DS2-21",
  },
  {
    id: "label.empty-name",
    context: "label",
    chars: [],
    when: "the name is empty",
    effect: "the label function refuses it with an error (label.rs:84-85), and < followed by > is no label literal (lexer.rs:492)",
    writer: "leave-out",
    source: [src(LABEL, "77-89"), src(LEXER, "492")],
    basis: "DS2-11",
  },

  // ── Block comment ───────────────────────────────────────────────────
  {
    id: "block-comment.delimiters",
    context: "block-comment",
    chars: ["/*", "*/"],
    when: "anywhere in the comment's text",
    effect: "each /* opens a nested level and each */ closes one, so the comment ends early or, left unclosed, runs to the end of the file with no error (lexer.rs:160-183); the syntax reference names no escape for comments (syntax.typ:367-379)",
    writer: "leave-out",
    source: [src(LEXER, "103"), src(LEXER, "160-183"), src(SYNTAX_DOC, "367-379")],
    basis: "DS2-8",
  },

  // ── Line comment ────────────────────────────────────────────────────
  {
    id: "newline.chars",
    context: "line-comment",
    chars: NEWLINES,
    when: "anywhere in the comment's text",
    effect: "ends the line comment",
    writer: "leave-out",
    source: [src(LEXER, "1143-1152"), src(LEXER, "155-158")],
    literal: { from: 0, parse: "charLiterals", set: NEWLINES },
    basis: "DS2-8",
  },

  // ── Markup text ─────────────────────────────────────────────────────
  {
    id: "markup.backslash",
    context: "markup-text",
    chars: ["\\"],
    when: "always (lexer.rs:489)",
    effect: "starts an escape: the next character, or \\u{ with hex digits and } a code point; before white space or the end, a line break (lexer.rs:524-548)",
    writer: "escape",
    source: [src(LEXER, "489"), src(LEXER, "524-548")],
  },
  {
    id: "markup.hash",
    context: "markup-text",
    chars: ["#"],
    when: "always (lexer.rs:503); at the start of the file, # followed by ! starts a shebang line (101)",
    effect: "starts an embedded code expression (parser.rs:116)",
    writer: "escape",
    source: [src(LEXER, "101"), src(LEXER, "503"), src(PARSER, "116")],
  },
  {
    id: "markup.file-start",
    context: "markup-text",
    chars: ["\ufeff"],
    when: "the first character of a file's text: one leading EF BB BF, the UTF-8 form of U+FEFF, is taken off the file's bytes before the source is made from them (typst-kit files.rs:209-210), on both paths that make a source (213-223), so that it stays in the file and not in the source (150-151)",
    effect: "not in the source, so not in the document; the escape \\u{feff} is an escape sequence (lexer.rs:524-540) whose character is the code point its hex digits give (ast.rs:614-629), and it evaluates to that character (typst-eval markup.rs:121-126)",
    writer: "other-form",
    source: [
      src(KIT_FILES, "209-210"),
      src(KIT_FILES, "213-223"),
      src(KIT_FILES, "150-151"),
      src(LEXER, "524-540"),
      src(AST, "614-629"),
      src(EVAL_MARKUP, "121-126"),
    ],
    literal: { from: 0, parse: "utf8ByteStrings", set: ["\ufeff"] },
    basis: "DS2-71; DS2-19",
  },
  {
    id: "markup.brackets",
    context: "markup-text",
    chars: ["[", "]"],
    when: "always (lexer.rs:504-505)",
    effect: "[ opens a nesting that a matching ] closes, an unmatched ] is an error (parser.rs:91-102), and inside a content block an unmatched ] ends the block (parser.rs:782)",
    writer: "escape",
    source: [src(LEXER, "504-505"), src(PARSER, "91-102"), src(PARSER, "782")],
  },
  {
    id: "markup.dollar",
    context: "markup-text",
    chars: ["$"],
    when: "always (lexer.rs:508)",
    effect: "starts an equation (parser.rs:124)",
    writer: "escape",
    source: [src(LEXER, "508"), src(PARSER, "124")],
  },
  {
    id: "markup.backtick",
    context: "markup-text",
    chars: ["`"],
    when: "always (lexer.rs:112)",
    effect: "starts raw text",
    writer: "escape",
    source: [src(LEXER, "112")],
  },
  {
    id: "markup.star",
    context: "markup-text",
    chars: ["*"],
    when: "not in a word: the character before it or the one after it is absent, not alphanumeric, or of the Han, Hiragana, Katakana or Hangul script (lexer.rs:500, 640-656); and, anywhere, followed by / (104-111)",
    writerWhen: "always",
    choice: "DS2-R1",
    effect: "strong emphasis (parser.rs:117); followed by /, an error",
    writer: "escape",
    source: [src(LEXER, "104-111"), src(LEXER, "500"), src(LEXER, "640-656"), src(PARSER, "117")],
    basis: "DS2-R1",
  },
  {
    id: "markup.underscore",
    context: "markup-text",
    chars: ["_"],
    when: "not in a word: the character before it or the one after it is absent, not alphanumeric, or of the Han, Hiragana, Katakana or Hangul script (lexer.rs:501, 640-656)",
    writerWhen: "always",
    choice: "DS2-R1",
    effect: "emphasis (parser.rs:118)",
    writer: "escape",
    source: [src(LEXER, "501"), src(LEXER, "640-656"), src(PARSER, "118")],
    basis: "DS2-R1",
  },
  {
    id: "markup.quotes",
    context: "markup-text",
    chars: ["'", '"'],
    when: "always (lexer.rs:506-507)",
    effect: "a smart quote",
    writer: "escape",
    source: [src(LEXER, "506-507"), src(PARSER, "110")],
  },
  {
    id: "markup.tilde",
    context: "markup-text",
    chars: ["~"],
    when: "always (lexer.rs:509)",
    effect: "a shorthand for a no-break space (ast.rs:639-646)",
    writer: "escape",
    source: [src(LEXER, "509"), src(AST, "639-646")],
  },
  {
    id: "markup.less-than",
    context: "markup-text",
    chars: ["<"],
    when: "the next character is an identifier character: one the unicode_ident crate's is_xid_continue accepts, _ or - (lexer.rs:492, 1252-1254)",
    writerWhen: "always",
    choice: "DS2-R1",
    effect: "starts a label (lexer.rs:586-597)",
    writer: "escape",
    source: [src(LEXER, "492"), src(LEXER, "586-597"), src(LEXER, "1252-1254")],
    basis: "DS2-R1",
  },
  {
    id: "markup.at",
    context: "markup-text",
    chars: ["@"],
    when: "the next character is an identifier character: one the unicode_ident crate's is_xid_continue accepts, _ or - (lexer.rs:493, 1252-1254)",
    writerWhen: "always",
    choice: "DS2-R1",
    effect: "starts a reference (lexer.rs:575-584)",
    writer: "escape",
    source: [src(LEXER, "493"), src(LEXER, "575-584"), src(LEXER, "1252-1254")],
    basis: "DS2-R1",
  },
  {
    id: "markup.slash",
    context: "markup-text",
    chars: ["/"],
    when: `the next character is / or * (lexer.rs:102-103; inside a run of text, 626), which also keeps http:// and https:// from starting a link (490-491); or at line start, followed by ${SPACE_OR_END} (517, 658-663; parser.rs:122); ${LINE_START}`,
    writerWhen: `the next character is / or *; or at line start, followed by ${WRITER_SPACE_OR_END}`,
    choice: "DS2-39",
    effect: "a line or block comment, a link, or a term-list marker",
    writer: "escape",
    source: [
      src(LEXER, "102-103"),
      src(LEXER, "490-491"),
      src(LEXER, "517"),
      src(LEXER, "626"),
      src(LEXER, "658-663"),
      src(PARSER, "119-130"),
      IS_WHITESPACE_SOURCE,
      ...LINE_START_SOURCE,
    ],
    basis: "DS2-R2; DS2-39; DS2-R26",
  },
  {
    id: "markup.dash",
    context: "markup-text",
    chars: ["-"],
    when: `next is - or ? (lexer.rs:496-498); or next is a character Rust's char::is_numeric accepts and the previous output character is not ASCII alphanumeric (499, 621-632; ast.rs:639-646); or at line start, followed by ${SPACE_OR_END} (515, 658-663; parser.rs:120); ${LINE_START}`,
    writerWhen: `next is - or ?; or next is an ASCII digit or any character above U+007F and the previous output character is not ASCII alphanumeric; or at line start, followed by ${WRITER_SPACE_OR_END}`,
    choice: "DS2-38; DS2-39",
    effect: "a shorthand (-- an en dash, --- an em dash, -? a soft hyphen, - before a digit U+2212) or a list marker",
    writer: "escape",
    source: [
      src(LEXER, "495-499"),
      src(LEXER, "515"),
      src(LEXER, "621-632"),
      src(LEXER, "658-663"),
      src(AST, "639-646"),
      src(PARSER, "119-130"),
      // Rust 1.95.0's char::is_numeric: an ASCII digit, or a character above
      // U+007F in its N table.
      rs(CHAR_METHODS, "1047-1052"),
      IS_WHITESPACE_SOURCE,
      ...LINE_START_SOURCE,
    ],
    basis: "DS2-R2; DS2-38; DS2-39; DS2-R26",
  },
  {
    id: "markup.dot",
    context: "markup-text",
    chars: ["."],
    when: `the next two characters are .. (lexer.rs:495, 628); or after ASCII digits at line start whose value an unsigned 64-bit integer holds, followed by ${SPACE_OR_END} (518, 564-573, 658-663; parser.rs:121); ${LINE_START}`,
    writerWhen: `the next two characters are ..; or after ASCII digits at line start whose value an unsigned 64-bit integer holds, followed by ${WRITER_SPACE_OR_END}`,
    choice: "DS2-39",
    effect: "an ellipsis shorthand (ast.rs:639-646) or an enum marker",
    writer: "escape",
    source: [
      src(LEXER, "495"),
      src(LEXER, "518"),
      src(LEXER, "564-573"),
      src(LEXER, "628"),
      src(LEXER, "658-663"),
      src(AST, "639-646"),
      src(PARSER, "119-130"),
      IS_WHITESPACE_SOURCE,
      ...LINE_START_SOURCE,
    ],
    basis: "DS2-R2; DS2-39; DS2-R26",
  },
  {
    id: "markup.equals",
    context: "markup-text",
    chars: ["="],
    when: `a run of = at line start, followed by ${SPACE_OR_END} (lexer.rs:511-514, 658-663; parser.rs:119); ${LINE_START}`,
    writerWhen: "at line start",
    choice: "DS2-19",
    effect: "a heading marker; otherwise text (lexer.rs:513; parser.rs:126-130)",
    writer: "escape",
    source: [src(LEXER, "511-514"), src(LEXER, "658-663"), src(PARSER, "119-130"), IS_WHITESPACE_SOURCE, ...LINE_START_SOURCE],
    basis: "DS2-R2; DS2-19; DS2-R11; DS2-R26",
  },
  {
    id: "markup.plus",
    context: "markup-text",
    chars: ["+"],
    when: `at line start, followed by ${SPACE_OR_END} (lexer.rs:516, 658-663; parser.rs:121); ${LINE_START}`,
    writerWhen: `at line start, followed by ${WRITER_SPACE_OR_END}`,
    choice: "DS2-39",
    effect: "an enum marker",
    writer: "escape",
    source: [src(LEXER, "516"), src(LEXER, "658-663"), src(PARSER, "119-130"), IS_WHITESPACE_SOURCE, ...LINE_START_SOURCE],
    basis: "DS2-R2; DS2-39; DS2-R26",
  },
  {
    id: "markup.after-expression",
    context: "markup-text",
    chars: ["(", "[", ".", ";"],
    when: "the first character directly after an embedded expression: ( or [, which continue it as a call with arguments (parser.rs:627-631); . followed by an identifier, which continues it as a field access or method call (634-645); or ;, which ends it and is swallowed (591-592)",
    writerWhen: "the first character directly after an embedded expression is (, [, . or ;",
    choice: "DS2-20",
    effect: "arguments, a content-block argument, a field or method, or a swallowed ; (scripting.typ:12)",
    writer: "escape",
    source: [src(PARSER, "591-592"), src(PARSER, "627-645"), src(SCRIPTING_DOC, "12")],
    basis: "DS2-20",
  },
  {
    id: "markup.newline",
    context: "markup-text",
    chars: NEWLINES,
    when: "anywhere (lexer.rs:1137)",
    effect: "white space: one newline is a space and two or more a paragraph break (lexer.rs:134-148); a newline in the heading's own markup ends the heading (parser.rs:172), while inside a content block within the heading it does not, since a content block's markup goes on past a newline (780); and a newline bears on where a list or enum item ends (182, 192)",
    writer: "other-form",
    source: [
      src(LEXER, "1143-1152"),
      src(LEXER, "134-148"),
      src(LEXER, "1135-1140"),
      src(PARSER, "171-178"),
      src(PARSER, "181-197"),
      src(PARSER, "780"),
    ],
    literal: { from: 0, parse: "charLiterals", set: NEWLINES },
    basis: "DS2-16; DS2-R16",
  },
  {
    id: "markup.space-run",
    context: "markup-text",
    chars: [" "],
    when: "two or more in a row (lexer.rs:134-148)",
    effect: "read as one white-space token",
    writer: "other-form",
    source: [src(LEXER, "100"), src(LEXER, "134-148"), src(LEXER, "1135-1140")],
    basis: "DS2-17",
  },
  {
    id: "markup.tab",
    context: "markup-text",
    chars: ["\t"],
    when: "anywhere (lexer.rs:1137)",
    effect: "white space, read as one white-space token with the spaces around it (lexer.rs:134-148)",
    writer: "other-form",
    source: [src(LEXER, "134-148"), src(LEXER, "1135-1140")],
    basis: "DS2-17",
  },
  {
    id: "markup.edge-space",
    context: "markup-text",
    chars: [" "],
    when: "a single markup space at the start or the end of a paragraph, a heading body, a list item's text, a table cell's content or a footnote's content, right before or right after a line break, or right before a footnote call, with nothing between it and that edge, that line break or that call that puts an element other than a tag into the content: a space is a white-space token (lexer.rs:100), and one right before or right after a blank line is inside the paragraph-break token (133-148); at either edge of a heading body or an item body in marker form, spaces and comments are trivia outside the body, which starts at the first token after the marker's trivia and ends before the trivia that precede the next token (parser.rs:40-47, 171-188, 1721-1729, 1785-1790), while in the function form of a heading or an item the body is a content block, which keeps its edge trivia inside its markup (parser.rs:777-785); at the end of an item's text when a child list follows, in marker form the space, the newline and the indent before the child's marker are one white-space token (lexer.rs:133-148), and it is inside the item's body, since a newline ends the body only when the next token's column is at or to the left of the column of the item's marker (parser.rs:181-188, 1573-1591, 1854-1886), and in function form the child's marker follows the newline at a line start (parser.rs:50-61, 119-121); a comment leaves nothing in the content, since it casts to no expression (ast.rs:233-245, 378-383, 456; kind.rs:369-378); a label is not put into the content: it marks the last element before it in the same body that is not a space, a paragraph break or a tag (typst-eval markup.rs:52-72; space.rs:25; par.rs:738; tag.rs:91); the body of strong, emph, link, sub, super, underline, strike and highlight enters the content with only a style added (typst-layout rules.rs:114-122, 220-233, 534-574, 576-589, 606-619, 621-639), text(…)[…] gives its body with styles and no element of its own (typst-library text/mod.rs:923-931), and realization walks a styled element's child, and a show rule's output between its tags, into the same sink (typst-realize lib.rs:266-278, 413-432), so a call's brackets put no element between a space and what lies beyond them; a table cell's content is laid out as a fragment of its own (typst-layout grid/mod.rs:55), and so is a footnote's entry (flow/compose.rs:604-616), which is spacing, the footnote's number, weak spacing and then the footnote's content (rules.rs:392-402), each fragment realized by itself (flow/mod.rs:145-154); the body of align(…)[…] carries an alignment style (rules.rs:671-672), which interrupts the paragraph around it (typst-realize lib.rs:1071), and the body of par(…)[…] is realized as a paragraph of its own (typst-layout inline/mod.rs:99-106); a line break is a \\ followed by white space or by the end of the input (lexer.rs:542-543), which is cast to a line-break expression (ast.rs:390) and evaluates to the line-break element (typst-eval markup.rs:105-111); a footnote call's rule gives zero-width weak spacing and then the number (typst-layout rules.rs:385-390; typst-library spacing.rs:68-73)",
    writerWhen:
      "a single space from document text that has, on either side of it, with nothing between but comments, labels, the brackets of inline calls and nodes that write nothing: the start or the end of a paragraph, a heading body, a list item's text, a table cell's content or a footnote's content; a line break; or, when the space comes before it, a footnote call",
    choice: "DS2-35; DS2-45; DS2-46; DS2-48; DS2-50",
    effect:
      "a markup space becomes a space element and a string a text element (typst-eval markup.rs:73, 89-103; value.rs:199), and a heading's or an item's body is evaluated as markup of its own (markup.rs:210-226); outside a paragraph a space element is dropped (typst-realize lib.rs:764-767); the paragraph grouping takes text, spacing, a line break, a smart quote, an inline element or a box as its trigger and a space inside it, and any other element, a list item among them, interrupts it (1046-1073), and finishing a grouping trims the trailing elements that are not triggers (905-909); space collapsing, run once over a paragraph (1191-1194), over a fragment that holds only inline content (790-799) or at the end of a paragraph's own realization (806-809), drops a space element at the start and at the end of its range and ignores tags, among them those realization puts around a labelled element (spaces.rs:23-75, 78-100; lib.rs:413-432); a line break is destructive there: a space element kept right before it is removed (spaces.rs:44-50, 87-94), and one right after it is not kept (52-58), so it discards a space element right before it and right after it; weak spacing, among it the zero-width spacing before a footnote's number, is destructive by the same lines (81-86), so a space element right before a footnote call is removed, while the number after the call is supportive and keeps a space after it; fractional spacing is destructive by the same lines, and the writer writes none; a text element is supportive and is kept (95-98); so a markup space at such an edge, next to a line break or right before a footnote call is not laid out, and a string holding the space is",
    writer: "other-form",
    source: [
      src(LEXER, "100"),
      src(LEXER, "133-148"),
      src(LEXER, "542-543"),
      src(AST, "390"),
      src(EVAL_MARKUP, "105-111"),
      src(SPACES, "44-50"),
      src(SPACES, "52-58"),
      src(SPACES, "87-94"),
      src(SPACES, "95-98"),
      src(PARSER, "40-47"),
      src(PARSER, "171-188"),
      src(PARSER, "1721-1729"),
      src(PARSER, "1785-1790"),
      src(AST, "233-245"),
      src(AST, "378-383"),
      src(AST, "456"),
      src(KIND, "369-378"),
      src(EVAL_MARKUP, "52-72"),
      src(EVAL_MARKUP, "73"),
      src(EVAL_MARKUP, "89-103"),
      src(EVAL_MARKUP, "210-226"),
      src(VALUE, "199"),
      src(SPACE_ELEM, "25"),
      src(PAR, "738"),
      src(TAG, "91"),
      src(REALIZE, "413-432"),
      src(REALIZE, "764-767"),
      src(REALIZE, "790-799"),
      src(REALIZE, "1191-1194"),
      src(SPACES, "23-75"),
      src(SPACES, "78-100"),
      // T4: DS2-48, DS2-50 — the wider edges, the inline calls and the footnote call.
      src(PARSER, "777-785"),
      src(PARSER, "1573-1591"),
      src(PARSER, "1854-1886"),
      src(PARSER, "50-61"),
      src(PARSER, "119-121"),
      src(RULES, "114-122"),
      src(RULES, "220-233"),
      src(RULES, "534-574"),
      src(RULES, "576-589"),
      src(RULES, "606-619"),
      src(RULES, "621-639"),
      src(TEXT_MOD, "923-931"),
      src(REALIZE, "266-278"),
      src(LAYOUT_GRID, "55"),
      src(COMPOSE, "604-616"),
      src(RULES, "392-402"),
      src(FLOW, "145-154"),
      src(RULES, "671-672"),
      src(REALIZE, "1046-1073"),
      src(INLINE, "99-106"),
      src(REALIZE, "806-809"),
      src(REALIZE, "905-909"),
      src(RULES, "385-390"),
      src(SPACING, "68-73"),
      src(SPACES, "81-86"),
    ],
    basis: "DS2-35; DS2-45; DS2-46; DS2-48; DS2-50",
  },
  {
    // T4: DS2-50 case 4. Not markup.space-run: that row is two or more spaces
    // in a row, one white-space token; this one is two single spaces with only
    // a bracket, a label or a comment between them.
    id: "markup.space-after-space",
    context: "markup-text",
    chars: [" "],
    when: "a single markup space that becomes a space element right after another space element that space collapsing has kept, with nothing between the two but tags, which are invisible there (typst-realize spaces.rs:79-80), or what leaves no element: a style boundary, since realization walks a styled element's child into the same sink with the styles on it (typst-realize lib.rs:275-278), the brackets of a call whose rule gives its body with only a style added (typst-layout rules.rs:114-122, 220-233, 534-574, 576-589, 606-619, 621-639; typst-library text/mod.rs:923-931), whose output is walked into the same sink (typst-realize lib.rs:413-432), a comment, which casts to no expression (ast.rs:456; kind.rs:369-378), and a label, which is not put into the content (typst-eval markup.rs:52-72); two spaces written next to each other with nothing between are one white-space token instead (row markup.space-run)",
    writerWhen:
      "a single space from document text that has on its left, with nothing between but comments, labels, the brackets of inline calls and nodes that write nothing, another single space that was written plain",
    choice: "DS2-50",
    effect:
      "space collapsing keeps a space element only right after a supportive element (spaces.rs:52-58, 95-98), so the second of two space elements with only invisible elements between them is dropped, and the one kept has the styles of the first (19-20, 23-75); a string holding the space is a text element (typst-eval markup.rs:73; value.rs:199), which is supportive, so both spaces stay when either is a string",
    writer: "other-form",
    source: [
      src(SPACES, "19-20"),
      src(SPACES, "23-75"),
      src(SPACES, "52-58"),
      src(SPACES, "79-80"),
      src(SPACES, "95-98"),
      src(REALIZE, "275-278"),
      src(REALIZE, "413-432"),
      src(RULES, "114-122"),
      src(RULES, "220-233"),
      src(RULES, "534-574"),
      src(RULES, "576-589"),
      src(RULES, "606-619"),
      src(RULES, "621-639"),
      src(TEXT_MOD, "923-931"),
      src(AST, "456"),
      src(KIND, "369-378"),
      src(EVAL_MARKUP, "52-72"),
      src(EVAL_MARKUP, "73"),
      src(VALUE, "199"),
    ],
    basis: "DS2-50",
  },
  {
    id: "markup.other",
    context: "markup-text",
    chars: [":", ">", "h", " "],
    when: "a : outside a term item, which the writer never opens (parser.rs:126-130, 201-212); a > (lexer.rs:520); an h not followed by ttp:// or ttps:// (490-491), which row markup.slash keeps from forming; a single space not at an edge of row markup.edge-space and not after a space as row markup.space-after-space says; and every other character",
    effect: "text",
    writer: "as-is",
    source: [src(LEXER, "490-491"), src(LEXER, "510"), src(LEXER, "520"), src(PARSER, "126-130"), src(PARSER, "201-212")],
    basis: "DS2-35; DS2-50",
  },
  {
    id: "markup.list-after-list",
    context: "markup-text",
    chars: [],
    when: "list items of one kind are joined into one list by the grouping rule for lists and enums: an item of the list's kind starts or continues the group, a space or a paragraph break may stand inside it, and any other element ends it; a style for the list's own element or for align also ends it (typst-realize lib.rs:1095-1099, 1104-1121, 130-149); a comment is trivia, not an element (kind.rs:369-378); a label is not an element in the content (typst-eval markup.rs:52-72), and the tags realization puts around a labelled element (lib.rs:413-432) are pushed into the sink before any grouping rule sees them (249-252, 282) and are not members of a list's grouping (117-120, 1108): it takes them out and visits them after the list (956-972, 978-980); the body of underline and strike, which the writer puts around blocks for a tracked change, and of the calls it writes around inline content, strong, emph, sub, super and highlight, enters the content with only a style added, and a link's body with a style and a marker whose own rule gives the body (typst-layout rules.rs:114-122, 220-233, 534-574, 576-589, 606-619, 621-639), text(…)[…] gives its body with styles and no element of its own (typst-library text/mod.rs:923-931), and realization walks a styled element's child into the same sink (typst-realize lib.rs:266-278); a styled element's styles end a grouping only when the rule's interrupt names the element they are for (682-684, 815-833), and the list rule's names only the list's own element and align (1104-1121), so such a call's brackets put no element between two lists",
    writerWhen:
      "since the last item of a list of the same kind in the same container, the serializer has written nothing but white space, comments, labels and the brackets of calls that add only a style: a tracked change's underline or strike around blocks, and the inline calls strong, emph, underline, strike, super, sub, link, text and highlight",
    choice: "DS2-34; DS2-53",
    effect:
      "the second list's items join the first list's, and so do those of a list inside a tracked change's underline or strike next to a list of the same kind: Typst makes one list where the document has two",
    writer: "other-form",
    source: [
      src(REALIZE, "130-149"),
      src(REALIZE, "1095-1099"),
      src(REALIZE, "1104-1121"),
      src(KIND, "369-378"),
      src(EVAL_MARKUP, "52-72"),
      src(REALIZE, "117-120"),
      src(REALIZE, "249-252"),
      src(REALIZE, "282"),
      src(REALIZE, "413-432"),
      src(REALIZE, "956-972"),
      src(REALIZE, "978-980"),
      src(RULES, "114-122"),
      src(RULES, "220-233"),
      src(RULES, "534-574"),
      src(RULES, "576-589"),
      src(RULES, "606-619"),
      src(RULES, "621-639"),
      src(TEXT_MOD, "923-931"),
      src(REALIZE, "266-278"),
      src(REALIZE, "682-684"),
      src(REALIZE, "815-833"),
    ],
    basis: "DS2-23; DS2-34; DS2-53",
  },
  {
    id: "markup.list-item-end",
    context: "markup-text",
    chars: [],
    when: "a list or enum item starts only at a line start (parser.rs:119-121), and the start of a content block (782) and the place right after a marker (185, 195) each count as one; an item's body ends at a newline after which the next token's column is at or to the left of the column of the item's marker (182, 192, 1573-1591, 1854-1886); a column is the number of characters back to the most recent newline character in the raw text (lexer.rs:66-71, 1143-1152), and it is taken only in markup (parser.rs:1871-1874); the token whose column is tested is the first that is not trivia: the parser skips the trivia and takes the column at that token (1862-1878), so a space or a comment at the start of a line never ends an item, and a comment's characters count toward the column of what follows it (lexer.rs:66-71); a blank line does not end an item: it is one paragraph-break token (lexer.rs:142-145), which stops only the mode that stops at a paragraph break, while an item's mode tests the column alone (parser.rs:1584-1591); when a nested item ends, the outer item's mode comes back and the pending token is tested again against the outer marker's column (1831-1846)",
    writerWhen:
      "when a list in marker form is the first thing written inside a content block's [, a newline is written right after the [, and nested lists are indented two spaces per level from the start of the line",
    choice: "DS2-42",
    effect:
      "a child whose marker is not to the right of its parent's marker is a sibling of the parent, not its child: two spaces from the start of the line give a sibling when the parent's marker stands after a [ in mid-line; a newline right after the [ is in the block's markup, since a content block keeps its edge trivia (parser.rs:777-785), a markup space becomes a space element (typst-eval markup.rs:97-103), and outside a paragraph a space element is dropped (typst-realize lib.rs:764-767)",
    writer: "other-form",
    source: [
      src(LEXER, "66-71"),
      src(LEXER, "1143-1152"),
      src(PARSER, "119-121"),
      src(PARSER, "181-198"),
      src(PARSER, "777-786"),
      src(PARSER, "1573-1591"),
      src(PARSER, "1854-1886"),
      src(EVAL_MARKUP, "97-103"),
      src(REALIZE, "764-767"),
      // T4: DS2-58 — what the row left out: the trivia, a blank line, the outer marker.
      src(LEXER, "142-145"),
      src(PARSER, "1831-1846"),
    ],
    basis: "DS2-42; DS2-58",
  },
  {
    // T4: DS2-58 — a block comment first in a block, after a list item in marker form.
    id: "markup.comment-after-list",
    context: "markup-text",
    chars: [],
    when: "a block whose text starts with a block comment, right after an item of a list in marker form with nothing between but white space and line comments: a comment is trivia (kind.rs:369-378), so the token whose column the item's mode tests is the first one after the comment, and the comment's characters count toward its column (parser.rs:1862-1878; lexer.rs:66-71), which is then to the right of the marker's column, so the item does not end (parser.rs:1585-1591); a blank line between does not end it either (lexer.rs:142-145; parser.rs:1584-1591), and when a nested item ends the same token is tested against each outer marker in turn (1831-1846); # is not trivia: it starts an embedded code expression (parser.rs:116, 579-598), and a [ in code starts a content block (713, 778-786), so #[] written at the start of the line is the token tested, at column 0",
    writerWhen:
      "when a block's text would start with a block comment and the last thing written before it, passing over white space and line comments, is an item of a list in marker form, the writer writes #[] first",
    choice: "DS2-58",
    effect:
      "without #[], the block's text goes into the deepest last item of the list; with it, the item and every item it is nested in end, since column 0 is at or to the left of every marker's column, and #[] evaluates to the content of its empty markup (typst-eval code.rs:328-336; markup.rs:86)",
    writer: "other-form",
    source: [
      src(KIND, "369-378"),
      src(PARSER, "1862-1878"),
      src(LEXER, "66-71"),
      src(PARSER, "1573-1591"),
      src(LEXER, "142-145"),
      src(PARSER, "1831-1846"),
      src(PARSER, "116"),
      src(PARSER, "579-598"),
      src(PARSER, "713"),
      src(PARSER, "778-786"),
      src(EVAL_CODE, "328-336"),
      src(EVAL_MARKUP, "86"),
    ],
    basis: "DS2-58",
  },
  {
    id: "markup.list-function-item",
    context: "markup-text",
    chars: [],
    when: "each positional argument of list or enum is cast to an item (list.rs:150-151; enum.rs:216-230; typst-macros elem.rs:208-209, 645-646; args.rs:192-209): content that is itself exactly one item is taken as that item (content/mod.rs:266-273), and any other content becomes a new item's body (list.rs:166-177; enum.rs:245-268); a content block's markup is evaluated to a sequence (typst-eval markup.rs:86; code.rs:328-336), and a sequence of exactly one element is that element itself (content/mod.rs:239-248); the depth of a list inside an item's body is a style set on that body, not a feature of the syntax (typst-layout lists.rs:34, 53, 146)",
    writerWhen:
      "an item that has a child list is written as [, the item's text, a newline, the child list in marker form with its first marker at column 0, then ]; levels below the child keep two spaces per level from the start of the line",
    choice: "DS2-43",
    effect:
      "a list written in marker form inside an item's brackets is in that item, one level down: inside the brackets no parent marker's column is compared (parser.rs:778-786); a bracket that holds only one item is that item, not an item that holds a list",
    writer: "other-form",
    source: [
      src(LIST, "150-151"),
      src(LIST, "166-177"),
      src(ENUM, "216-230"),
      src(ENUM, "245-268"),
      src(MACRO_ELEM, "208-209"),
      src(MACRO_ELEM, "645-646"),
      src(ARGS, "192-209"),
      src(CONTENT, "239-248"),
      src(CONTENT, "266-273"),
      src(EVAL_MARKUP, "86"),
      src(EVAL_CODE, "328-336"),
      src(PARSER, "778-786"),
      src(LISTS, "34"),
      src(LISTS, "53"),
      src(LISTS, "146"),
    ],
    basis: "DS2-43",
  },

  // ── Heading marker ──────────────────────────────────────────────────
  {
    id: "heading.marker",
    context: "heading-marker",
    chars: ["="],
    when: `a run of = at line start, followed by ${SPACE_OR_END} (lexer.rs:511-514, 658-663; parser.rs:119)`,
    writerWhen: "the heading's depth is from 1 to 6; a larger depth is written in function form (row heading.function-form)",
    choice: "DS2-41",
    effect: "a heading marker; the heading's depth is the run's length (ast.rs:803-810)",
    writer: "as-is",
    source: [
      src(LEXER, "511-514"),
      src(LEXER, "658-663"),
      src(PARSER, "119"),
      src(AST, "803-810"),
      IS_WHITESPACE_SOURCE,
    ],
    basis: "DS2-22; DS2-R2; DS2-41",
  },
  {
    id: "heading.function-form",
    context: "heading-marker",
    chars: [],
    when: "a heading written in function form: depth is the field the = run sets (heading.rs:98-106); level is another field (78-96)",
    effect:
      "depth, one by default, is added to offset, zero by default (108-122), to give the level; a level that is set replaces offset + depth wherever the level is resolved (230-235): when it is synthesized (270-271), for the show-set size and spacing (278-289), for the counter step when numbering is on (301-307), and for the outline (333-335); the docs ask a heading made by hand to prefer depth (101-104)",
    writer: "as-is",
    source: [
      src(HEADING, "78-96"),
      src(HEADING, "98-106"),
      src(HEADING, "108-122"),
      src(HEADING, "230-235"),
      src(HEADING, "270-271"),
      src(HEADING, "278-289"),
      src(HEADING, "301-307"),
      src(HEADING, "333-335"),
    ],
    basis: "DS2-22",
  },
  {
    id: "heading.body-label",
    context: "heading-marker",
    chars: [],
    when: "a label directly in the heading's own markup, which stops at a label (parser.rs:175); a label inside a content block within the heading, as in a footnote's brackets, is in the block's own markup, which stops only at ] and the end (778-786), so it does not end the heading",
    effect: "the label ends the heading's body, so what follows it is not in the heading (parser.rs:171-178)",
    writer: "other-form",
    source: [src(PARSER, "171-178"), src(PARSER, "778-786")],
    basis: "DS2-22; DS2-R15",
  },

  // ── Identifier from a closed list ──────────────────────────────────
  {
    id: "identifier.alignment",
    context: "identifier",
    chars: ["left", "right", "center", "start", "end"],
    when: "in code, a word is lexed as an identifier and read as a variable (lexer.rs:941-953); none of these five is a keyword (1086-1111); each is a global name that prelude binds to one of the five horizontal alignments (lib.rs:357-358, 387-391; align.rs:176-182, 295-304)",
    effect:
      "the horizontal alignment of that name, which align takes as its positional argument (align.rs:92-95)",
    writer: "as-is",
    source: [
      src(LEXER, "941-953"),
      src(LEXER, "1086-1111"),
      src(LIBRARY, "357-358"),
      src(LIBRARY, "387-391"),
      src(ALIGN, "92-95"),
      src(ALIGN, "176-182"),
      src(ALIGN, "295-304"),
      src(SCOPE, "46-58"),
    ],
    keywordsFrom: 1,
    basis: "DS2-24",
  },
  {
    id: "identifier.other",
    context: "identifier",
    chars: [],
    when: "a word not among those of row identifier.alignment",
    effect:
      "read as a variable of that name (lexer.rs:941-953): it is looked up in the local scopes, then in the global scope (scope.rs:46-56), and a name found in neither is the error \"unknown variable\" (scope.rs:57, 421-425); the global scope is filled by eight modules' define calls, then math, pdf and html, then prelude (lib.rs:329-354), and prelude binds colours and colour constructors, range, the four directions and eight alignments (lib.rs:357-395); of the eight modules only layout's define is among the texts at the pin (layout/mod.rs:72-103), so they do not settle whether a word outside prelude is bound",
    writer: "leave-out",
    source: [
      src(LEXER, "941-953"),
      src(SCOPE, "46-58"),
      src(SCOPE, "421-425"),
      src(LIBRARY, "329-354"),
      src(LIBRARY, "357-395"),
      src(LAYOUT, "72-103"),
    ],
    basis: "DS2-24",
  },
];

// The text-stop table of the markup lexer: the characters that end a run of
// plain text (lexer.rs:610-614). It has no row of its own; every character in
// it must be among the chars of a markup-text row, so that no character the
// lexer stops on goes without one.
const TEXT_STOP_TABLE = { source: src(LEXER, "610-614"), size: 25 };

// ---------------------------------------------------------------------------
// Load and verify the texts against PROVENANCE.md
// ---------------------------------------------------------------------------

function read(path) {
  try {
    return readFileSync(path);
  } catch {
    fail(`cannot read ${path}`);
  }
}
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

/**
 * A root's PROVENANCE.md record: each top-level `- <path>` entry and the
 * `- sha256:` under it. Stops unless the record holds the root's pin line.
 */
function provenance(root) {
  const { provenance: path, pinned } = ROOTS[root];
  const record = read(join(INTERNAL, path)).toString("utf8");
  if (!record.split("\n").includes(pinned)) fail(`${path} does not hold the line ${pinned}`);
  const shas = new Map();
  let current = null;
  for (const line of record.split("\n")) {
    const entry = /^- ([^\s:]+)$/.exec(line);
    if (entry) current = entry[1];
    const sha = /^ {2}- sha256: ([0-9a-f]{64})$/.exec(line);
    if (sha && current !== null) {
      if (shas.has(current)) fail(`${path} records ${current} twice`);
      shas.set(current, sha[1]);
      current = null;
    }
  }
  return shas;
}

const recorded = Object.fromEntries(Object.keys(ROOTS).map((root) => [root, provenance(root)]));
const texts = new Map(); // root + file -> { sha256, lines: string[] }
function text(root, file) {
  const key = root + file;
  if (texts.has(key)) return texts.get(key);
  if (!(root in ROOTS)) fail(`${file}: unknown root ${root}`);
  const want = recorded[root].get(file);
  if (want === undefined) fail(`${root}${file} has no sha256 in ${ROOTS[root].provenance}`);
  const bytes = read(join(INTERNAL, root, file));
  const got = sha256(bytes);
  if (got !== want) fail(`${root}${file} sha256 ${got} != recorded ${want}`);
  const s = bytes.toString("utf8");
  // T4: a cited line is its bytes up to and including its LF; a CR would make
  // that definition ambiguous, so it stops the run.
  if (s.includes("\r")) fail(`${root}${file} holds a CR byte`);
  if (!s.endsWith("\n")) fail(`${root}${file} does not end with LF`);
  const t = { sha256: got, lines: s.slice(0, -1).split("\n") };
  texts.set(key, t);
  return t;
}

/** The cited lines, each with its LF; stops on a range the file does not hold. */
function cited({ root, file, lines }) {
  const m = /^([1-9][0-9]*)(?:-([1-9][0-9]*))?$/.exec(lines);
  if (!m) fail(`${file}: bad line range "${lines}"`);
  const a = Number(m[1]);
  const b = m[2] === undefined ? a : Number(m[2]);
  const all = text(root, file).lines;
  if (b <= a && m[2] !== undefined) fail(`${file}:${lines} is not an ascending range`);
  if (b > all.length) fail(`${file}:${lines} is outside the file's ${all.length} lines`);
  return all
    .slice(a - 1, b)
    .map((l) => l + "\n")
    .join("");
}

// ---------------------------------------------------------------------------
// Check the rows
// ---------------------------------------------------------------------------

const CONTEXT_IDS = CONTEXTS.map((c) => c.id);
const ids = new Set();
const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);

for (const r of ROWS) {
  if (ids.has(r.id)) fail(`row id ${r.id} twice`);
  ids.add(r.id);
  if (!CONTEXT_IDS.includes(r.context)) fail(`${r.id}: unknown context ${r.context}`);
  if (!WRITERS.includes(r.writer)) fail(`${r.id}: unknown writer ${r.writer}`);
  if (!Array.isArray(r.chars) || r.chars.some((c) => typeof c !== "string" || c === "")) {
    fail(`${r.id}: chars must be non-empty strings`);
  }
  if ((r.writerWhen === undefined) !== (r.choice === undefined)) {
    fail(`${r.id}: writerWhen and choice go together`);
  }
  // T4: a choice names one ruling, or several joined by "; " (markup.dash: DS2-38; DS2-39).
  if (r.choice !== undefined && !r.choice.split("; ").every((c) => /^(DS2-[1-9][0-9]*|DS2-R(1[01]|[1-9]))$/.test(c))) {
    fail(`${r.id}: choice ${r.choice} is not a list of ruling IDs`);
  }
  for (const s of r.source) {
    if (!(s.root in ROOTS)) fail(`${r.id}: ${s.file} has no known root`);
  }
  if (!r.source.length) fail(`${r.id}: no source`);
  for (const s of r.source) cited(s);

  if (r.literal !== undefined) {
    const from = r.source[r.literal.from];
    const parsed = PARSERS[r.literal.parse](cited(from));
    if (!same(parsed, r.literal.set)) {
      fail(
        `${r.id}: ${from.file}:${from.lines} parses as ${JSON.stringify(parsed)}, row says ${JSON.stringify(r.literal.set)}`,
      );
    }
    const asWritten = same(r.chars, r.literal.set);
    const afterBackslash = same(
      r.chars,
      r.literal.set.map((x) => "\\" + x),
    );
    if (!asWritten && !afterBackslash) fail(`${r.id}: chars do not match the literal set`);
  }

  if (r.keywordsFrom !== undefined) {
    const keywords = stringLiterals(cited(r.source[r.keywordsFrom]));
    if (keywords.length === 0) fail(`${r.id}: no keywords parsed`);
    const clash = r.chars.filter((c) => keywords.includes(c));
    if (clash.length) fail(`${r.id}: ${clash} are keywords`);
  }
}
for (const c of CONTEXT_IDS) if (!ROWS.some((r) => r.context === c)) fail(`context ${c} has no row`);

const stopSet = charLiterals(cited(TEXT_STOP_TABLE.source));
if (stopSet.length !== TEXT_STOP_TABLE.size || new Set(stopSet).size !== stopSet.length) {
  fail(`text-stop table parses as ${stopSet.length} characters, expected ${TEXT_STOP_TABLE.size} distinct`);
}
const markupRows = ROWS.filter((r) => r.context === "markup-text");
const coveredBy = {};
for (const ch of stopSet) {
  const holders = markupRows.filter((r) => r.chars.includes(ch)).map((r) => r.id);
  if (!holders.length) fail(`text-stop character ${JSON.stringify(ch)} is in no markup-text row`);
  coveredBy[ch] = holders;
}

// ---------------------------------------------------------------------------
// Build the output
// ---------------------------------------------------------------------------

const withSha = (s) => ({ root: s.root, file: s.file, lines: s.lines, sha256: sha256(cited(s)) });

// Why Rust's texts are at 1.95.0: the toolchain Typst's release workflow
// installs at the pin (release.yml:48-49). T4: DS2-P9.
const TOOLCHAIN = src(RELEASE, "48-49");

const rowsOut = ROWS.map((r) => ({
  id: r.id,
  context: r.context,
  chars: r.chars,
  when: r.when,
  ...(r.writerWhen === undefined ? {} : { writerWhen: r.writerWhen, choice: r.choice }),
  effect: r.effect,
  writer: r.writer,
  source: r.source.map(withSha),
  ...(r.literal === undefined ? {} : { literal: r.literal.set }),
  kind: "T3",
}));

const usedFiles = [
  ...new Map(
    [...ROWS.flatMap((r) => r.source), TEXT_STOP_TABLE.source, TOOLCHAIN].map((s) => [s.root + s.file, s]),
  ).values(),
]
  .map(({ root, file }) => ({ root, file }))
  .sort((x, y) => (x.root + x.file < y.root + y.file ? -1 : x.root + x.file > y.root + y.file ? 1 : 0));

const STATEMENT = `Every row records Typst's implementation at ${PIN.version} (commit ${PIN.commit}), read from its source code and reference documentation at that tag, and, where Typst's source calls into Rust's standard library, from that library's source at tag ${ROOTS[RUST_ROOT].tag}. It is T3 evidence of what that version does, not a specification (canon FA-1).`;

const generated = {
  notice: `GENERATED by ${EXTRACTOR_NAME} — regenerate (node ${EXTRACTOR_NAME}), never edit by hand. Rows quote no Typst or Rust code; see spec/NOTICE.md.`,
  file: "typst-syntax.json",
  extractor: { name: EXTRACTOR_NAME, version: EXTRACTOR_VERSION },
  authority: { format: "Typst", kind: "implementation", tier: "T3", statement: STATEMENT },
  pin: PIN,
  roots: [
    {
      root: TYPST_ROOT,
      texts: `${ROOTS[TYPST_ROOT].name} at tag ${ROOTS[TYPST_ROOT].tag}, commit ${PIN.commit}`,
      provenance: `odf-kit-internal/${ROOTS[TYPST_ROOT].provenance}`,
    },
    {
      root: RUST_ROOT,
      texts: `the parts of ${ROOTS[RUST_ROOT].name} that Typst's source at ${PIN.version} relies on, at tag ${ROOTS[RUST_ROOT].tag}: the toolchain Typst's release workflow installs`,
      provenance: `odf-kit-internal/${ROOTS[RUST_ROOT].provenance}`,
      toolchain: withSha(TOOLCHAIN),
    },
  ],
  sources: usedFiles.map(({ root, file }) => ({ root, file, sha256: text(root, file).sha256 })),
  contexts: CONTEXTS,
  conventions: {
    root: `the texts the file is under, a path under odf-kit-internal: ${TYPST_ROOT} or ${RUST_ROOT}`,
    file: "a path under the source's root",
    lines: "a 1-based, inclusive line range a-b, or one line a",
    sha256: "the sha256 of the UTF-8 bytes of exactly the cited lines, each with its terminating LF",
    chars: "the characters or sequences the row is about; empty where the condition is on the whole value",
    when: "the source's condition, as the cited lines give it",
    writerWhen:
      "present only where the writer's condition differs from `when`; `choice` names the ruling or rulings that chose it, joined by \"; \"",
    writer: "what the writer does: as-is, escape, other-form or leave-out",
    literal:
      "present only where the source writes the set as a literal list: the set as the tool parsed it from the first source's lines",
    kind: "T3 on every row",
  },
  textStopTable: {
    source: withSha(TEXT_STOP_TABLE.source),
    set: stopSet,
    coveredBy,
  },
  counts: {
    rows: rowsOut.length,
    perContext: Object.fromEntries(
      CONTEXT_IDS.map((c) => [c, rowsOut.filter((r) => r.context === c).length]),
    ),
  },
};

const json = JSON.stringify({ _generated: generated, rows: rowsOut }, null, 2) + "\n";

/** A char or sequence for the Markdown table: printable ASCII in code, anything else as code points. */
function show(s) {
  if (/^[\x21-\x7e]+$/.test(s) && !/[|`]/.test(s)) return "`" + s + "`";
  return [...s]
    .map((c) => "U+" + c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0"))
    .join(" ");
}
// A string for a table cell, shown character for character: every ASCII
// punctuation character (T1: GFM 0.29-gfm §2.1, gfm.txt l.506-511: U+0021-002F,
// U+003A-0040, U+005B-0060, U+007B-007E) gets one backslash, which makes it
// read as itself (§6.1, l.7508); a pipe in a cell is escaped so (§4.10,
// l.4575). One pass, so no escape is doubled.
const cell = (s) => s.replace(/[\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e]/g, "\\$&");

/** The fewest trailing path segments that name the file among the files used (lib.rs, mod.rs). */
function shortName(file) {
  const parts = file.split("/");
  for (let k = 1; k < parts.length; k++) {
    const tail = parts.slice(-k).join("/");
    if (usedFiles.filter((u) => u.file === tail || u.file.endsWith("/" + tail)).length === 1) return tail;
  }
  return file;
}

function markdown() {
  const out = [];
  const add = (...lines) => out.push(...lines);
  add("# Typst syntax: what is significant in each context the emitter writes", "");
  add(
    `GENERATED by \`${EXTRACTOR_NAME}\` ${EXTRACTOR_VERSION} — regenerate (\`node ${EXTRACTOR_NAME}\`), never edit by hand. The same rows as \`spec/typst-syntax.json\`.`,
    "",
  );
  add(
    `**Pin:** Typst ${PIN.version}, commit \`${PIN.commit}\`. Texts: \`${PIN.texts}\`, checked against \`${PIN.provenance}\`.`,
    "",
  );
  const rust = generated.roots[1];
  add(
    `**Rust:** ${rust.texts} (\`${rust.toolchain.file}:${rust.toolchain.lines}\` among the Typst texts, \`${rust.toolchain.sha256.slice(0, 12)}\`). Texts: \`odf-kit-internal/${rust.root}\`, checked against \`${rust.provenance}\`. A source under them is marked (Rust).`,
    "",
  );
  add(`**Authority:** ${STATEMENT}`, "");
  add(
    "Rows quote no Typst or Rust code. A source is a file under one of the two roots, a line range, and the sha256 of exactly those lines (each with its LF). `chars` is empty where the condition is on the whole value. Where the writer's condition differs from the source's, the row also gives the writer's condition and the ruling that chose it.",
    "",
  );
  add(`${rowsOut.length} rows in ${CONTEXTS.length} contexts.`);
  for (const c of CONTEXTS) {
    add("", `## ${c.name} (\`${c.id}\`)`, "");
    add("| id | chars | when | writer | sources |", "| --- | --- | --- | --- | --- |");
    for (const r of rowsOut.filter((x) => x.context === c.id)) {
      const chars = r.chars.length ? r.chars.map(show).join(" ") : "(the whole value)";
      let when = cell(r.when);
      if (r.writerWhen !== undefined) {
        when += `<br>**Writer acts when** (${cell(r.choice)}): ${cell(r.writerWhen)}`;
      }
      when += `<br>**Effect:** ${cell(r.effect)}`;
      if (r.literal !== undefined) when += `<br>**Literal set parsed:** ${r.literal.map(show).join(" ")}`;
      const sources = r.source
        .map(
          (s) =>
            `\`${shortName(s.file)}:${s.lines}\` \`${s.sha256.slice(0, 12)}\`${s.root === RUST_ROOT ? " (Rust)" : ""}`,
        )
        .join("<br>");
      add(`| \`${r.id}\` | ${chars} | ${when} | ${cell(r.writer)} | ${sources} |`);
    }
  }
  add("", "## The text-stop table", "");
  add(
    `\`lexer.rs:${TEXT_STOP_TABLE.source.lines}\` (\`${generated.textStopTable.source.sha256.slice(0, 12)}\`) lists ${stopSet.length} characters that end a run of plain text in markup. Each is among the chars of a markup-text row:`,
    "",
  );
  add("| char | rows |", "| --- | --- |");
  for (const ch of stopSet) add(`| ${show(ch)} | ${coveredBy[ch].map((id) => `\`${id}\``).join(", ")} |`);
  add("", "## Source files", "");
  add("| root | file | sha256 |", "| --- | --- | --- |");
  for (const s of generated.sources) add(`| \`${s.root}\` | \`${s.file}\` | \`${s.sha256}\` |`);
  add("");
  return out.join("\n");
}
const md = markdown();

// ---------------------------------------------------------------------------
// Write, or check
// ---------------------------------------------------------------------------

const OUT = {
  json: join(REPO, "spec", "typst-syntax.json"),
  md: join(REPO, "spec", "typst-syntax.md"),
};

function onDisk(path, label) {
  try {
    return readFileSync(path, "utf8");
  } catch {
    console.error(`check: ${label} is missing`);
    return null;
  }
}

if (CHECK) {
  let ok = true;
  const oldJson = onDisk(OUT.json, "spec/typst-syntax.json");
  if (oldJson === null) ok = false;
  else if (oldJson !== json) {
    ok = false;
    console.error("check: spec/typst-syntax.json differs from a fresh run");
    // Name the rows whose cited lines no longer hash as recorded, for re-reading.
    try {
      const old = new Map(JSON.parse(oldJson).rows.map((r) => [r.id, r]));
      for (const r of rowsOut) {
        const before = old.get(r.id);
        if (before === undefined) console.error(`  row ${r.id}: not on disk`);
        else if (!same(before.source, r.source)) {
          console.error(`  row ${r.id}: sources or their sha256 differ; re-read the cited lines`);
        } else if (!same(before, r)) console.error(`  row ${r.id}: differs`);
      }
      for (const id of old.keys()) if (!ids.has(id)) console.error(`  row ${id}: on disk, not in the tool`);
    } catch {
      console.error("  (the file on disk is not valid JSON)");
    }
  }
  const oldMd = onDisk(OUT.md, "spec/typst-syntax.md");
  if (oldMd === null) ok = false;
  else if (oldMd !== md) {
    ok = false;
    console.error("check: spec/typst-syntax.md differs from a fresh run");
  }
  if (!ok) process.exit(1);
  console.log(
    `check: spec/typst-syntax.json and spec/typst-syntax.md match a fresh run (${rowsOut.length} rows)`,
  );
} else {
  writeFileSync(OUT.json, json);
  writeFileSync(OUT.md, md);
  console.log(`wrote spec/typst-syntax.json and spec/typst-syntax.md: ${rowsOut.length} rows`);
  console.log("per context", generated.counts.perContext);
  console.log("source files", usedFiles.length, "text-stop characters", stopSet.length);
}
