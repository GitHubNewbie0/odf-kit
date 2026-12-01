/**
 * The Typst write engine's ten writers, src/odt/to-typst/typst/writers.ts.
 *
 * T3: Typst's implementation at v0.15.1, as the rows of spec/typst-syntax.json
 * record it (canon FA-1). Each expected value is derived by hand from the row
 * named in the test, and, where the writer's condition differs from the row's
 * `when`, from the row's `writerWhen` and the ruling its `choice` names (DS2-R12).
 *
 * T4: DS2-1 — each writer returns { ok: true } having written the value, or
 * { ok: false, rule } having written nothing; DS2-5 — it converts its input to
 * text once and checks and writes that text.
 */
import { describe, expect, it } from "@jest/globals";
import fc from "fast-check";
import { canonicalForm, parseOdfValue } from "../../src/core/index.js";
import {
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
} from "../../src/odt/to-typst/typst/index.js";
import type { MarkupContext, Out, WriteResult } from "../../src/odt/to-typst/typst/index.js";

// ─── Seed ──────────────────────────────────────────────────────────────
//
// T4: DS1-22 — the gate runs a pinned seed, so a failure reproduces on every
// run; an environment variable overrides it for soak runs.
// ODF_KIT_PROPERTY_SEED unset: the pinned seed below. Set to an integer: that
// seed. Set to "random": a fresh seed each run, printed so a failing soak run
// can be replayed. The pinned value is the date of this file; any fixed
// integer serves.
const PINNED_SEED = 20261127;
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
  console.log(`typst-writers property seed: ${seed}`);
fc.configureGlobal({ seed });

// ─── Running a writer ──────────────────────────────────────────────────

/** Run a writer into a fresh buffer: what it returned and what it wrote. */
function run(write: (out: Out) => WriteResult): { result: WriteResult; text: string } {
  const out = createOut();
  const result = write(out);
  return { result, text: out.text() };
}

const ok = (text: string) => ({ result: { ok: true }, text });
const refused = (rule: string) => ({ result: { ok: false, rule }, text: "" });

// ─── 5.1 String literal in code ────────────────────────────────────────

describe("string writer (typst-emitter-construction.md 5.1)", () => {
  it('string.end-and-escape: " and \\ are escaped, nothing else changes', () => {
    expect(run((o) => writeString('say "hi" \\ ok', o))).toEqual(ok('"say \\"hi\\" \\\\ ok"'));
  });

  it("string.escape-sequences: a \\ before n is escaped, so the text reads back as \\ and n", () => {
    expect(run((o) => writeString("a\\nb", o))).toEqual(ok('"a\\\\nb"'));
  });

  // T4: DS2-R13 — a newline character in a string's value is written as it is.
  it("DS2-R13, string.end-and-escape: a newline character is written as it is", () => {
    expect(run((o) => writeString("a\nb", o))).toEqual(ok('"a\nb"'));
  });

  it("string.end-and-escape: the empty string and a single space", () => {
    expect(run((o) => writeString("", o))).toEqual(ok('""'));
    expect(run((o) => writeString(" ", o))).toEqual(ok('" "'));
  });

  it.each(["#ff0000", "ff0000", "#fff", "#ffff", "#FF00FF80", "0a1B2c"])(
    "string.rgb-hex: %s is 3, 4, 6 or 8 hex digits after an optional #",
    (v) => {
      expect(run((o) => writeString(v, o, "rgb"))).toEqual(ok(`"${v}"`));
    },
  );

  it.each(["", "#", "#ff00f", "#gg0000", "red", "##fff", "#fff ", "#ff0000ff0"])(
    "string.rgb-hex: %j is refused by rgb, so it is left out",
    (v) => {
      expect(run((o) => writeString(v, o, "rgb"))).toEqual(refused("string.rgb-hex"));
    },
  );

  it("string.link-target: an empty target is left out", () => {
    expect(run((o) => writeString("", o, "link"))).toEqual(refused("string.link-target"));
  });

  it("string.link-target: 8000 bytes in UTF-8 are carried, 8001 are not", () => {
    expect(run((o) => writeString("a".repeat(8000), o, "link")).result).toEqual({ ok: true });
    expect(run((o) => writeString("\u00e9".repeat(4000), o, "link")).result).toEqual({ ok: true });
    expect(run((o) => writeString("a".repeat(8001), o, "link"))).toEqual(
      refused("string.link-target"),
    );
    expect(run((o) => writeString("\u00e9".repeat(4000) + "a", o, "link"))).toEqual(
      refused("string.link-target"),
    );
  });
});

// ─── 5.2 Bare length ───────────────────────────────────────────────────

