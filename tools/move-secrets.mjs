#!/usr/bin/env node
// Moves the secrets of a config file into files of their own (`!secret`,
// see docs/config.md "Secrets in files of their own").
//
//   node tools/move-secrets.mjs [--dry-run] <config file> [secrets directory]
//
// Only the places of the secrets change, everything else in the file stays,
// also the comments. The output names settings, files and line numbers,
// never a secret. Nothing is written if a secret file exists with another
// content, or if the new config would not give the same values as before.

import fs from "fs";
import os from "os";
import path from "path";
import { isDeepStrictEqual } from "util";
import { EVENT_ID, getScalarValue, parseEvents } from "js-yaml";
import {
  findPlainApiKeys, findPlainSecrets, parseConfig, resolveSecrets, resolveSecretsDirectory, toSecretName
} from "../util/configSecrets.js";

const ALL_RIGHTS = ["monitor", "export", "sync"];

function fail(message) {
  console.error(message);
  process.exit(1);
}

// Every node of the YAML text: { keys, event, keyEvent, firstKey }. keys is
// the way to it, keyEvent the name of the entry, firstKey its first own entry.
function findNodes(text) {
  const nodes = [];
  const open = [];
  for (const event of parseEvents(text, {})) {
    if (event.type === EVENT_ID.POP) {
      open.pop();
      continue;
    }
    const parent = open.at(-1);
    if (parent?.isMapping && !parent.keyEvent) {
      parent.keyEvent = event;
      parent.node.firstKey ??= event;
      continue;
    }
    const node = { keys: [], event, keyEvent: parent?.keyEvent };
    if (parent?.node) node.keys = [...parent.node.keys, parent.isMapping ? scalarText(text, parent.keyEvent) : String(parent.count)];
    if (parent) {
      parent.keyEvent = null;
      parent.count++;
    }
    if (event.type !== EVENT_ID.DOCUMENT) nodes.push(node);
    if ([EVENT_ID.DOCUMENT, EVENT_ID.SEQUENCE, EVENT_ID.MAPPING].includes(event.type)) {
      open.push({ isMapping: event.type === EVENT_ID.MAPPING, node: event.type === EVENT_ID.DOCUMENT ? null : node, count: 0 });
    }
  }
  return nodes;
}

function scalarText(text, event) {
  return event.type === EVENT_ID.SCALAR ? getScalarValue(text, event) : "";
}

// Place of a text in the file, with its quotes
function scalarRange(event) {
  const quoted = event.style === 2 || event.style === 3;
  return { start: event.valueStart - (quoted ? 1 : 0), end: event.valueEnd + (quoted ? 1 : 0) };
}

function sameKeys(a, b) {
  return a.length === b.length && a.every((key, index) => key === b[index]);
}

function uniqueName(wanted, used) {
  let name = wanted;
  for (let n = 2; used.has(name); n++) name = `${wanted}_${n}`;
  used.add(name);
  return name;
}

// Turns one entry of apiKeys into <label>: { key: !secret …, … }
function apiKeyEdits(text, node, label, secretName) {
  const reference = `key: !secret ${secretName}`;
  const edits = [{ ...scalarRange(node.keyEvent), text: label }];
  if (node.event.type === EVENT_ID.SCALAR) {
    const name = JSON.stringify(scalarText(text, node.event));
    edits.push({ ...scalarRange(node.event), text: `{ ${reference}, name: ${name}, allow: [${ALL_RIGHTS.join(", ")}] }` });
    return edits;
  }
  if (!node.firstKey) return null;
  const { start } = scalarRange(node.firstKey);
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  const between = node.event.style === 2 ? ", " : "\n" + text.slice(lineStart, start);
  edits.push({ start, end: start, text: reference + between });
  return edits;
}

// Collects what changes: { edits, secrets: Map name → value, moved, problems }
// used: names of secrets the config refers to already
function planMove(text, settings, used) {
  const nodes = findNodes(text);
  const plan = { edits: [], secrets: new Map(), moved: [], problems: [] };
  const nodeOf = (keys) => nodes.find((node) => sameKeys(node.keys, keys));
  const add = (label, secretName, value, edits) => {
    plan.edits.push(...edits);
    plan.secrets.set(secretName, value);
    plan.moved.push(`${label} -> ${secretName}`);
  };
  for (const { name, keys, secret } of findPlainSecrets(settings)) {
    const node = nodeOf(keys);
    const value = keys.reduce((part, key) => part[key], settings);
    if (typeof value !== "string" || node?.event.type !== EVENT_ID.SCALAR) {
      plan.problems.push(`${name} is no plain text (a number, or used with & and *). Put it in quotes first`);
      continue;
    }
    const secretName = uniqueName(secret, used);
    add(name, secretName, value, [{ ...scalarRange(node.event), text: `!secret ${secretName}` }]);
  }
  planApiKeys(text, settings, { plan, used, nodeOf, add });
  return plan;
}

function planApiKeys(text, settings, { plan, used, nodeOf, add }) {
  const labels = new Set(Object.keys(settings.apiKeys ?? {}));
  for (const { index, keys, name } of findPlainApiKeys(settings)) {
    const entry = settings.apiKeys[keys[1]];
    const title = `apiKeys entry ${index + 1} (${name})`;
    const keyNode = nodeOf([...keys, "key"]);
    if (typeof entry?.key === "string" && keyNode?.event.type === EVENT_ID.SCALAR) {
      const secretName = uniqueName("api_key_" + (toSecretName(name) || "key"), used);
      add(title, secretName, entry.key, [{ ...scalarRange(keyNode.event), text: `!secret ${secretName}` }]);
      continue;
    }
    const node = nodeOf(keys);
    const label = uniqueName(toSecretName(name) || "key", labels);
    const secretName = uniqueName("api_key_" + label, used);
    const edits = node && name !== "" && entry.key === undefined ? apiKeyEdits(text, node, label, secretName) : null;
    if (edits) add(title, secretName, keys[1], edits);
    else plan.problems.push(`apiKeys entry ${index + 1} has a form this script cannot change. Change it by hand`);
  }
}

