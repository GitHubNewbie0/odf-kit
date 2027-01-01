// src/core/xml-read/index.ts
//
// Barrel for the XML read engine in core (canon MR-4: an engine is its own
// module with its own barrel). Internal only: never re-exported from
// core/index.ts, never added to package.json exports (canon MR-3).

export { parseXml } from "./parser.js";
export type { XmlElementNode, XmlTextNode, XmlNode } from "./parser.js";