describe("length writer (typst-emitter-construction.md 5.2; DS2-11, DS2-13, DS2-15, DS2-36, DS2-44, DS2-47, DS2-51)", () => {
  // T1: OpenDocument-v1.4-schema.rng:6951-6955 — an ODF length is an optional
  // -, digits with an optional . and digits or a . and digits, then a unit.
  it.each(["21cm", "29.7cm", "-1.5in", ".5mm", "12pt", "0cm", "5.0cm", "007mm"])(
    "length.unit-suffix, length.number: the ODF length %s in pt, mm, cm or in is written as handed",
    (v) => {
      expect(run((o) => writeLength(v, o))).toEqual(ok(v));
    },
  );

  it.each([
    ["21.cm", "21cm"],
    ["-3.mm", "-3mm"],
  ])("DS2-15, length.trailing-dot: %s is written without the . (%s)", (v, w) => {
    expect(run((o) => writeLength(v, o))).toEqual(ok(w));
  });

  // T4: DS2-44 — core's canonical form, cm where exact, else pt. Worked from
  // core's factors: 1 px is 1/96 in, so 0.75 pt; 1 pc is 12 pt.
  it.each([
    ["1px", "0.75pt"], // 1/96 in = 72/96 pt; 127/4800 cm does not terminate
    ["13px", "9.75pt"], // 13 × 0.75 pt
    ["1.3pc", "15.6pt"], // 1.3 × 12 pt; 13/60 in does not terminate in cm
    ["96px", "2.54cm"], // 1 in
    ["6pc", "2.54cm"], // 72 pt = 1 in
    ["12.pc", "5.08cm"], // DS2-15 first: 12pc = 144 pt = 2 in
    ["-1px", "-0.75pt"], // DS2-13
  ])("DS2-44, length.other-suffix: %s is written %s", (v, w) => {
    expect(run((o) => writeLength(v, o))).toEqual(ok(w));
  });

  // T4: DS2-51 — a loss names the first row the text fails, read left to
  // right: sign, number, the run of letters, digits and % after it, the rest.
  it.each([
    ["\u22125cm", "length.sign"],
    ["auto", "length.number"],
    ["+5cm", "length.number"],
    ["", "length.number"],
    [" 5cm", "length.number"],
    ["1e3cm", "length.number"],
    ["5em", "length.unit-suffix"],
    ["1fr", "length.unit-suffix"],
    ["50%", "length.unit-suffix"],
    ["5", "length.unit-suffix"],
    ["5cm)", "length.unit-suffix"],
    ["5xy", "length.other-suffix"],
    ["5px)", "length.other-suffix"],
  ])("DS2-51: %j is left out and names %s", (v, rule) => {
    expect(run((o) => writeLength(v, o))).toEqual(refused(rule));
  });

  // T4: DS2-47 — core's parseOdfValue takes no text longer than 64 characters.
  it("DS2-47: a px value of 65 characters is left out and names length.other-suffix", () => {
    const v = "1." + "0".repeat(61) + "px";
    expect(v.length).toBe(65);
    expect(run((o) => writeLength(v, o))).toEqual(refused("length.other-suffix"));
  });

  it("DS2-44, DS2-47: a px value of 64 characters is written in core's canonical form", () => {
    const v = "1." + "0".repeat(60) + "px"; // 1 px, as 1/96 in = 0.75 pt
    expect(v.length).toBe(64);
    expect(run((o) => writeLength(v, o))).toEqual(ok("0.75pt"));
  });

  // T4: DS2-36 — a length in pt, mm, cm or in is written as handed, whatever its digits.
  it("DS2-36: a pt value of 65 characters is written as handed", () => {
    const v = "1." + "0".repeat(61) + "pt";
    expect(run((o) => writeLength(v, o))).toEqual(ok(v));
  });

  // T4: DS2-5 — a value of the wrong type is converted to text once.
  it("DS2-5: a number is converted to text, which has no unit (length.unit-suffix)", () => {
    expect(run((o) => writeLength(5 as unknown as string, o))).toEqual(
      refused("length.unit-suffix"),
    );
  });

  // T4: DS2-60 — a number with more than 30 digits before the decimal point is
  // left out, with the rule length.number; the digits after it are not bounded.
  const NINES_30 = "9".repeat(30);
  const DIGITS_31 = "1" + "0".repeat(30);
  it.each(["pt", "mm", "cm", "in"])(
    "DS2-60, length.number: 30 digits before the point in %s are written, 31 are left out",
    (u) => {
      expect(run((o) => writeLength(NINES_30 + u, o))).toEqual(ok(NINES_30 + u));
      expect(run((o) => writeLength(DIGITS_31 + u, o))).toEqual(refused("length.number"));
    },
  );

  it("DS2-60, DS2-13: with a leading -, 30 digits are written and 31 left out", () => {
    expect(run((o) => writeLength(`-${NINES_30}cm`, o))).toEqual(ok(`-${NINES_30}cm`));
    expect(run((o) => writeLength(`-${DIGITS_31}cm`, o))).toEqual(refused("length.number"));
  });

  it("DS2-60, DS2-36: a fraction of 400 digits is not bounded", () => {
    const fraction = "." + "9".repeat(400);
    expect(run((o) => writeLength(NINES_30 + fraction + "in", o))).toEqual(
      ok(NINES_30 + fraction + "in"),
    );
    expect(run((o) => writeLength(DIGITS_31 + fraction + "in", o))).toEqual(
      refused("length.number"),
    );
    expect(run((o) => writeLength(fraction + "in", o))).toEqual(ok(fraction + "in"));
  });

  // T4: DS2-60, DS2-11 — the bound counts the digits as written, and the writer
  // repairs nothing, so leading zeros count.
  it("DS2-60: leading zeros count among the 30 digits", () => {
    const zeros30 = "0".repeat(29) + "7";
    expect(run((o) => writeLength(zeros30 + "mm", o))).toEqual(ok(zeros30 + "mm"));
    expect(run((o) => writeLength("0" + zeros30 + "mm", o))).toEqual(refused("length.number"));
  });

  it("DS2-60, DS2-51: a text over the bound with a suffix the writer does not take names length.number, the first row it fails", () => {
    expect(run((o) => writeLength(DIGITS_31 + "em", o))).toEqual(refused("length.number"));
    expect(run((o) => writeLength(DIGITS_31 + "cm)", o))).toEqual(refused("length.number"));
  });

  // T4: DS2-60, DS2-44 — a pc or px length is bounded in core's form, the
  // number written. 4·10^29 px is 3·10^29 pt and 25·10^27 pc is 3·10^29 pt (30
  // digits, neither exact in cm: 1 px is 127/4800 cm and 1 pc 127/300 cm, and
  // neither number is a multiple of 3); ten times each is 31 digits.
  it.each([
    ["4" + "0".repeat(29) + "px", "3" + "0".repeat(29) + "pt"],
    ["25" + "0".repeat(27) + "pc", "3" + "0".repeat(29) + "pt"],
    ["1" + "0".repeat(30) + "px", "75" + "0".repeat(28) + "pt"], // 31 digits handed, 30 written
  ])("DS2-60, DS2-44: %s is written %s, 30 digits before the point", (v, w) => {
    expect(run((o) => writeLength(v, o))).toEqual(ok(w));
  });

  it.each(["4" + "0".repeat(30) + "px", "25" + "0".repeat(28) + "pc"])(
    "DS2-60, DS2-44: %s is 31 digits in core's form, so it is left out (length.number)",
    (v) => {
      expect(run((o) => writeLength(v, o))).toEqual(refused("length.number"));
    },
  );
});

