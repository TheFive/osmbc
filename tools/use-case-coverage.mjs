#!/usr/bin/env node
// Test coverage by case IDs: which use case (docs/use-cases.md) and which
// quality scenario (docs/quality-scenarios.md) is checked by a test, and
// on which level; and which tests are assigned to none.
//
// Tests name the cases they check in square brackets in the it() or
// describe() title, e.g. "[ART-02.E1] should refuse an old version",
// "[Q-REL-01.1] should show an error page …" (several: "[R-LOCK.1,
// R-LOCK.2] …"). A test of a building block (renderer, helper, parser)
// that has no use case or scenario is marked "[tech]" instead, or lies in
// a file of TECH_FILES. The titles are read with `mocha --dry-run`, so
// titles built in loops (table tests) count too.
//
//   node tools/use-case-coverage.mjs                 all IDs
//   node tools/use-case-coverage.mjs --area ART      only IDs starting with ART
//   node tools/use-case-coverage.mjs --missing       only IDs without a test
//   node tools/use-case-coverage.mjs --unknown       only IDs named in tests
//                                                    but in no catalogue
//   node tools/use-case-coverage.mjs --untagged      tests with no ID and no
//                                                    [tech], per file
//
// See docs/development.md "Business test coverage".

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const CATALOGUES = [path.join(ROOT, "docs", "use-cases.md"), path.join(ROOT, "docs", "quality-scenarios.md")];

const ID = "[A-Z]+(?:-[A-Z0-9]+)+(?:\\.E?\\d+)?";
const HEADING = new RegExp(`^###\\s+(${ID})\\s+[—-]+\\s+(.*)$`);
const CASE_ITEM = new RegExp(`^\\s*(?:[-*]|\\d+\\.)\\s+\\*{0,2}\`?(${ID})\`?\\*{0,2}\\s`);
const TITLE_IDS = new RegExp(`\\[(${ID}(?:\\s*,\\s*${ID})*)\\]`, "g");
const TECH_MARK = "[tech]";

// Test files of building blocks: every test in them counts as [tech].
const TECH_FILES = [/^render\./, /^util/, /^config\./, /^tools\./, /^eslint\./, /^license\./, /^model\.(pgMap|db)\./];

export const LEVELS = ["model", "router", "ui", "phone"];
const WIDTH = 7;

