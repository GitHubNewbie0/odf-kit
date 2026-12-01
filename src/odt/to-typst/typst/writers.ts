/**
 * The ten writers of the Typst write engine, one per grammar context
 * (typst-emitter-construction.md part 5).
 *
 * T4: DS2-1 — each writer returns { ok: true } having written the value, or
 * { ok: false, rule } having written nothing, rule being the id of the row the
 * value failed (DS2-R18 (3)). DS2-5 — each converts its input to text once, then
 * checks that text and writes that text. DS2-11 — a value a context cannot
 * carry is left out, never repaired. The condition each writer applies for a
 * row is that row's writerWhen where it has one, else its when (DS2-R12); the rows
 * are named in table.ts.
 */
import { canonicalForm, parseOdfValue } from "../../../core/index.js";
import {
  AFTER_EXPRESSION,
  ALIGNMENT_WORDS,
  ALWAYS_ESCAPED,
  COMMENT_DELIMITERS,
  ENGINE_RULES,
  FILE_START,
  FONT_SIZE_LIMIT_EXPONENT,
  MAX_I64,
  MAX_LENGTH_INTEGER_DIGITS,
  MAX_LINK_TARGET_BYTES,
  MAX_MARKER_DEPTH,
  MAX_POSITIVE_INTEGER,
  MAX_U64,
  NEWLINE_CHARS,
  OTHER_FORM_UNITS,
  SIGN,
  TYPST_UNITS,
  WRITTEN_UNITS,
} from "./table.js";
import type { RuleId } from "./table.js";

export type WriteResult = { readonly ok: true } | { readonly ok: false; readonly rule: RuleId };

/** Where a writer writes. */
export interface Out {
  write(text: string): void;
}

/** A buffer that keeps what was written. */
export interface TextOut extends Out {
  text(): string;
}

export function createOut(): TextOut {
  let buffer = "";
  return {
    write(text: string): void {
      buffer += text;
    },
    text(): string {
      return buffer;
    },
  };
}

const OK: WriteResult = { ok: true };
const refuse = (rule: RuleId): WriteResult => ({ ok: false, rule });

/** T4: DS2-5 — a value of any type becomes text once, and only that text is checked and written. */
export const asText = (value: unknown): string =>
  typeof value === "string" ? value : String(value);

const isAsciiDigit = (c: string | undefined): boolean => c !== undefined && c >= "0" && c <= "9";
const isAsciiLetter = (c: string | undefined): boolean =>
  c !== undefined && ((c >= "a" && c <= "z") || (c >= "A" && c <= "Z"));
const isAsciiAlnum = (c: string | undefined): boolean => isAsciiDigit(c) || isAsciiLetter(c);
const isAbove7F = (c: string | undefined): boolean => c !== undefined && c.codePointAt(0)! > 0x7f;

// ─── 5.1 String literal in code ────────────────────────────────────────

/** The function a string is handed to, when that function checks it (typst-emitter-construction.md 5.1). */
export type StringReceiver = "rgb" | "link";

/** T3: string.end-and-escape — " ends a string and \ escapes; nothing else needs escaping. */
const STRING_ESCAPED: ReadonlySet<string> = new Set(ENGINE_RULES["string.end-and-escape"].chars);

/** T3: string.rgb-hex — the hex digits rgb takes, after one optional leading #. */
const HEX_DIGITS: ReadonlySet<string> = new Set(
  ENGINE_RULES["string.rgb-hex"].chars.filter((c) => c !== "#"),
);
const RGB_LENGTHS: ReadonlySet<number> = new Set([3, 4, 6, 8]); // T3: string.rgb-hex (color.rs:2078-2107)

function isRgbHex(text: string): boolean {
  const hex = text.startsWith("#") ? text.slice(1) : text;
  return RGB_LENGTHS.has(hex.length) && Array.from(hex).every((c) => HEX_DIGITS.has(c));
}

