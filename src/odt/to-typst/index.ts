/**
 * Typst emitter for odf-kit.
 *
 * Converts ODT documents to Typst markup (.typ), written for and tested with
 * Typst 0.15.1, which can then be compiled to PDF:
 *
 *   typst compile document.typ document.pdf
 *
 * Import from "odf-kit/odt/to-typst":
 *
 * ```typescript
 * import { modelToTypst, odtToTypst } from "odf-kit/odt/to-typst";
 * ```
 *
 * modelToTypst() accepts a pre-parsed OdtDocumentModel and is the primary
 * function. odtToTypst() is a convenience wrapper that calls readOdt() +
 * modelToTypst() in a single step.
 *
 * Both functions are zero-dependency pure functions — no filesystem access,
 * no child process spawning, no Typst installation required at import time.
 * The consumer decides how to use the returned .typ string.
 */
export { VERSION } from "../../version.js";

export { modelToTypst, odtToTypst } from "./emitter.js";
export type { TypstEmitOptions } from "./emitter.js";