// ─── 5.3 Font size ─────────────────────────────────────────────────────

describe("font-size writer (typst-emitter-construction.md 5.3; DS2-5, DS2-11, DS2-13)", () => {
  it.each([
    [12, "12pt"],
    [10.5, "10.5pt"],
    [-3, "-3pt"], // DS2-13
    [1e21, "1e+21pt"], // String(1e21), an exponent font-size.number takes
    [1e-7, "1e-7pt"],
  ])("font-size.number, font-size.sign: %p is written %s", (v, w) => {
    expect(run((o) => writeFontSize(v, o))).toEqual(ok(w));
  });

  it.each([Infinity, -Infinity, NaN])("font-size.not-a-number: %p is left out", (v) => {
    expect(run((o) => writeFontSize(v, o))).toEqual(refused("font-size.not-a-number"));
  });

  it.each(["big", "+5", "12pt", ""])(
    "font-size.not-a-number: the wrong-typed %j is left out",
    (v) => {
      expect(run((o) => writeFontSize(v as unknown as number, o))).toEqual(
        refused("font-size.not-a-number"),
      );
    },
  );

  it("font-size.sign: a wrong-typed text that starts with U+2212 names font-size.sign", () => {
    expect(run((o) => writeFontSize("\u221212" as unknown as number, o))).toEqual(
      refused("font-size.sign"),
    );
  });

  // T4: DS2-60 \u2014 a size whose value without its sign is 10^30 or more is left
  // out, with the rule font-size.number.
  it.each([
    [9.9e29, "9.9e+29pt"],
    [-9.9e29, "-9.9e+29pt"],
    [5e-324, "5e-324pt"], // String(Number.MIN_VALUE): small sizes are not bounded
  ])("DS2-60, font-size.number: %p is written %s", (v, w) => {
    expect(run((o) => writeFontSize(v, o))).toEqual(ok(w));
  });

  it.each([1e30, -1e30, 1.7976931348623157e308])(
    "DS2-60, font-size.number: %p is 10^30 or more, so it is left out",
    (v) => {
      expect(run((o) => writeFontSize(v, o))).toEqual(refused("font-size.number"));
    },
  );

  // T4: DS2-60, DS2-5 \u2014 the bound is on the text, read exactly.
  it("DS2-60: the wrong-typed texts 10^30 \u2212 1 and 10^30, in digits and with an exponent", () => {
    const below = "9".repeat(30);
    expect(run((o) => writeFontSize(below as unknown as number, o))).toEqual(ok(`${below}pt`));
    for (const v of ["1" + "0".repeat(30), "0.1e31", "10e29", "1E30"])
      expect(run((o) => writeFontSize(v as unknown as number, o))).toEqual(
        refused("font-size.number"),
      );
    expect(run((o) => writeFontSize("0.99e30" as unknown as number, o))).toEqual(ok("0.99e30pt"));
    expect(run((o) => writeFontSize("0e99" as unknown as number, o))).toEqual(ok("0e99pt"));
  });
});