const utf8Length = (text: string): number => new TextEncoder().encode(text).length;

/**
 * A Typst string, `"…"`, with each " and \ escaped (string.end-and-escape,
 * string.escape-sequences). Nothing else is changed, a newline included (DS2-R13).
 * Handed to rgb or link, a value that function refuses is left out.
 */
export function writeString(value: unknown, out: Out, receiver?: StringReceiver): WriteResult {
  const text = asText(value);
  if (receiver === "rgb" && !isRgbHex(text)) return refuse("string.rgb-hex");
  if (receiver === "link" && (text === "" || utf8Length(text) > MAX_LINK_TARGET_BYTES))
    return refuse("string.link-target");
  let body = "";
  for (const c of text) body += STRING_ESCAPED.has(c) ? `\\${c}` : c;
  out.write(`"${body}"`);
  return OK;
}

// ─── 5.2 Bare length in code ───────────────────────────────────────────

/**
 * T4: DS2-15 — an ODF length whose number ends in a . before its unit
 * (OpenDocument-v1.4-schema.rng:6951-6955 allows `21.cm`), the . directly
 * before the unit's letters (row length.trailing-dot). It is written without
 * the .; any other text is read as it stands.
 */
const TRAILING_DOT = /^(-?[0-9]+)\.(cm|mm|in|pt|pc|px)$/;

/** T3: length.sign — the characters Typst takes as a sign; the writer takes only SIGN. */
const LENGTH_SIGNS: ReadonlySet<string> = new Set(ENGINE_RULES["length.sign"].chars);

/**
 * Typst does not read a . as a decimal point when an identifier start follows
 * it (row length.number). An ASCII letter or _ is taken as one here; for a
 * character above U+007F the row a loss names is the same either way, because
 * the suffix after the number is a run of ASCII letters, digits and %.
 */
const isIdStartAscii = (c: string | undefined): boolean => isAsciiLetter(c) || c === "_";

/** The digits before the decimal point of a length's text, leading zeros among them (T4: DS2-60). */
const digitsBeforePoint = (text: string): number => /^-?([0-9]*)/.exec(text)![1].length;

/**
 * A length, written as handed when it is an ODF length in pt, mm, cm or in,
 * with or without a leading - (DS2-11, DS2-13, DS2-36); in core's canonical
 * form when its unit is pc or px (DS2-44), left out when core cannot take it
 * (DS2-47). A number with more than 30 digits before the point is left out,
 * counted in what would be written, so in core's form for pc and px (DS2-60).
 * A text left out names the first row it fails, read left to right: a sign,
 * then the number as length.number's when gives it, then the run of letters,
 * digits and % after it, then what is left (DS2-51).
 */
