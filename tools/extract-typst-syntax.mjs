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
 * implementation at that version, and the generated header says so.
 *
 * Usage:
 *   node tools/extract-typst-syntax.mjs           write both files
 *   node tools/extract-typst-syntax.mjs --check   regenerate in memory; fail if
 *                                                 either file on disk differs
 *
 * Reads (T4: DS2-28 — the texts stay in the internal repo, as the ODF schemas
 * do for tools/extract-odf-grammar.mjs; the run HARD-STOPS if any file's sha256
 * differs from the value spec/typst/PROVENANCE.md records for it):
 *   ../odf-kit-internal/spec/typst/PROVENANCE.md
 *   ../odf-kit-internal/spec/typst/v0.15.1/<each file a row cites>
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
const EXTRACTOR_VERSION = "1.0.0";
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
const TEXT_DIR = join(INTERNAL, "spec", "typst", PIN.version);
const PROVENANCE = join(INTERNAL, "spec", "typst", "PROVENANCE.md");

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
// Source files (paths under spec/typst/v0.15.1/)
// ---------------------------------------------------------------------------

const LEXER = "crates/typst-syntax/src/lexer.rs";
const PARSER = "crates/typst-syntax/src/parser.rs";
const AST = "crates/typst-syntax/src/ast.rs";
const KIND = "crates/typst-syntax/src/kind.rs";
const LABEL = "crates/typst-library/src/foundations/label.rs";
const LINK = "crates/typst-library/src/model/link.rs";
const COLOR = "crates/typst-library/src/visualize/color.rs";
const SYNTAX_DOC = "docs/content/reference/language/syntax.typ";
const SCRIPTING_DOC = "docs/content/reference/language/scripting.typ";

const src = (file, lines) => ({ file, lines });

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

const PARSERS = { charLiterals, stringLiterals, escapeArms };

// ---------------------------------------------------------------------------
// The rows
// ---------------------------------------------------------------------------

const DIGITS = [..."0123456789"];
const HEX = [...DIGITS, ..."abcdef", ..."ABCDEF"];
const NEWLINES = ["\n", "\u000B", "\u000C", "\r", "\u0085", "\u2028", "\u2029"];

// R2: the source's space_or_end (lexer.rs:658-663), in words.
const SPACE_OR_END =
  "the end of the input, a character Rust's char::is_whitespace accepts, or the start of a comment, // or /*";

