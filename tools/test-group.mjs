#!/usr/bin/env node
// Prints the test files of one group, so CI can run the suite in parallel
// jobs (.github/workflows/test.yml).
//
// Usage: node tools/test-group.mjs <other | ui> [<number>/<count>]
//   npm test -- $(node tools/test-group.mjs other)     all but the UI tests
//   npm test -- $(node tools/test-group.mjs ui 1/3)    first third of the UI tests
//
// - "ui" are the Selenium tests (uc.*.test.js), "other" is every remaining
//   test file, so a new file always belongs to a group
// - a group is split by file length: the longest file goes to the part that
//   has the fewest lines so far. The length is a good enough guess for the
//   run time and needs no list of times to maintain.

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const usage = "Usage: node tools/test-group.mjs <other | ui> [<number>/<count>]";

/**
 * All test files of the suite.
 * @returns {string[]} sorted paths relative to the repo root
 */
export function listTestFiles() {
  return fs.readdirSync(path.join(rootDir, "test"), { recursive: true })
    .filter((file) => /\.(test|spec)\.[cm]?js$/.test(file))
    .map((file) => path.posix.join("test", file.split(path.sep).join("/")))
    .sort();
}

/**
 * Splits files into parts of similar total size.
 * @param {{file: string, size: number}[]} files
 * @param {number} count number of parts
 * @returns {string[][]} the files of each part; every file is in exactly one
 */
export function splitBySize(files, count) {
  const parts = Array.from({ length: count }, () => ({ size: 0, files: [] }));
  const longestFirst = [...files].sort((a, b) => b.size - a.size || a.file.localeCompare(b.file));
  for (const { file, size } of longestFirst) {
    const smallest = parts.reduce((min, part) => (part.size < min.size ? part : min));
    smallest.files.push(file);
    smallest.size += size;
  }
  return parts.map((part) => part.files.sort());
}

/**
 * The test files of a group or of one part of it.
 * @param {string} group "ui" or "other"
 * @param {string} [part] "<number>/<count>", e.g. "1/3"; default: the whole group
 * @returns {string[]} paths relative to the repo root
 * @throws {Error} for an unknown group, a malformed part or a part without files
 */
export function filesOfGroup(group, part = "1/1") {
  if (group !== "ui" && group !== "other") throw new Error("Unknown test group " + group);
  const match = part.match(/^(\d+)\/(\d+)$/);
  const [number, count] = match ? [Number(match[1]), Number(match[2])] : [0, 0];
  if (number < 1 || number > count) throw new Error("Unknown part " + part);

  const isUi = (file) => path.posix.basename(file).startsWith("uc.");
  const files = listTestFiles()
    .filter((file) => isUi(file) === (group === "ui"))
    .map((file) => ({ file, size: fs.readFileSync(path.join(rootDir, file), "utf8").split("\n").length }));
  const result = splitBySize(files, count)[number - 1];
  // without file names mocha would run the whole suite
  if (result.length === 0) throw new Error("No test files in part " + part + " of " + group);
  return result;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log(filesOfGroup(process.argv[2], process.argv[3]).join("\n"));
  } catch (err) {
    console.error(err.message + "\n" + usage);
    process.exit(2);
  }
}