export function writeLength(value: unknown, out: Out): WriteResult {
  const handed = asText(value);
  const dot = TRAILING_DOT.exec(handed);
  const text = dot !== null ? dot[1] + dot[2] : handed;

  let i = 0;
  const first = text[0];
  if (first !== undefined && LENGTH_SIGNS.has(first)) {
    if (first !== SIGN) return refuse("length.sign");
    i = 1;
  }

  // The number, as row length.number's when reads it (lexer.rs:976-999).
  const start = i;
  while (isAsciiDigit(text[i])) i++;
  if (i > start) {
    if (text[i] === "." && text[i + 1] !== "." && !isIdStartAscii(text[i + 1])) {
      i++;
      while (isAsciiDigit(text[i])) i++;
    }
  } else if (text[i] === "." && isAsciiDigit(text[i + 1])) {
    i++;
    while (isAsciiDigit(text[i])) i++;
  } else {
    return refuse("length.number");
  }
  if ((text[i] === "e" || text[i] === "E") && text.slice(i, i + 2) !== "em") {
    return refuse("length.number"); // an exponent: ODF's number has none
  }

  // The suffix: the run of ASCII letters, digits and % after the number (lexer.rs:1003).
  const suffixStart = i;
  while (isAsciiAlnum(text[i]) || text[i] === "%") i++;
  const suffix = text.slice(suffixStart, i);
  const rest = text.slice(i);

  // T4: DS2-60 — the bound, on the number as handed unless core gives it another form.
  if (!OTHER_FORM_UNITS.has(suffix) && digitsBeforePoint(text) > MAX_LENGTH_INTEGER_DIGITS)
    return refuse("length.number");

  if (WRITTEN_UNITS.has(suffix)) {
    if (rest !== "") return refuse("length.unit-suffix");
    out.write(text);
    return OK;
  }
  if (OTHER_FORM_UNITS.has(suffix)) {
    if (rest !== "") return refuse("length.other-suffix");
    const held = parseOdfValue(text);
    if (held === undefined || held.kind !== "length") return refuse("length.other-suffix");
    // Core writes a plain decimal, with no exponent (core/length.ts, placeDecimal).
    const written = canonicalForm(held);
    if (digitsBeforePoint(written) > MAX_LENGTH_INTEGER_DIGITS) return refuse("length.number");
    out.write(written);
    return OK;
  }
  if (suffix === "" || TYPST_UNITS.has(suffix)) return refuse("length.unit-suffix");
  return refuse("length.other-suffix");
}

// ─── 5.3 Font size ─────────────────────────────────────────────────────

/** T3: font-size.sign — the characters Typst takes as a sign; the writer takes only SIGN. */
const FONT_SIZE_SIGNS: ReadonlySet<string> = new Set(ENGINE_RULES["font-size.sign"].chars);

/**
 * T4: DS2-11 (typst-emitter-construction.md 5.3) — String(n) of a finite number, a leading -
 * allowed (DS2-13): its integer digits, its fraction digits and its exponent.
 */
const FONT_SIZE = /^-?([0-9]+)(?:\.([0-9]+))?(?:[eE]([+-]?[0-9]+))?$/;

/**
 * The power of ten of a size's first digit that is not zero, read exactly from
 * its text, or undefined for zero: the size without its sign is then at least
 * 10^e and below 10^(e+1).
 */
function decimalExponent(int: string, fraction: string, exponent: string): bigint | undefined {
  const first = Array.from(int + fraction).findIndex((d) => d !== "0");
  if (first < 0) return undefined;
  return BigInt(int.length - 1 - first) + BigInt(exponent);
}

/**
 * A font size, written as its text followed by pt when its value without its
 * sign is below 10^30 (DS2-60). A text left out names the first row it fails,
 * sign then number, as DS2-51 reads a length.
 */
export function writeFontSize(value: unknown, out: Out): WriteResult {
  const text = asText(value);
  const first = text[0];
  if (first !== undefined && FONT_SIZE_SIGNS.has(first) && first !== SIGN)
    return refuse("font-size.sign");
  const m = FONT_SIZE.exec(text);
  if (m === null) return refuse("font-size.not-a-number");
  const e = decimalExponent(m[1], m[2] ?? "", m[3] ?? "0");
  if (e !== undefined && e >= FONT_SIZE_LIMIT_EXPONENT) return refuse("font-size.number");
  out.write(`${text}pt`);
  return OK;
}

// ─── 5.4 Positive integer ──────────────────────────────────────────────

/**
 * A column count, a span or a heading depth: ASCII digits from 1 to 2^32 − 1,
 * written as handed (DS2-40; DS2-R19 (5): leading zeros are kept). A text left out
 * names integer.not-positive for zero and negatives, integer.too-large above
 * 2^32 − 1 up to 2^63 − 1, integer.overflow above that, and integer.decimal
 * for anything that is not ASCII digits.
 */