/**
 * Each row (T4: DS2-28): id, context, chars, when, effect, writer, source,
 * literal where the source writes the set as a literal list, and kind "T3".
 * `when` is the source's condition, as the cited lines give it. `writerWhen`
 * and `choice` appear only where the writer acts on more than that condition,
 * `choice` naming the ruling that chose it (R1, DS2-38 and the like).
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
    basis: "R4",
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
    when: "the number of a length: ASCII digits, with a . and more ASCII digits only when the . is not followed by another . or by an identifier start (lexer.rs:976-992), or a . followed by ASCII digits (857, 984-985); an e or E starts an exponent unless the next two characters are em (995-999)",
    effect: "one number token; Typst reads the number before the unit into a 64-bit float (ast.rs:1379-1404)",
    writer: "as-is",
    source: [src(LEXER, "857"), src(LEXER, "963-1013"), src(AST, "1379-1404")],
    basis: "DS2-36; DS2-12",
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
    effect: "the number's unit (ast.rs:1391-1401)",
    writer: "as-is",
    source: [src(LEXER, "1017"), src(LEXER, "1003"), src(AST, "1391-1401")],
    literal: { from: 0, parse: "stringLiterals", set: ["pt", "mm", "cm", "in", "deg", "rad", "em", "fr", "%"] },
  },
  {
    id: "length.other-suffix",
    context: "bare-length",
    chars: [],
    when: "directly after the number, a suffix that is not among those of row length.unit-suffix, as pc or px",
    effect: "an error: the suffix is not a unit Typst has",
    writer: "other-form",
    source: [src(LEXER, "1003"), src(LEXER, "1015-1019")],
    basis: "DS2-14",
  },
  {
    id: "length.sign",
    context: "bare-length",
    chars: ["-", "\u2212"],
    when: "before the number: a token of its own (lexer.rs:883), read inside an argument list as a unary operator (parser.rs:610-621)",
    effect: "the length negated",
    writer: "as-is",
    source: [src(LEXER, "883"), src(PARSER, "610-621")],
    basis: "DS2-13",
  },

  // ── Font size ───────────────────────────────────────────────────────
  {
    id: "font-size.number",
    context: "font-size",
    chars: [...DIGITS, ".", "e", "E", "+", "-"],
    when: "the number of a size: ASCII digits, an optional . with ASCII digits, and an optional exponent, e or E with an optional + or - and ASCII digits; e starts no exponent when the next two characters are em (lexer.rs:976-999)",
    effect: "one number token, read with the suffix that directly follows it (lexer.rs:1003)",
    writer: "as-is",
    source: [src(LEXER, "976-999"), src(LEXER, "1003")],
  },
  {
    id: "font-size.sign",
    context: "font-size",
    chars: ["-", "\u2212"],
    when: "before the number: a token of its own (lexer.rs:883), read inside an argument list as a unary operator (parser.rs:610-621)",
    effect: "the size negated",
    writer: "as-is",
    source: [src(LEXER, "883"), src(PARSER, "610-621")],
    basis: "DS2-13",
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
    effect: "an integer (lexer.rs:1054-1057)",
    writer: "as-is",
    source: [src(LEXER, "976"), src(LEXER, "1005-1013"), src(LEXER, "1054-1057")],
  },
  {
    id: "integer.overflow",
    context: "positive-integer",
    chars: [],
    when: "ASCII digits with no ., exponent or suffix, whose value is above what a 64-bit signed integer holds",
    effect: "read as a float, not an integer (lexer.rs:1005-1013, 1056)",
    writer: "leave-out",
    source: [src(LEXER, "1005-1013"), src(LEXER, "1054-1057")],
    basis: "DS2-11",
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
    choice: "R1",
    effect: "strong emphasis (parser.rs:117); followed by /, an error",
    writer: "escape",
    source: [src(LEXER, "104-111"), src(LEXER, "500"), src(LEXER, "640-656"), src(PARSER, "117")],
    basis: "R1",
  },
  {
    id: "markup.underscore",
    context: "markup-text",
    chars: ["_"],
    when: "not in a word: the character before it or the one after it is absent, not alphanumeric, or of the Han, Hiragana, Katakana or Hangul script (lexer.rs:501, 640-656)",
    writerWhen: "always",
    choice: "R1",
    effect: "emphasis (parser.rs:118)",
    writer: "escape",
    source: [src(LEXER, "501"), src(LEXER, "640-656"), src(PARSER, "118")],
    basis: "R1",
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
    choice: "R1",
    effect: "starts a label (lexer.rs:586-597)",
    writer: "escape",
    source: [src(LEXER, "492"), src(LEXER, "586-597"), src(LEXER, "1252-1254")],
    basis: "R1",
  },
  {
    id: "markup.at",
    context: "markup-text",
    chars: ["@"],
    when: "the next character is an identifier character: one the unicode_ident crate's is_xid_continue accepts, _ or - (lexer.rs:493, 1252-1254)",
    writerWhen: "always",
    choice: "R1",
    effect: "starts a reference (lexer.rs:575-584)",
    writer: "escape",
    source: [src(LEXER, "493"), src(LEXER, "575-584"), src(LEXER, "1252-1254")],
    basis: "R1",
  },
  {
    id: "markup.slash",
    context: "markup-text",
    chars: ["/"],
    when: `the next character is / or * (lexer.rs:102-103; inside a run of text, 626), which also keeps http:// and https:// from starting a link (490-491); or at line start, followed by ${SPACE_OR_END} (517, 658-663; parser.rs:122)`,
    effect: "a line or block comment, a link, or a term-list marker",
    writer: "escape",
    source: [
      src(LEXER, "102-103"),
      src(LEXER, "490-491"),
      src(LEXER, "517"),
      src(LEXER, "626"),
      src(LEXER, "658-663"),
      src(PARSER, "119-130"),
    ],
    basis: "R2",
  },
  {
    id: "markup.dash",
    context: "markup-text",
    chars: ["-"],
    when: `next is - or ? (lexer.rs:496-498); or next is a character Rust's char::is_numeric accepts and the previous output character is not ASCII alphanumeric (499, 621-632; ast.rs:639-646); or at line start, followed by ${SPACE_OR_END} (515, 658-663; parser.rs:120)`,
    writerWhen: `next is - or ?; or next is an ASCII digit or any character above U+007F and the previous output character is not ASCII alphanumeric; or at line start, followed by ${SPACE_OR_END}`,
    choice: "DS2-38",
    effect: "a shorthand (-- an en dash, --- an em dash, -? a soft hyphen, - before a digit U+2212) or a list marker",
    writer: "escape",
    source: [
      src(LEXER, "495-499"),
      src(LEXER, "515"),
      src(LEXER, "621-632"),
      src(LEXER, "658-663"),
      src(AST, "639-646"),
      src(PARSER, "119-130"),
    ],
    basis: "R2; DS2-38",
  },
  {
    id: "markup.dot",
    context: "markup-text",
    chars: ["."],
    when: `the next two characters are .. (lexer.rs:495, 628); or after ASCII digits at line start whose value an unsigned 64-bit integer holds, followed by ${SPACE_OR_END} (518, 564-573, 658-663; parser.rs:121)`,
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
    ],
    basis: "R2",
  },
  {
    id: "markup.equals",
    context: "markup-text",
    chars: ["="],
    when: `a run of = at line start, followed by ${SPACE_OR_END} (lexer.rs:511-514, 658-663; parser.rs:119)`,
    writerWhen: "at line start",
    choice: "DS2-19",
    effect: "a heading marker; otherwise text (lexer.rs:513; parser.rs:126-130)",
    writer: "escape",
    source: [src(LEXER, "511-514"), src(LEXER, "658-663"), src(PARSER, "119-130")],
    basis: "R2; DS2-19",
  },
  {
    id: "markup.plus",
    context: "markup-text",
    chars: ["+"],
    when: `at line start, followed by ${SPACE_OR_END} (lexer.rs:516, 658-663; parser.rs:121)`,
    effect: "an enum marker",
    writer: "escape",
    source: [src(LEXER, "516"), src(LEXER, "658-663"), src(PARSER, "119-130")],
    basis: "R2",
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
    effect: "white space: one newline is a space and two or more a paragraph break (lexer.rs:134-148); a newline ends a heading (parser.rs:172) and bears on where a list or enum item ends (182, 192)",
    writer: "other-form",
    source: [
      src(LEXER, "1143-1152"),
      src(LEXER, "134-148"),
      src(LEXER, "1135-1140"),
      src(PARSER, "171-178"),
      src(PARSER, "181-197"),
    ],
    literal: { from: 0, parse: "charLiterals", set: NEWLINES },
    basis: "DS2-16",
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
    when: "a single space at the start or the end of a paragraph, a heading body or a list item body",
    effect: "a white-space token (lexer.rs:100, 134-148), which the parser skips as trivia (kind.rs:369-378); it joins the white space around it",
    writer: "other-form",
    source: [src(LEXER, "100"), src(LEXER, "134-148"), src(KIND, "369-378")],
    basis: "DS2-35",
  },
  {
    id: "markup.other",
    context: "markup-text",
    chars: [":", ">", "h", " "],
    when: "a : outside a term item, which the writer never opens (parser.rs:126-130, 201-212); a > (lexer.rs:520); an h not followed by ttp:// or ttps:// (490-491), which row markup.slash keeps from forming; a single space not at an edge of row markup.edge-space; and every other character",
    effect: "text",
    writer: "as-is",
    source: [src(LEXER, "490-491"), src(LEXER, "510"), src(LEXER, "520"), src(PARSER, "126-130"), src(PARSER, "201-212")],
    basis: "DS2-35",
  },

  // ── Heading marker ──────────────────────────────────────────────────
  {
    id: "heading.marker",
    context: "heading-marker",
    chars: ["="],
    when: `a run of = at line start, followed by ${SPACE_OR_END} (lexer.rs:511-514, 658-663; parser.rs:119)`,
    effect: "a heading marker; the heading's depth is the run's length (ast.rs:803-810)",
    writer: "as-is",
    source: [src(LEXER, "511-514"), src(LEXER, "658-663"), src(PARSER, "119"), src(AST, "803-810")],
    basis: "DS2-22",
  },
  {
    id: "heading.body-label",
    context: "heading-marker",
    chars: [],
    when: "the heading's body holds a label",
    effect: "the label ends the heading's body, so what follows it is not in the heading (parser.rs:171-178)",
    writer: "other-form",
    source: [src(PARSER, "171-178")],
    basis: "DS2-22",
  },

  // ── Identifier from a closed list ──────────────────────────────────
  {
    id: "identifier.alignment",
    context: "identifier",
    chars: ["left", "right", "center", "start", "end"],
    when: "in code, a word is lexed as an identifier and read as a variable (lexer.rs:941-953); none of these five is a keyword (1086-1111)",
    effect: "a variable of that name",
    writer: "as-is",
    source: [src(LEXER, "941-953"), src(LEXER, "1086-1111")],
    keywordsFrom: 1,
  },
  {
    id: "identifier.other",
    context: "identifier",
    chars: [],
    when: "a word not among those of row identifier.alignment",
    effect: "read as a variable of that name (lexer.rs:941-953); which names are bound is library code, not among the texts at the pin",
    writer: "leave-out",
    source: [src(LEXER, "941-953")],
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

/** PROVENANCE.md's record: each top-level `- <path>` entry and the `- sha256:` under it. */
function provenance() {
  const record = read(PROVENANCE).toString("utf8");
  if (!record.includes(`tag: \`${PIN.version}\`, commit \`${PIN.commit}\``)) {
    fail(`PROVENANCE.md does not name tag ${PIN.version} at commit ${PIN.commit}`);
  }
  const shas = new Map();
  let current = null;
  for (const line of record.split("\n")) {
    const entry = /^- ([^\s:]+)$/.exec(line);
    if (entry) current = entry[1];
    const sha = /^ {2}- sha256: ([0-9a-f]{64})$/.exec(line);
    if (sha && current !== null) {
      if (shas.has(current)) fail(`PROVENANCE.md records ${current} twice`);
      shas.set(current, sha[1]);
      current = null;
    }
  }
  return shas;
}

