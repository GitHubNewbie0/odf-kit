/**
 * The Typst write engine: a small tree of Typst, ten writers and one
 * serializer (T4: DS2-1, DS2-29).
 *
 * Internal: not a published path, and not re-exported by the pathway's
 * barrel, src/odt/to-typst/index.ts (T4: DS1-5's form; MR-4 — an engine is its
 * own module with its own barrel). The output is written for, and tested with,
 * Typst v0.15.1 (DS2-25).
 */
export { serialize, spanColumns, spanRows } from "./serialize.js";
export type { Loss, Serialized } from "./serialize.js";
export type {
  Align,
  Block,
  Change,
  Footnote,
  Heading,
  Highlight,
  ImagePlaceholder,
  Inline,
  Justify,
  Label,
  Linebreak,
  Link,
  List,
  ListItem,
  PageCounter,
  Paragraph,
  Section,
  SetPage,
  Site,
  Slot,
  StyleCall,
  StyleName,
  Table,
  TableCell,
  Text,
  TextStyle,
  TypstDocument,
} from "./nodes.js";
export {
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
export type { MarkupContext, Out, StringReceiver, TextOut, WriteResult } from "./writers.js";
export { ENGINE_RULES } from "./table.js";
export type { EngineRule, RuleId, WriterAction } from "./table.js";