// ─── 5.4 Positive integer ──────────────────────────────────────────────

describe("positive-integer writer (typst-emitter-construction.md 5.4; DS2-40, DS2-R19 (5))", () => {
  it.each([
    [1, "1"],
    [3, "3"],
    [4294967295, "4294967295"], // 2^32 − 1
  ])("integer.decimal: %p is written %s", (v, w) => {
    expect(run((o) => writePositiveInteger(v, o))).toEqual(ok(w));
  });

  it("DS2-R19 (5): a text of digits with leading zeros is written as handed", () => {
    expect(run((o) => writePositiveInteger("007" as unknown as number, o))).toEqual(ok("007"));
  });

  it.each([
    [0, "integer.not-positive"],
    [-2, "integer.not-positive"],
    [4294967296, "integer.too-large"], // 2^32
    [2 ** 53, "integer.too-large"], // below 2^63 − 1
    [1e20, "integer.overflow"], // String(1e20) is 21 digits, above 2^63 − 1
    [1.5, "integer.decimal"],
    [1e21, "integer.decimal"], // String(1e21) is "1e+21"
  ])("DS2-R19 (5): %p is left out and names %s", (v, rule) => {
    expect(run((o) => writePositiveInteger(v, o))).toEqual(refused(rule));
  });

  it.each([
    ["9223372036854775807", "integer.too-large"], // 2^63 − 1
    ["9223372036854775808", "integer.overflow"], // 2^63
    ["-0", "integer.not-positive"],
    ["000", "integer.not-positive"],
    ["abc", "integer.decimal"],
    ["", "integer.decimal"],
    ["+5", "integer.decimal"],
  ])("DS2-R19 (5): the wrong-typed %j is left out and names %s", (v, rule) => {
    expect(run((o) => writePositiveInteger(v as unknown as number, o))).toEqual(refused(rule));
  });
});

// ─── 5.5 Label ─────────────────────────────────────────────────────────

describe("label writer (typst-emitter-construction.md 5.5; DS2-21)", () => {
  it.each(["intro", "a.b:c-d_e", "_x", "-x", "9"])(
    "label.literal: the ASCII name %j is written <name>",
    (v) => {
      expect(run((o) => writeLabel(v, o))).toEqual(ok(`<${v}>`));
    },
  );

  it.each([
    ["Bookmark 1", '#label("Bookmark 1")'],
    [".x", '#label(".x")'],
    [":x", '#label(":x")'],
    ["\u00e9t\u00e9", '#label("\u00e9t\u00e9")'],
    ['a"b', '#label("a\\"b")'],
  ])("label.literal: %j is written %s, through the string writer", (v, w) => {
    expect(run((o) => writeLabel(v, o))).toEqual(ok(w));
  });

  it("label.empty-name: the empty name is left out", () => {
    expect(run((o) => writeLabel("", o))).toEqual(refused("label.empty-name"));
  });
});

// ─── 5.6 and 5.7 Comments ──────────────────────────────────────────────

describe("block-comment writer (typst-emitter-construction.md 5.6; DS2-8)", () => {
  it("block-comment.delimiters: a value with neither /* nor */ is written as it is", () => {
    expect(run((o) => writeBlockComment("photo.png 17cm", o))).toEqual(ok("photo.png 17cm"));
  });

  it("DS2-R13: a newline character in the value is written as it is", () => {
    expect(run((o) => writeBlockComment("a\nb", o))).toEqual(ok("a\nb"));
  });

  it.each(["x*/y", "a/*b", "*/", "/*"])("block-comment.delimiters: %j is left out", (v) => {
    expect(run((o) => writeBlockComment(v, o))).toEqual(refused("block-comment.delimiters"));
  });
});