export function writePositiveInteger(value: unknown, out: Out): WriteResult {
  const text = asText(value);
  if (/^-[0-9]+$/.test(text)) return refuse("integer.not-positive");
  if (!/^[0-9]+$/.test(text)) return refuse("integer.decimal");
  const n = BigInt(text);
  if (n === 0n) return refuse("integer.not-positive");
  if (n > MAX_I64) return refuse("integer.overflow");
  if (n > MAX_POSITIVE_INTEGER) return refuse("integer.too-large");
  out.write(text);
  return OK;
}

// ─── 5.5 Label ─────────────────────────────────────────────────────────

/** T4: DS2-21 — the names written <name> (row label.literal's writerWhen). */
const LITERAL_LABEL = /^[A-Za-z0-9_-][A-Za-z0-9_.:-]*$/;

/** A label: `<name>` for DS2-21's ASCII set, `#label("…")` for any other non-empty name. */
export function writeLabel(value: unknown, out: Out): WriteResult {
  const name = asText(value);
  if (name === "") return refuse("label.empty-name");
  if (LITERAL_LABEL.test(name)) {
    out.write(`<${name}>`);
    return OK;
  }
  const str = createOut();
  writeString(name, str);
  out.write(`#label(${str.text()})`);
  return OK;
}

// ─── 5.6 Block comment, 5.7 Line comment ───────────────────────────────

/** A value inside a block comment; one holding /* or *\/ is left out (DS2-8). */
export function writeBlockComment(value: unknown, out: Out): WriteResult {
  const text = asText(value);
  if (COMMENT_DELIMITERS.some((d) => text.includes(d))) return refuse("block-comment.delimiters");
  out.write(text);
  return OK;
}

/** A value inside a line comment; one holding any of Typst's seven newline characters is left out (DS2-8). */
export function writeLineComment(value: unknown, out: Out): WriteResult {
  const text = asText(value);
  for (const c of text) if (NEWLINE_CHARS.has(c)) return refuse("newline.chars");
  out.write(text);
  return OK;
}

// ─── 5.8 Markup text ───────────────────────────────────────────────────

/** What the serializer knows around a stretch of markup text (typst-emitter-construction.md 5.8; DS2-R7). */
export interface MarkupContext {
  /** What was written just before, "" at the start of the output; its last character is read. */
  readonly prev: string;
  /** The first two characters the serializer writes next, "" at the end of the output. */
  readonly next: string;
  /** Whether the text, or its lead when it has one, starts at a line start (typst-emitter-construction.md 5.8). */
  readonly lineStart: boolean;
  /**
   * At a line start, the plain spaces and ASCII digits written just before
   * the text with nothing between, "" or absent when there are none. A node
   * that writes nothing puts nothing between, so Typst reads the lead and the
   * text's first characters as one token (T4: DS2-68; markup.dot).
   */
  readonly lead?: string;
  /** Whether the text starts directly after an embedded expression (DS2-20). */
  readonly afterExpression: boolean;
}

/** T4: DS2-39 — white space after a marker: U+0020, U+0009 to U+000D, or any character above U+007F. */
const isWideSpace = (c: string): boolean => {
  const code = c.codePointAt(0)!;
  return code === 0x20 || (code >= 0x09 && code <= 0x0d) || code > 0x7f;
};

/**
 * Markup text, each character escaped with \ only where its row says it is
 * significant (DS2-19), with DS2-R1, DS2-R2, DS2-R11, DS2-20, DS2-38 and DS2-39 as the
 * rows' writerWhen state them, a line start as their when states it (DS2-R26), and
 * the line read as written, its lead first (DS2-68). An escape reads back as the character itself
 * (markup.backslash), so every text is carried. The text has no newline
 * character or tab: the serializer rewrites those first (DS2-16, DS2-17,
 * DS2-37).
 */
