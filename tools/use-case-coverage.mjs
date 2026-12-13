#!/usr/bin/env node
// Business test coverage: which use case and which refusal case of
// docs/use-cases.md is checked by a test, and on which level.
//
// Tests name the cases they check in square brackets in the it() or
// describe() title, e.g. "[ART-02.E1] should refuse an old version"
// (several: "[R-LOCK.1, R-LOCK.2] …"). The titles are read with
// `mocha --dry-run`, so titles built in loops (table tests) count too.
//
//   node tools/use-case-coverage.mjs                 all IDs
//   node tools/use-case-coverage.mjs --area ART      only IDs starting with ART
//   node tools/use-case-coverage.mjs --missing       only IDs without a test
//   node tools/use-case-coverage.mjs --unknown       only IDs named in tests
//                                                    but not in the catalogue
//
// See docs/development.md "Business test coverage".

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CATALOGUE = path.join(ROOT, "docs", "use-cases.md");

const ID = "[A-Z]+-[A-Z0-9]+(?:\\.E?\\d+)?";
const HEADING = new RegExp(`^###\\s+(${ID})\\s+[—-]+\\s+(.*)$`);
const CASE_ITEM = new RegExp(`^\\s*(?:[-*]|\\d+\\.)\\s+\\*{0,2}\`?(${ID})\`?\\*{0,2}\\s`);
const TITLE_IDS = new RegExp(`\\[(${ID}(?:\\s*,\\s*${ID})*)\\]`, "g");

export const LEVELS = ["model", "router", "ui", "phone"];
const WIDTH = 7;

function plainText(markdown) {
  return markdown.replace(/\*\*(When|Result):\*\*\s*/g, "").replace(/[`*]/g, "").replace(/^[\s—-]+/, "").slice(0, 70);
}

/**
 * Reads the IDs of the catalogue: use cases and rules (### headings) and
 * their numbered cases (list items starting with an ID like ART-02.E1).
 * @param {string} markdown content of docs/use-cases.md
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
 * name but the catalogue does not know (typos or removed cases).
 * @param {Map<string, string>} catalogue from parseCatalogue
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
  return `${row.id.padEnd(14)}${cells.join("")}  ${row.text || ""}`;
}

function main(args) {
  const areaIndex = args.indexOf("--area");
  const area = areaIndex >= 0 ? args[areaIndex + 1] : null;
  const report = buildReport(parseCatalogue(fs.readFileSync(CATALOGUE, "utf8")), countTests(listTests()));
  const tested = (row) => [...LEVELS, "other"].some((level) => row[level] > 0);
  let rows = report.known.filter((row) => !area || row.id.startsWith(area));
  if (args.includes("--missing")) rows = rows.filter((row) => !tested(row));
  if (!args.includes("--unknown")) {
    console.log(`${"ID".padEnd(14)}${[...LEVELS, "other"].map((l) => l.padStart(WIDTH)).join("")}  case`);
    for (const row of rows) console.log(formatRow(row));
    const all = report.known.filter((row) => !area || row.id.startsWith(area));
    console.log(`\n${all.filter(tested).length} of ${all.length} IDs have a test.`);
  }
  if (report.unknown.length > 0) {
    console.log("\nNamed in tests, not in docs/use-cases.md:");
    for (const row of report.unknown) console.log("  " + row.id);
    process.exitCode = 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
