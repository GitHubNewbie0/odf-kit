// src/html/parse/index.ts
//
// Barrel for the HTML pathway's parser stage (canon MR-1: a directory that
// publishes anything has a barrel). Unpublished: no package.json exports
// entry and no VERSION export (canon MR-3). The root publishes odfKitParser
// from here.

export { odfKitParser } from "./default-parser.js";