function plainText(markdown) {
  return markdown.replace(/\*\*(When|Result|Stimulus|Response):\*\*\s*/g, "").replace(/[`*]/g, "").replace(/^[\s—-]+/, "").slice(0, 70);
}

/**
 * Reads the IDs of a catalogue: use cases, rules and scenarios (###
 * headings) and their numbered cases (list items starting with an ID like
 * ART-02.E1 or Q-REL-01.2).
 * @param {string} markdown content of a catalogue file
 * @returns {Map<string, string>} ID -> short text, in catalogue order
 */
export function parseCatalogue(markdown) {
  const ids = new Map();
  for (const line of markdown.split("\n")) {
    const heading = line.match(HEADING);
    if (heading) { ids.set(heading[1], heading[2].trim()); continue; }
    const item = line.match(CASE_ITEM);
    if (item && item[1].includes(".")) ids.set(item[1], plainText(line.slice(line.indexOf(item[1]) + item[1].length)));
  }
  return ids;
}

/**
 * Reads all catalogues (CATALOGUES) into one map.
 * @returns {Map<string, string>} ID -> short text
 */
export function readCatalogues() {
  const ids = new Map();
  for (const file of CATALOGUES) {
    if (!fs.existsSync(file)) continue;
    for (const [id, text] of parseCatalogue(fs.readFileSync(file, "utf8"))) ids.set(id, text);
  }
  return ids;
}

/**
 * The IDs a test title names, e.g. "[ART-02, ART-02.E1] …".
 * @param {string} title full title (describe titles included)
 * @returns {string[]} IDs in order of appearance
 */
export function idsInTitle(title) {
  const result = [];
  for (const match of title.matchAll(TITLE_IDS)) {
    for (const id of match[1].split(",")) result.push(id.trim());
  }
  return result;
}

/**
 * Test level of a test file by its name: model (model/notification/render/
 * util/wiki/merger unit tests), router (routes.*), ui (uc.*), phone
 * (uc.*.mobile.*), other.
 * @param {string} file path of the test file
 * @returns {string} level
 */
export function levelOfFile(file) {
  const name = path.basename(file);
  if (name.startsWith("uc.")) return name.includes(".mobile.") ? "phone" : "ui";
  if (name.startsWith("routes.")) return "router";
  if (/^(model|notification|render|util|wiki|merger)\b/.test(name)) return "model";
  return "other";
}

/**
 * Tells whether a test checks a building block, not a use case or
 * scenario: "[tech]" in its full title, or a file of TECH_FILES. UI tests
 * are never technical: they operate the application for a user goal.
 * @param {{fullTitle: string, file: string}} test from mocha's json reporter
 * @returns {boolean} true for a technical test
 */
export function isTechnical(test) {
  const level = levelOfFile(test.file);
  if (level === "ui" || level === "phone") return false;
  if (test.fullTitle.includes(TECH_MARK)) return true;
  return TECH_FILES.some((pattern) => pattern.test(path.basename(test.file)));
}

/**
 * Counts per ID and level how many tests name it.
 * @param {{fullTitle: string, file: string}[]} tests from mocha's json reporter
 * @returns {Map<string, object>} ID -> { model, router, ui, phone, other }
 */
export function countTests(tests) {
  const counts = new Map();
  for (const test of tests) {
    const level = levelOfFile(test.file);
    for (const id of new Set(idsInTitle(test.fullTitle))) {
      if (!counts.has(id)) counts.set(id, { model: 0, router: 0, ui: 0, phone: 0, other: 0 });
      counts.get(id)[level] += 1;
    }
  }
  return counts;
}

/**
 * Sorts the tests into assigned (names an ID), technical and untagged,
 * per level.
 * @param {{fullTitle: string, file: string}[]} tests from mocha's json reporter
 * @returns {{perLevel: object, untagged: object[]}} counts per level
 *   ({ assigned, tech, untagged }) and the untagged tests
 */
export function sortByAssignment(tests) {
  const perLevel = {};
  const untagged = [];
  for (const test of tests) {
    const level = levelOfFile(test.file);
    perLevel[level] ??= { assigned: 0, tech: 0, untagged: 0 };
    if (idsInTitle(test.fullTitle).length > 0) perLevel[level].assigned += 1;
    else if (isTechnical(test)) perLevel[level].tech += 1;
    else { perLevel[level].untagged += 1; untagged.push(test); }
  }
  return { perLevel, untagged };
}

/**
 * Lists every test of the suite without running it (mocha --dry-run, same
 * spec and .mocharc.json as npm test).
 * @returns {{fullTitle: string, file: string}[]} the tests
 */
export function listTests() {
  const run = spawnSync("npx", ["mocha", "--dry-run", "--reporter", "json"], {
    cwd: ROOT, env: { ...process.env, NODE_ENV: "test" }, encoding: "utf8", maxBuffer: 64 * 1024 * 1024
  });
  if (run.status !== 0) throw new Error("mocha --dry-run failed: " + run.stderr);
  return JSON.parse(run.stdout).tests;
}

/**
 * The report rows: every catalogue ID with its counts, then IDs that tests
 * name but no catalogue knows (typos or removed cases).
 * @param {Map<string, string>} catalogue from parseCatalogue / readCatalogues
 * @param {Map<string, object>} counts from countTests
 * @returns {{known: object[], unknown: object[]}} rows
 */
export function buildReport(catalogue, counts) {
  const empty = { model: 0, router: 0, ui: 0, phone: 0, other: 0 };
  const known = [...catalogue].map(([id, text]) => ({ id, text, ...(counts.get(id) || empty) }));
  const unknown = [...counts].filter(([id]) => !catalogue.has(id)).map(([id, c]) => ({ id, ...c }));
  return { known, unknown };
}

function formatRow(row) {
  const cells = [...LEVELS, "other"].map((level) => String(row[level] || "–").padStart(WIDTH));
  return `${row.id.padEnd(16)}${cells.join("")}  ${row.text || ""}`;
}

function printCoverage(report, args) {
  const areaIndex = args.indexOf("--area");
  const area = areaIndex >= 0 ? args[areaIndex + 1] : null;
  const tested = (row) => [...LEVELS, "other"].some((level) => row[level] > 0);
  const all = report.known.filter((row) => !area || row.id.startsWith(area));
  const rows = args.includes("--missing") ? all.filter((row) => !tested(row)) : all;
  console.log(`${"ID".padEnd(16)}${[...LEVELS, "other"].map((l) => l.padStart(WIDTH)).join("")}  case`);
  for (const row of rows) console.log(formatRow(row));
  console.log(`\n${all.filter(tested).length} of ${all.length} IDs have a test.`);
}

function printUntagged(tests) {
  const { perLevel, untagged } = sortByAssignment(tests);
  const byFile = new Map();
  for (const test of untagged) {
    const file = path.relative(ROOT, test.file);
    if (!byFile.has(file)) byFile.set(file, []);
    byFile.get(file).push(test.fullTitle);
  }
  for (const [file, titles] of byFile) {
    console.log(`\n${file} (${titles.length})`);
    for (const title of titles) console.log("  " + title);
  }
  console.log(`\n${"level".padEnd(8)}${"assigned".padStart(10)}${"tech".padStart(7)}${"untagged".padStart(10)}`);
  for (const level of [...LEVELS, "other"]) {
    const c = perLevel[level] || { assigned: 0, tech: 0, untagged: 0 };
    console.log(`${level.padEnd(8)}${String(c.assigned).padStart(10)}${String(c.tech).padStart(7)}${String(c.untagged).padStart(10)}`);
  }
}

function main(args) {
  const tests = listTests();
  const report = buildReport(readCatalogues(), countTests(tests));
  if (args.includes("--untagged")) printUntagged(tests);
  else if (!args.includes("--unknown")) printCoverage(report, args);
  if (report.unknown.length > 0) {
    console.log("\nNamed in tests, in no catalogue:");
    for (const row of report.unknown) console.log("  " + row.id);
    process.exitCode = 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