const recorded = provenance();
const texts = new Map(); // file -> { sha256, lines: string[] }
function text(file) {
  if (texts.has(file)) return texts.get(file);
  const want = recorded.get(file);
  if (want === undefined) fail(`${file} has no sha256 in PROVENANCE.md`);
  const bytes = read(join(TEXT_DIR, file));
  const got = sha256(bytes);
  if (got !== want) fail(`${file} sha256 ${got} != recorded ${want}`);
  const s = bytes.toString("utf8");
  // T4: a cited line is its bytes up to and including its LF; a CR would make
  // that definition ambiguous, so it stops the run.
  if (s.includes("\r")) fail(`${file} holds a CR byte`);
  if (!s.endsWith("\n")) fail(`${file} does not end with LF`);
  const t = { sha256: got, lines: s.slice(0, -1).split("\n") };
  texts.set(file, t);
  return t;
}

/** The cited lines, each with its LF; stops on a range the file does not hold. */
function cited({ file, lines }) {
  const m = /^([1-9][0-9]*)(?:-([1-9][0-9]*))?$/.exec(lines);
  if (!m) fail(`${file}: bad line range "${lines}"`);
  const a = Number(m[1]);
  const b = m[2] === undefined ? a : Number(m[2]);
  const all = text(file).lines;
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
  if (r.choice !== undefined && !/^(DS2-[1-9][0-9]*|R(10|[1-9]))$/.test(r.choice)) {
    fail(`${r.id}: choice ${r.choice} is not a ruling ID`);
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

const withSha = (s) => ({ file: s.file, lines: s.lines, sha256: sha256(cited(s)) });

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
  ...new Set([...ROWS.flatMap((r) => r.source.map((s) => s.file)), TEXT_STOP_TABLE.source.file]),
].sort();

const STATEMENT = `Every row records Typst's implementation at ${PIN.version} (commit ${PIN.commit}), read from its source code and reference documentation at that tag. It is T3 evidence of what that version does, not a specification (canon FA-1).`;

const generated = {
  notice: `GENERATED by ${EXTRACTOR_NAME} — regenerate (node ${EXTRACTOR_NAME}), never edit by hand. Rows quote no Typst code; see spec/NOTICE.md.`,
  file: "typst-syntax.json",
  extractor: { name: EXTRACTOR_NAME, version: EXTRACTOR_VERSION },
  authority: { format: "Typst", kind: "implementation", tier: "T3", statement: STATEMENT },
  pin: PIN,
  sources: usedFiles.map((file) => ({ file, sha256: text(file).sha256 })),
  contexts: CONTEXTS,
  conventions: {
    file: `a path under ${PIN.texts}`,
    lines: "a 1-based, inclusive line range a-b, or one line a",
    sha256: "the sha256 of the UTF-8 bytes of exactly the cited lines, each with its terminating LF",
    chars: "the characters or sequences the row is about; empty where the condition is on the whole value",
    when: "the source's condition, as the cited lines give it",
    writerWhen:
      "present only where the writer acts on more than `when`; `choice` names the ruling that chose it",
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
const cell = (s) => s.replace(/\|/g, "\\|");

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
  add(`**Authority:** ${STATEMENT}`, "");
  add(
    "Rows quote no Typst code. A source is a file under the pinned texts, a line range, and the sha256 of exactly those lines (each with its LF). `chars` is empty where the condition is on the whole value. Where the writer acts on more than the source's condition, the row also gives the writer's condition and the ruling that chose it.",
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
        when += `<br>**Writer acts when** (${r.choice}): ${cell(r.writerWhen)}`;
      }
      when += `<br>**Effect:** ${cell(r.effect)}`;
      if (r.literal !== undefined) when += `<br>**Literal set parsed:** ${r.literal.map(show).join(" ")}`;
      const sources = r.source
        .map((s) => `\`${s.file.split("/").pop()}:${s.lines}\` \`${s.sha256.slice(0, 12)}\``)
        .join("<br>");
      add(`| \`${r.id}\` | ${chars} | ${when} | ${r.writer} | ${sources} |`);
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
  add("| file | sha256 |", "| --- | --- |");
  for (const s of generated.sources) add(`| \`${s.file}\` | \`${s.sha256}\` |`);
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