describe("line-comment writer (typst-emitter-construction.md 5.7; DS2-8)", () => {
  it("newline.chars: a value with no newline character is written as it is", () => {
    expect(run((o) => writeLineComment("Intro /* x */", o))).toEqual(ok("Intro /* x */"));
  });

  it.each(["\n", "\u000b", "\u000c", "\r", "\u0085", "\u2028", "\u2029"])(
    "newline.chars: a value holding %j is left out",
    (c) => {
      expect(run((o) => writeLineComment(`a${c}b`, o))).toEqual(refused("newline.chars"));
    },
  );
});

// ─── 5.9 Heading marker, 5.10 Identifier ───────────────────────────────

describe("heading-marker writer (typst-emitter-construction.md 5.9; DS2-41)", () => {
  it.each([
    [1, "="],
    [6, "======"],
  ])("heading.marker: depth %p is written %s", (v, w) => {
    expect(run((o) => writeHeadingMarker(v, o))).toEqual(ok(w));
  });

  it.each([0, 7])("heading.marker: depth %p has no marker form (heading.function-form)", (v) => {
    expect(run((o) => writeHeadingMarker(v, o))).toEqual(refused("heading.marker"));
  });
});

describe("identifier writer (typst-emitter-construction.md 5.10)", () => {
  it.each(["left", "right", "center", "start", "end"])(
    "identifier.alignment: %s is written as it is",
    (v) => {
      expect(run((o) => writeIdentifier(v, o))).toEqual(ok(v));
    },
  );

  it.each(["justify", "Left", ""])("identifier.other: %j is left out", (v) => {
    expect(run((o) => writeIdentifier(v, o))).toEqual(refused("identifier.other"));
  });
});

// ─── 5.8 Markup text ───────────────────────────────────────────────────

