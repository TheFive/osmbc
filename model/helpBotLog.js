// Protocol of the help bot for the field test: every answer and every
// feedback as one JSON line in a monthly file `helpbot-YYYY-MM.jsonl` in
// HelpBotConfig.logDirectory. Only people with access to the server read
// it (no page in OSMBC); they copy it for an evaluation. Nothing is logged
// without logDirectory. Old files are deleted by the operator.

import fs from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { BAD_REQUEST } from "http-status-codes";

import config from "../config.js";

export const FEEDBACK_REASONS = ["wrong", "missed the question", "too long", "something missing", "outdated"];
const MAX_COMMENT = 1000;

let directoryOverride;
let warned = false;

/**
 * The directory of the protocol, or null if logging is off or the
 * directory is not usable (logged once).
 * @returns {string|null} absolute directory
 */
export function logDirectory() {
  const dir = (directoryOverride !== undefined) ? directoryOverride : (config.getValue("HelpBotConfig", { default: {} }) ?? {}).logDirectory;
  if (!dir) return null;
  if (!path.isAbsolute(dir) || !fs.existsSync(dir)) {
    if (!warned) config.logger.error("HelpBot: logDirectory " + dir + " is not an existing absolute directory, nothing is logged");
    warned = true;
    return null;
  }
  return dir;
}

/**
 * For tests: log into another directory (null = off, undefined = config).
 * @param {string|null|undefined} dir directory
 */
export function setLogDirectory(dir) {
  directoryOverride = dir;
  warned = false;
}

/**
 * Whether answers and feedback are stored (the page tells the user).
 * @returns {boolean} true if a usable logDirectory is configured
 */
export function isLogging() {
  return logDirectory() !== null;
}

function append(entry) {
  const dir = logDirectory();
  if (!dir) return;
  const file = path.join(dir, "helpbot-" + entry.ts.substring(0, 7) + ".jsonl");
  try {
    fs.appendFileSync(file, JSON.stringify(entry) + "\n", { encoding: "utf8", mode: 0o600 });
  } catch (err) {
    config.logger.error("HelpBot: could not write the protocol: " + err.message);
  }
}

/**
 * Logs one answer.
 * @param {object} entry { user, question, answer, model, usage, cost,
 *   turn, wikiPages }
 * @returns {string} the id of the answer, for the feedback
 */
export function logAnswer(entry) {
  const id = randomUUID();
  append(Object.assign({ type: "answer", id: id, ts: new Date().toISOString() }, entry));
  return id;
}

function badRequest(message) {
  return Object.assign(new Error(message), { status: BAD_REQUEST });
}

/**
 * Checks and logs the feedback of a user on one answer. A later feedback
 * on the same answer replaces the earlier one in the evaluation.
 * @param {string} user OSM user name
 * @param {object} data { id, rating: "up"|"down", reasons: [], comment }
 * @param {string[]} ownAnswers ids of the answers this user got (session)
 * @returns {Error|null} error with status 400, or null when logged
 */
export function logFeedback(user, data, ownAnswers) {
  if (!data || typeof data.id !== "string" || !Array.isArray(ownAnswers) || !ownAnswers.includes(data.id)) {
    return badRequest("Unknown answer");
  }
  if (data.rating !== "up" && data.rating !== "down") return badRequest("Rating must be up or down");
  const reasons = data.reasons ?? [];
  if (!Array.isArray(reasons) || reasons.some((r) => !FEEDBACK_REASONS.includes(r))) return badRequest("Unknown reason");
  const comment = data.comment ?? "";
  if (typeof comment !== "string" || comment.length > MAX_COMMENT) return badRequest("Comment too long (at most " + MAX_COMMENT + " characters)");
  append({ type: "feedback", id: data.id, ts: new Date().toISOString(), user: user, rating: data.rating, reasons: reasons, comment: comment.trim() });
  return null;
}