export function writeMarkup(value: string, ctx: MarkupContext, out: Out): WriteResult {
  const chars = Array.from(asText(value));
  const all = chars.concat(Array.from(ctx.next).slice(0, 2));
  const before = Array.from(ctx.prev).at(-1);
  // T4: DS2-68 — the line-start rules read the line as written: the lead,
  // then the text. Position j of `line` is the text's character j − offset.
  const lead = Array.from(ctx.lead ?? "");
  const offset = lead.length;
  const line = lead.concat(chars);
  // T4: DS2-R26 — a line start is kept over the plain spaces that open the line:
  // a space is trivia, which does not end it (the line-start rows' when). The
  // writer writes U+0020 as it is, so each one before a character is plain.
  let leadingSpaces = 0;
  while (line[leadingSpaces] === " ") leadingSpaces++;
  let leadingDigits = leadingSpaces;
  while (isAsciiDigit(line[leadingDigits])) leadingDigits++;

  let text = "";
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    const j = offset + i;
    const prev = i > 0 ? chars[i - 1] : before;
    const n1 = all[i + 1];
    const n2 = all[i + 2];
    const atLineStart = ctx.lineStart && j === leadingSpaces;
    // T3: space_or_end (lexer.rs:658-663), with DS2-39's wider white space.
    const spaceOrEnd =
      n1 === undefined || isWideSpace(n1) || (n1 === "/" && (n2 === "/" || n2 === "*"));

    // T4: DS2-71 — the output's first character (nothing written before it,
    // so prev is "") is written as the escape \u{…} when its row takes it off
    // (markup.file-start), which reads back as the code point (markup.backslash).
    if (i === 0 && ctx.prev === "" && FILE_START.has(c)) {
      text += `\\u{${c.codePointAt(0)!.toString(16)}}`;
      continue;
    }
    let escape =
      ALWAYS_ESCAPED.has(c) || (i === 0 && ctx.afterExpression && AFTER_EXPRESSION.has(c));
    if (!escape) {
      switch (c) {
        case "/": // markup.slash
          escape = n1 === "/" || n1 === "*" || (atLineStart && spaceOrEnd);
          break;
        case "-": // markup.dash; DS2-38
          escape =
            n1 === "-" ||
            n1 === "?" ||
            ((isAsciiDigit(n1) || isAbove7F(n1)) && !isAsciiAlnum(prev)) ||
            (atLineStart && spaceOrEnd);
          break;
        case ".": // markup.dot
          escape =
            (n1 === "." && n2 === ".") ||
            (ctx.lineStart &&
              j === leadingDigits &&
              j > leadingSpaces &&
              BigInt(line.slice(leadingSpaces, j).join("")) <= MAX_U64 &&
              spaceOrEnd);
          break;
        case "=": // markup.equals; DS2-R11
          escape = atLineStart;
          break;
        case "+": // markup.plus
          escape = atLineStart && spaceOrEnd;
          break;
      }
    }
    text += escape ? `\\${c}` : c;
  }
  out.write(text);
  return OK;
}

// ─── 5.9 Heading marker ────────────────────────────────────────────────

/**
 * The heading marker, = × depth, for a depth from 1 to 6 (DS2-41). Any other
 * depth has no marker form; the serializer writes the heading in function
 * form (row heading.function-form).
 */
export function writeHeadingMarker(depth: unknown, out: Out): WriteResult {
  const text = asText(depth);
  if (!/^[0-9]+$/.test(text)) return refuse("heading.marker");
  const n = BigInt(text);
  if (n < 1n || n > MAX_MARKER_DEPTH) return refuse("heading.marker");
  out.write("=".repeat(Number(n)));
  return OK;
}

// ─── 5.10 Identifier from a closed list ────────────────────────────────

/** One of the five alignment words, written as it is; any other word is left out (typst-emitter-construction.md line 8.13). */
export function writeIdentifier(value: unknown, out: Out): WriteResult {
  const text = asText(value);
  if (!ALIGNMENT_WORDS.has(text)) return refuse("identifier.other");
  out.write(text);
  return OK;
}