describe("markup writer (typst-emitter-construction.md 5.8; DS2-19, DS2-R1, DS2-R2, DS2-R7, DS2-R11)", () => {
  /** Mid-text: a letter before, a letter after, not at line start or after an expression. */
  const MID: MarkupContext = { prev: "a", next: "a", lineStart: false, afterExpression: false };
  const LINE: MarkupContext = { prev: "\n", next: "a", lineStart: true, afterExpression: false };
  const END: MarkupContext = { prev: "\n", next: "", lineStart: true, afterExpression: false };
  const md = (s: string, ctx: MarkupContext = MID): string =>
    run((o) => writeMarkup(s, ctx, o)).text;

  it("DS2-1: the markup writer carries every text it is given", () => {
    expect(run((o) => writeMarkup("x", MID, o)).result).toEqual({ ok: true });
  });

  it.each([
    ["\\", "markup.backslash"],
    ["#", "markup.hash"],
    ["[", "markup.brackets"],
    ["]", "markup.brackets"],
    ["$", "markup.dollar"],
    ["`", "markup.backtick"],
    ["'", "markup.quotes"],
    ['"', "markup.quotes"],
    ["~", "markup.tilde"],
  ])("%s is always escaped (%s)", (c) => {
    expect(md(`x${c}y`)).toBe(`x\\${c}y`);
  });

  // T4: DS2-R1 — * _ < @ are escaped everywhere, wider than their rows' when.
  it.each([
    ["*", "markup.star"],
    ["_", "markup.underscore"],
    ["<", "markup.less-than"],
    ["@", "markup.at"],
  ])("DS2-R1: %s is escaped everywhere (%s)", (c) => {
    expect(md(`x${c}y`)).toBe(`x\\${c}y`);
    expect(md(`x ${c} y`)).toBe(`x \\${c} y`);
  });

  it("markup.slash: / followed by / or * is escaped, which also breaks http://", () => {
    expect(md("a/b")).toBe("a/b");
    expect(md("a//b")).toBe("a\\//b");
    expect(md("a/*b")).toBe("a\\/\\*b");
    expect(md("http://x")).toBe("http:\\//x");
  });

  // T4: DS2-R7 — the writer sees the two characters that follow it.
  it("DS2-R7, markup.slash: a / followed by the start of a comment the serializer writes next", () => {
    expect(md("a/", { ...MID, next: "/*" })).toBe("a\\/");
    expect(md("a/", { ...MID, next: "/x" })).toBe("a\\/");
    expect(md("a/", { ...MID, next: "#x" })).toBe("a/");
  });

  it("markup.slash: at line start, / before white space or the end is escaped (a term marker)", () => {
    expect(md("/ x", LINE)).toBe("\\/ x");
    expect(md("/", END)).toBe("\\/");
    expect(md("/x", LINE)).toBe("/x");
  });

  it("markup.dash: before - or ?", () => {
    expect(md("a--b")).toBe("a\\--b");
    expect(md("a-?b")).toBe("a\\-?b");
    expect(md("a-b")).toBe("a-b");
  });

  // T4: DS2-38 — an ASCII digit or any character above U+007F, the previous character not ASCII alphanumeric.
  it("DS2-38, markup.dash: before a digit or a character above U+007F, after one that is not ASCII alphanumeric", () => {
    expect(md("x -5")).toBe("x \\-5");
    expect(md("(-5")).toBe("(\\-5");
    expect(md("a-5")).toBe("a-5");
    expect(md("a -\u00e9")).toBe("a \\-\u00e9");
    expect(md("2026-03-15")).toBe("2026-03-15");
    expect(md("-5", { ...MID, prev: '"' })).toBe("\\-5");
  });

  // T4: DS2-R2, DS2-39 — white space after a marker is U+0020, U+0009 to U+000D or above U+007F.
  it("DS2-R2, DS2-39, markup.dash: at line start, - before a space, a no-break space, the end or a comment start", () => {
    expect(md("- x", LINE)).toBe("\\- x");
    expect(md("-\u00a0x", LINE)).toBe("\\-\u00a0x");
    expect(md("-", END)).toBe("\\-");
    expect(md("-", { ...LINE, next: "//" })).toBe("\\-");
    expect(md("-x", LINE)).toBe("-x");
    expect(md("- x")).toBe("- x");
  });

  it("markup.dot: before .. anywhere", () => {
    expect(md("a...b")).toBe("a\\...b");
    expect(md("a..b")).toBe("a..b");
  });

  it("markup.dot: after digits at line start, before white space or the end (an enum marker)", () => {
    expect(md("1. intro", LINE)).toBe("1\\. intro");
    expect(md("12. x", LINE)).toBe("12\\. x");
    expect(md("1.", END)).toBe("1\\.");
    expect(md("1.5", LINE)).toBe("1.5");
    expect(md("a. b", LINE)).toBe("a. b");
    expect(md("1. x")).toBe("1. x");
  });

  it("markup.dot: digits whose value an unsigned 64-bit integer does not hold make no marker", () => {
    expect(md("18446744073709551615. x", LINE)).toBe("18446744073709551615\\. x");
    expect(md("18446744073709551616. x", LINE)).toBe("18446744073709551616. x");
  });

  // T4: DS2-R11 — = at line start is escaped whatever follows.
  it("DS2-R11, markup.equals: = at line start whatever follows, and not elsewhere", () => {
    expect(md("= x", LINE)).toBe("\\= x");
    expect(md("=x", LINE)).toBe("\\=x");
    expect(md("==", END)).toBe("\\==");
    expect(md("a = b")).toBe("a = b");
  });

  it("markup.plus: + at line start before white space or the end", () => {
    expect(md("+ x", LINE)).toBe("\\+ x");
    expect(md("+", END)).toBe("\\+");
    expect(md("+x", LINE)).toBe("+x");
    expect(md("a + b")).toBe("a + b");
  });

  // T4: DS2-R26 — a line start is kept over plain spaces: Typst's parser holds
  // at_start until the first expression of the line, and a space is trivia
  // (the five line-start rows' when). The spaces stay plain.
  it.each([
    [" - b", " \\- b", "markup.dash"],
    ["  - b", "  \\- b", "markup.dash"],
    [" + b", " \\+ b", "markup.plus"],
    [" = b", " \\= b", "markup.equals"],
    [" =b", " \\=b", "markup.equals"],
    [" / b", " \\/ b", "markup.slash"],
    [" / a: b", " \\/ a: b", "markup.slash"],
    [" 1. b", " 1\\. b", "markup.dot"],
    [" 12. b", " 12\\. b", "markup.dot"],
  ])("DS2-R26: at line start after plain spaces, %j is written %j (%s)", (v, w) => {
    expect(md(v, LINE)).toBe(w);
  });

  // T4: DS2-R26 — only U+0020 keeps the line start; any other character before the
  // marker is text, which ends it (lexer.rs:1135-1139: in markup a space is
  // U+0020, a tab or a newline character, and the serializer rewrites the last two).
  it("DS2-R26: a marker after text, or after a no-break space, at line start is not at line start", () => {
    expect(md("a - b", LINE)).toBe("a - b");
    expect(md(" x - b", LINE)).toBe(" x - b");
    expect(md("\u00a0- b", LINE)).toBe("\u00a0- b");
    expect(md(" a. b", LINE)).toBe(" a. b");
  });

  it("DS2-R26: plain spaces before a marker that is not at line start change nothing", () => {
    expect(md(" - b")).toBe(" - b");
    expect(md(" 1. b")).toBe(" 1. b");
  });

  // T4: DS2-20, DS2-R6 — the first character after an embedded expression.
  it.each(["(", ".", ";"])(
    "DS2-20, DS2-R6, markup.after-expression: %s first after an embedded expression is escaped",
    (c) => {
      const after: MarkupContext = { ...MID, prev: "]", afterExpression: true };
      expect(md(`${c}x`, after)).toBe(`\\${c}x`);
      expect(md(`${c}x`)).toBe(`${c}x`);
    },
  );

  it("markup.other: : > h and other characters are written as they are", () => {
    expect(md("a: b > c h x \u00e9")).toBe("a: b > c h x \u00e9");
  });

  // T3: markup.file-start \u2014 a U+FEFF that opens a file's text is taken off
  // before the source is made (typst-kit files.rs:209-223). T4: DS2-71 \u2014 the
  // output's first character, where nothing was written before (prev ""), is
  // written as the escape \u{feff} (markup.backslash); any other as it is.
  const START: MarkupContext = { prev: "", next: "", lineStart: true, afterExpression: false };

  it.each([
    ["U+FEFF alone", "\ufeff", "\\u{feff}"],
    ["U+FEFF then a", "\ufeffa", "\\u{feff}a"],
    ["two U+FEFF", "\ufeff\ufeff", "\\u{feff}\ufeff"],
    ["U+FEFF, a, U+FEFF", "\ufeffa\ufeff", "\\u{feff}a\ufeff"],
  ])("DS2-71: at the output's start, %s is written %j", (_, v, w) => {
    expect(md(v, START)).toBe(w);
  });

  it("DS2-71: after anything written, U+FEFF is written as it is", () => {
    expect(md("\ufeffa", LINE)).toBe("\ufeffa");
  });

  // T3: parser.rs:50-61 \u2014 the escape is the line's first expression, so the
  // line start ends at it, as at any escape; markup.dash's other conditions hold.
  it("DS2-71, DS2-R26: after the escape a - before a space is text, and - before a digit is escaped", () => {
    expect(md("\ufeff- x", START)).toBe("\\u{feff}- x");
    expect(md("\ufeff-1", START)).toBe("\\u{feff}\\-1");
  });
});

