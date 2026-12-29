/**
 * Runs a hostile test case so that a regression fails the test and does not
 * hang the gate (T4: DS4-19, DS4-23).
 *
 * A case is a probe: the source text of an async function
 * `(mods, input) => observation`, where `mods` holds the modules the case
 * needs and the observation is plain JSON. The probe is held as text so the
 * child and the in-process run execute the same code.
 *
 * 1. `dist/` must exist and be newer than `src/`: every `.ts` file under
 *    `src/` has its `.js` under `dist/`, written no earlier than the source. Otherwise the
 *    test fails at once and says to build (DS4-23). It never passes and never
 *    hangs in that state.
 * 2. The probe runs in a child process on the built `dist/`, with a kill timer
 *    and a heap limit (DS4-19). A child that is killed, or that ends with any
 *    status but 0, fails the test and says which.
 * 3. The child's observation must equal the expected one.
 * 4. Only then does the probe run in-process on `src/`, for coverage, and its
 *    observation must equal the expected one too (DS4-19, DS4-23).
 */

import { spawn } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "@jest/globals";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SRC = join(ROOT, "src");
const DIST = join(ROOT, "dist");

/**
 * T4: DS4-24 — the values: a 10 s kill timer, a 512 MB heap limit, and a
 * 30 s Jest timeout (`HOSTILE_TIMEOUT_MS`). No authority fixes them.
 * T4: DS4-19, DS4-23 — what the helper does with them.
 */
const KILL_AFTER_MS = 10_000;
const HEAP_LIMIT_MB = 512;

/**
 * Jest's timeout for a test that runs one hostile case: the child's kill
 * timer plus room for the child's start and the in-process run (T4: DS4-19).
 */
export const HOSTILE_TIMEOUT_MS = 3 * KILL_AFTER_MS;

/**
 * A module a probe uses: its path under `src/` without extension, or
 * `package:<name>` for a dependency the child imports by name; and the
 * in-process module.
 */
export type ModuleRef = readonly [path: string, inProcess: unknown];

const PACKAGE = "package:";

export interface HostileCase {
  /** Names the case in a failure message. */
  name: string;
  /** Source text of `async (mods, input) => observation`. */
  probe: string;
  modules: Record<string, ModuleRef>;
  /** Plain JSON, handed to the probe as `input`. */
  input?: unknown;
  expected: unknown;
}

let distChecked: string | undefined;

/** The first `src/` file whose `dist/` output is missing or older, or `""` when every one is fresh. */
function staleSource(): string {
  if (distChecked !== undefined) return distChecked;
  distChecked = "";
  if (!existsSync(DIST)) {
    distChecked = "dist/ (missing)";
    return distChecked;
  }
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (distChecked) return;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts")) {
        const out = join(DIST, relative(SRC, path)).replace(/\.ts$/, ".js");
        if (!existsSync(out) || statSync(out).mtimeMs < statSync(path).mtimeMs) {
          distChecked = relative(ROOT, path).replace(/\\/g, "/");
        }
      }
    }
  };
  walk(SRC);
  return distChecked;
}

const CHILD = `
import { pathToFileURL } from "node:url";
let text = "";
for await (const chunk of process.stdin) text += chunk;
const spec = JSON.parse(text);
const mods = {};
for (const [key, m] of Object.entries(spec.modules)) mods[key] = await import(m.package ?? pathToFileURL(m.file).href);
const probe = (0, eval)("(" + spec.probe + ")");
process.stdout.write(JSON.stringify(await probe(mods, spec.input)));
`;

interface ChildResult {
  killed: boolean;
  status: number | null;
  stdout: string;
  stderr: string;
}

function runChild(stdin: string): Promise<ChildResult> {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(
      process.execPath,
      [`--max-old-space-size=${HEAP_LIMIT_MB}`, "--input-type=module", "-e", CHILD],
      { cwd: ROOT, stdio: ["pipe", "pipe", "pipe"] },
    );
    let stdout = "";
    let stderr = "";
    let killed = false;
    child.stdout.on("data", (d: Buffer) => (stdout += d.toString("utf8")));
    child.stderr.on("data", (d: Buffer) => (stderr += d.toString("utf8")));
    const timer = setTimeout(() => {
      killed = true;
      child.kill("SIGKILL");
    }, KILL_AFTER_MS);
    child.on("error", (e) => {
      clearTimeout(timer);
      rejectRun(e);
    });
    child.on("close", (status) => {
      clearTimeout(timer);
      resolveRun({ killed, status, stdout, stderr });
    });
    child.stdin.end(stdin);
  });
}

/** Run `c` in a child on `dist/`, then in-process on `src/`; both must give `c.expected`. */
export async function runHostile(c: HostileCase): Promise<void> {
  const stale = staleSource();
  if (stale) {
    throw new Error(
      `hostile case "${c.name}": dist/ is missing or older than src/ (${stale}). ` +
        "Run `npm run build` before these tests (DS4-23).",
    );
  }

  const modules: Record<string, { file: string } | { package: string }> = {};
  for (const [key, [path]] of Object.entries(c.modules)) {
    modules[key] = path.startsWith(PACKAGE)
      ? { package: path.slice(PACKAGE.length) }
      : { file: join(DIST, `${path}.js`) };
  }
  const r = await runChild(JSON.stringify({ modules, probe: c.probe, input: c.input ?? null }));
  if (r.killed) {
    throw new Error(
      `hostile case "${c.name}": the child on dist/ was killed after ${KILL_AFTER_MS / 1000} s ` +
        "without returning (DS4-19).",
    );
  }
  if (r.status !== 0) {
    const tail = r.stderr.trim().split("\n").slice(-3).join(" | ");
    throw new Error(
      `hostile case "${c.name}": the child on dist/ ended with status ${r.status} (DS4-23): ${tail}`,
    );
  }
  expect({ run: "child on dist/", case: c.name, out: JSON.parse(r.stdout) }).toEqual({
    run: "child on dist/",
    case: c.name,
    out: c.expected,
  });

  const mods: Record<string, unknown> = {};
  for (const [key, [, inProcess]] of Object.entries(c.modules)) mods[key] = inProcess;
  const probe = (0, eval)(`(${c.probe})`) as (m: unknown, i: unknown) => Promise<unknown>;
  const out: unknown = JSON.parse(JSON.stringify(await probe(mods, c.input ?? null)));
  expect({ run: "in-process on src/", case: c.name, out }).toEqual({
    run: "in-process on src/",
    case: c.name,
    out: c.expected,
  });
}