function applyEdits(text, edits) {
  return edits.toSorted((a, b) => b.start - a.start)
    .reduce((result, edit) => result.slice(0, edit.start) + edit.text + result.slice(edit.end), text);
}

// apiKeys in one form, to compare the old and the new config
function comparable(settings) {
  const result = { ...settings, secrets_directory: undefined };
  if (!settings.apiKeys) return result;
  const entries = Object.entries(settings.apiKeys).map(([name, entry]) => {
    if (typeof entry === "string") return { key: name, name: entry, allow: ALL_RIGHTS };
    return { key: name, ...entry };
  });
  result.apiKeys = entries.sort((a, b) => (String(a.key) < String(b.key) ? -1 : 1));
  return result;
}

function givesSameValues(before, newText, fileName, secrets) {
  let after;
  try {
    after = resolveSecrets(parseConfig(fileName, newText), (name) => (secrets.get(name) ?? name).replace(/[\r\n]+$/, ""));
  } catch {
    return false;
  }
  return after.problems.length === 0 && isDeepStrictEqual(comparable(after.settings), comparable(before));
}

// Lines (comments mostly) that still show a moved secret or look like one
function suspiciousLines(text, secrets) {
  const values = [...secrets.values()].filter((value) => value.length >= 6);
  const looksSecret = /#.*(password|secret|token|api_?key|auth_?key|\/hooks\/|:\/\/[^/\s]*:[^/\s]*@)/i;
  return text.split("\n").flatMap((line, index) => {
    const known = values.some((value) => line.includes(value));
    return known || looksSecret.test(line) ? [index + 1] : [];
  });
}

function checkDirectory(directory, secrets) {
  if (!fs.existsSync(directory)) return;
  if (fs.statSync(directory).mode & 0o077) fail(`${directory} is open to other users, nothing written. First: chmod 700 ${directory}`);
  const other = [...secrets].filter(([name, value]) => {
    const file = path.join(directory, name);
    return fs.existsSync(file) && fs.readFileSync(file, "utf8").replace(/[\r\n]+$/, "") !== value;
  });
  if (other.length > 0) {
    fail(`Files with another content exist in ${directory}, nothing written: ${other.map(([name]) => name).join(", ")}. Use another directory.`);
  }
}

function writeSecrets(directory, secrets) {
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  for (const [name, value] of secrets) {
    const file = path.join(directory, name);
    if (!fs.existsSync(file)) fs.writeFileSync(file, value + "\n", { mode: 0o600, flag: "wx" });
  }
}

// secrets_directory as it stands in the config: ~ instead of the home directory
function directorySetting(directory) {
  const home = os.homedir();
  return JSON.stringify(directory.startsWith(home + path.sep) ? "~" + directory.slice(home.length) : directory);
}

function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const [input, directoryArgument] = args.filter((arg) => arg !== "--dry-run");
  if (!input) fail("Usage: node tools/move-secrets.mjs [--dry-run] <config file> [secrets directory]");
  if (input.endsWith(".json")) fail("Only YAML files can refer to secrets.");
  const text = fs.readFileSync(input, "utf8");
  let settings;
  try {
    settings = parseConfig(input, text);
  } catch (err) {
    fail(`${input}: ${err.message}`);
  }
  const existing = settings.secrets_directory;
  if (existing && directoryArgument) fail("The config has a secrets_directory already, leave out the second argument.");
  if (!existing && !directoryArgument) fail("Name the directory for the secrets, e.g. ~/.osmbc-secrets/production");
  const directory = existing
    ? resolveSecretsDirectory(existing, path.dirname(path.resolve(input)))
    : resolveSecretsDirectory(directoryArgument, process.cwd());

  // secrets moved earlier stay as they are, only their names are needed
  const used = new Set();
  const before = resolveSecrets(settings, (name) => used.add(name) && name).settings;
  const { edits, secrets, moved, problems } = planMove(text, settings, used);
  if (problems.length > 0) fail("Nothing written:\n  " + problems.join("\n  "));
  if (moved.length === 0) return console.info("No secrets in clear text found, nothing to do.");
  if (!existing) {
    const first = scalarRange(findNodes(text)[0].firstKey).start;
    edits.push({ start: first, end: first, text: `secrets_directory: ${directorySetting(directory)}\n` });
  }
  const newText = applyEdits(text, edits);
  if (!givesSameValues(before, newText, input, secrets)) {
    fail("The new config would not give the same values as before, nothing written. Move the secrets by hand.");
  }
  checkDirectory(directory, secrets);

  if (!dryRun) {
    writeSecrets(directory, secrets);
    // written in place: owner, group and mode of the config file stay
    fs.writeFileSync(input, newText);
  }
  console.info(`${dryRun ? "Would move" : "Moved"} to ${directory}:\n  ${moved.join("\n  ")}`);
  const lines = suspiciousLines(newText, secrets);
  if (lines.length > 0) console.info("Look at these lines, a secret may still stand there (e.g. in a comment): " + lines.join(", "));
}

main();