// ─── Properties ────────────────────────────────────────────────────────

describe("properties (CLAUDE.md: length work adds property tests)", () => {
  // T3: markup.backslash — a \ before any character that is not white space
  // reads back as that character, and \u{ hex digits } as that code point
  // (lexer.rs:524-548; ast.rs:614-629). The writer puts a \ before characters,
  // and writes \u{feff} for a U+FEFF that opens the output (T4: DS2-71), so
  // taking each escape as its character gives back the text. A document's \ is
  // written \\, so \u{ comes only from DS2-71.
  it("markup.backslash: removing each escape gives back the text, in any context", () => {
    const context = fc.record({
      prev: fc.string({ maxLength: 1 }),
      next: fc.string({ maxLength: 2 }),
      lineStart: fc.boolean(),
      afterExpression: fc.boolean(),
    });
    // T4: DS2-37 \u2014 the serializer makes each newline character and tab a space
    // before the markup writer sees the text, so the property leaves them out.
    const rewritten = new Set(["\n", "\u000b", "\u000c", "\r", "\u0085", "\u2028", "\u2029", "\t"]);
    const textArb = fc
      .string({ unit: "grapheme", maxLength: 30 })
      .map((s) => Array.from(s, (c) => (rewritten.has(c) ? "x" : c)).join(""));
    fc.assert(
      fc.property(textArb, context, (s, ctx) => {
        const out = run((o) => writeMarkup(s, ctx, o)).text;
        const read = out.replace(/\\u\{([0-9a-f]+)\}|\\(.)/gsu, (_, hex?: string, c?: string) =>
          hex !== undefined ? String.fromCodePoint(parseInt(hex, 16)) : c!,
        );
        expect(read).toBe(s);
      }),
    );
  });

  // T3: string.end-and-escape, string.escape-sequences — \\ and \" read back as \ and ".
  it("string.end-and-escape: unescaping the written string gives back the value", () => {
    fc.assert(
      fc.property(fc.string({ unit: "grapheme", maxLength: 30 }), (s) => {
        const out = run((o) => writeString(s, o)).text;
        expect(out.startsWith('"') && out.endsWith('"')).toBe(true);
        expect(out.slice(1, -1).replace(/\\(.)/gsu, "$1")).toBe(s);
      }),
    );
  });

  // T1: OpenDocument-v1.4-schema.rng:6951-6955 — an ODF length; T4: DS2-11 —
  // one in pt, mm, cm or in is written as handed.
  const digits = fc.stringMatching(/^[0-9]{1,6}$/);
  const odfNumber = fc.oneof(
    digits,
    fc.tuple(digits, fc.stringMatching(/^[0-9]{1,6}$/)).map(([a, b]) => `${a}.${b}`),
    fc.stringMatching(/^[0-9]{1,6}$/).map((b) => `.${b}`),
  );
  const sign = fc.constantFrom("", "-");

  it("DS2-11: an ODF length in pt, mm, cm or in is written exactly as handed", () => {
    fc.assert(
      fc.property(sign, odfNumber, fc.constantFrom("pt", "mm", "cm", "in"), (s, n, u) => {
        const v = `${s}${n}${u}`;
        expect(run((o) => writeLength(v, o))).toEqual(ok(v));
      }),
    );
  });

  // T4: DS2-60 — written as handed exactly when the number has at most 30
  // digits before the point, leading zeros among them; left out otherwise.
  it("DS2-60: an ODF length in pt, mm, cm or in is written exactly when it has at most 30 digits before the point", () => {
    // The length is drawn first, so that both sides of the bound are met.
    const intPart = fc
      .tuple(
        fc.oneof(fc.integer({ min: 1, max: 40 }), fc.constantFrom(30, 31)),
        fc.array(fc.integer({ min: 0, max: 9 }), { minLength: 40, maxLength: 40 }),
      )
      .map(([n, ds]) => ds.slice(0, n).join(""));
    // At least one digit after a point: a trailing . is DS2-15's, written without it.
    const fracPart = fc.option(fc.stringMatching(/^[0-9]{1,12}$/));
    fc.assert(
      fc.property(
        sign,
        intPart,
        fracPart,
        fc.constantFrom("pt", "mm", "cm", "in"),
        (s, i, f, u) => {
          const v = `${s}${i}${f === null ? "" : `.${f}`}${u}`;
          expect(run((o) => writeLength(v, o))).toEqual(
            i.length <= 30 ? ok(v) : refused("length.number"),
          );
        },
      ),
    );
  });

  // T4: DS2-44 — pc and px are written in core's canonical form: the same
  // value, in cm or in pt.
  it("DS2-44: an ODF length in pc or px is written as the same value, in cm or pt", () => {
    fc.assert(
      fc.property(sign, odfNumber, fc.constantFrom("pc", "px"), (s, n, u) => {
        const v = `${s}${n}${u}`;
        const { result, text } = run((o) => writeLength(v, o));
        expect(result).toEqual({ ok: true });
        expect(text).toMatch(/^-?[0-9]+(\.[0-9]+)?(cm|pt)$/);
        const held = parseOdfValue(v);
        const back = parseOdfValue(text);
        expect(held && back && canonicalForm(back)).toBe(held && canonicalForm(held));
      }),
    );
  });

  // T4: DS2-11 — whatever the text, the writer either writes nothing or writes
  // a length Typst reads as one: pt, mm, cm or in, an optional -, no exponent.
  it("DS2-11: any text is either left out with nothing written or written as a pt, mm, cm or in length", () => {
    const anyText = fc.oneof(
      fc.string({ maxLength: 12 }),
      fc
        .tuple(fc.constantFrom("", "-", "+", "\u2212"), odfNumber, fc.string({ maxLength: 4 }))
        .map(([a, b, c]) => a + b + c),
    );
    fc.assert(
      fc.property(anyText, (v) => {
        const { result, text } = run((o) => writeLength(v, o));
        if (result.ok) expect(text).toMatch(/^-?([0-9]+(\.[0-9]+)?|\.[0-9]+)(pt|mm|cm|in)$/);
        else expect(text).toBe("");
      }),
    );
  });

  // T4: DS2-40 — 1 to 2^32 − 1 written as String(n); zero and negatives left out.
  it("DS2-40: an integer from 1 to 2^32 − 1 is written as String(n); zero and negatives are not", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 2 ** 32 - 1 }), (n) => {
        expect(run((o) => writePositiveInteger(n, o))).toEqual(ok(String(n)));
      }),
    );
    fc.assert(
      fc.property(fc.integer({ min: -(2 ** 31), max: 0 }), (n) => {
        expect(run((o) => writePositiveInteger(n, o))).toEqual(refused("integer.not-positive"));
      }),
    );
  });
});
