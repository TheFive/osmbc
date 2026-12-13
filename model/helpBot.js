// Help bot ("fixme"): answers questions about using OSMBC with Claude,
// from the built-in guide and the wiki pages marked `helpbot: true`.
// Saves nothing. The chat page (routes/helpbot.js) uses it now, a
// Mattermost route later.
//
// config.*.yaml:
// HelpBotConfig:
//   apiKey: sk-ant-...         (optional, otherwise ANTHROPIC_API_KEY)
//   model: claude-haiku-5-5    (optional)
//   effort: medium             (optional, low|medium|high|xhigh|max)
//   visibleFor: [TheFive]      (who may use the chat page, see util/visibleFor.js)
//   footer: "-fixme 🤖 …"      (optional, set below every answer)

import Anthropic from "@anthropic-ai/sdk";
import _debug from "debug";
import { BAD_REQUEST, SERVICE_UNAVAILABLE } from "http-status-codes";

import config from "../config.js";
import language from "./language.js";
import { getNavbarBlogs } from "./navbarBlogs.js";
import { getNextActions } from "./blogTransitionScheduler.js";
import { WikiStore, helpBotState, userHasAccess } from "../wiki/wikiStore.js";
import { isVisibleForValue } from "../util/visibleFor.js";
import { logAnswer } from "./helpBotLog.js";
import { DEFAULT_FOOTER, PROMPT_TOKEN_WARNING, cleanAnswer, systemPrompt } from "./helpBotPrompt.js";

const debug = _debug("OSMBC:model:helpBot");

const defaultModel = "claude-haiku-5-5";
const defaultEffort = "medium";

const MAX_QUESTION = 2000;
const MAX_HISTORY = 10;
const MAX_HISTORY_TEXT = 6000;

// price per million tokens: input, output, cache read, cache write (5 min)
const prices = {
  "claude-haiku-5-5": [0.10, 0.50, 0.01, 0.125],
  "claude-sonnet-5-5": [2.00, 10.00, 0.10, 2.50]
};

function botConfig() {
  return config.getValue("HelpBotConfig", { default: {} }) ?? {};
}

let client = null;

function getClient() {
  if (client) return client;
  const options = {};
  if (typeof botConfig().apiKey === "string") options.apiKey = botConfig().apiKey;
  client = new Anthropic(options);
  return client;
}

/**
 * For tests: replaces the Anthropic client by a stub.
 * @param {object} c object with messages.create
 */
function setClient(c) {
  client = c;
}

/**
 * Whether the help bot is configured (HelpBotConfig with an API key, or
 * ANTHROPIC_API_KEY in the environment).
 * @returns {boolean} true if questions can be sent
 */
function active() {
  return typeof botConfig().apiKey === "string" || typeof process.env.ANTHROPIC_API_KEY === "string";
}

/**
 * Whether a user may use the chat page (HelpBotConfig.visibleFor).
 * @param {object} user the logged-in user
 * @returns {boolean} true if configured and visible for the user
 */
function isVisibleFor(user) {
  return active() && isVisibleForValue(botConfig().visibleFor, user);
}

let store = null;

function wikiStore(wikiConfig) {
  if (!store) store = new WikiStore({ directory: wikiConfig.directory, logger: config.logger });
  return store;
}

/**
 * For tests: reads the wiki pages from another store.
 * @param {object|null} s a WikiStore, null for the configured wiki
 */
function setWikiStore(s) {
  store = s;
}

/**
 * The wiki pages the bot reads for this user: pages marked
 * `helpbot: true` (never `access: full` ones), only if the user may read
 * the wiki at all.
 * @param {object} user the user asking
 * @returns {Promise<object[]>} [{ id, url, text }]
 */
async function wikiPagesFor(user) {
  const wikiConfig = config.getWikiConfig();
  if (!wikiConfig || !userHasAccess(wikiConfig.readAccess, user)) return [];
  const s = wikiStore(wikiConfig);
  const marked = (await s.listPages()).filter((p) => helpBotState(p.frontMatter) === "used");
  const base = (config.getValue("url") || "") + config.htmlRoot() + "/wiki/";
  const pages = [];
  for (const p of marked) {
    const page = await s.readPage(p.id);
    if (page) pages.push({ id: p.id, url: base + p.id, text: page.body });
  }
  return pages;
}

function languageState(blog, lang) {
  if (blog["exported" + lang]) return "exported";
  if (blog["close" + lang]) return "closed";
  if (Array.isArray(blog["reviewComment" + lang]) && blog["reviewComment" + lang].length > 0) return "in review";
  return "being edited";
}

const ruleText = {
  edit: "Auto Edit (the issue goes from open to edit, the next issue is created)",
  translate: "Auto Translate (DeepL fills empty texts)",
  reviewStart: "Auto Review Start (review starts for each language whose articles are all written)",
  close: "Auto Close (languages with enough reviews are closed)"
};

function nextActions() {
  return new Promise((resolve, reject) => getNextActions((err, result) => err ? reject(err) : resolve(result)));
}

/**
 * A time as the bot reads it, e.g. "Sun 20 Dec, 12:00".
 * @param {number} ts time in ms
 * @param {string} timezone IANA timezone of the server process
 * @returns {string} weekday, day, month, hour and minute
 */
function formatTime(ts, timezone) {
  return new Date(ts).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: timezone });
}

/**
 * The next automatic steps of this installation, one line each, with the
 * current time, so the bot can say when something will happen.
 * @returns {Promise<string[]>} lines for the <asker> block
 */
async function automaticSteps() {
  const next = await nextActions();
  if (!next.enabled) return ["Automatic steps: switched off on this installation, the team does every step by hand"];
  const lines = ["Now: " + formatTime(Date.now(), next.timezone) + " (" + next.timezone + ")"];
  const off = Object.keys(ruleText).filter((rule) => next.switchedOn && next.switchedOn[rule] === false);
  if (off.length > 0) lines.push("Switched off on this installation (the team does these by hand): " + off.map((rule) => ruleText[rule]).join("; "));
  if (next.actions.length === 0) lines.push("Next automatic steps: none planned");
  if (next.switchedOn && next.switchedOn.close) {
    lines.push("Auto Close needs " + next.minReviews + " review(s) by different people per language");
  }
  for (const action of next.actions) {
    lines.push("Next automatic step: " + (ruleText[action.rule] ?? action.rule) + " for " + action.name + " at " +
      formatTime(action.ts, next.timezone) + windowText(action, next.timezone));
  }
  return lines;
}

// "checked every 15 min until …": a rule acts at every check in its window,
// so a language that gets ready in between is handled at the next check
function windowText(action, timezone) {
  if (!action.untilTs) return "";
  const every = action.everyMinutes ? "every " + action.everyMinutes + " min" : "at every scheduler run";
  return ", checked again " + every + " until " + formatTime(action.untilTs, timezone) +
    " (a language that gets ready in between is handled at the next check, nothing happens after the end)";
}

function openBlogs() {
  return new Promise((resolve, reject) => getNavbarBlogs((err, result) => err ? reject(err) : resolve(result)));
}

/**
 * What the bot knows about the asker: role, languages and the state of the
 * open issues in those languages. Small and fixed, no data tools.
 * @param {object} user the user asking
 * @returns {Promise<string>} the <asker> block
 */
async function askerContext(user) {
  const known = language.getLid();
  const langs = ((typeof user.getLanguages === "function") ? user.getLanguages() : null) ?? [];
  const userLangs = langs.filter((l) => known.includes(l));
  const lines = [
    "Access: " + user.access + ((user.access === "guest") ? " (a guest can only collect links and comment)" : ""),
    "Languages shown to this user: " + (userLangs.length > 0 ? userLangs.join(", ") : "none set")
  ];
  const { open, edit } = await openBlogs();
  for (const blog of [...edit, ...open]) {
    const states = (userLangs.length > 0 ? userLangs : known).map((l) => l + " " + languageState(blog, l));
    lines.push("Issue " + blog.name + " (status " + blog.status + "): " + states.join(", "));
  }
  lines.push(...await automaticSteps());
  return "<asker>\n" + lines.join("\n") + "\n</asker>";
}

function badRequest(message) {
  return Object.assign(new Error(message), { status: BAD_REQUEST });
}

/**
 * Checks a question and the earlier turns of the conversation.
 * @param {*} question the new question
 * @param {*} history earlier turns [{ role: "user"|"assistant", content }]
 * @returns {Error|null} an error with status 400, or null
 */
function checkInput(question, history) {
  if (typeof question !== "string" || question.trim() === "") return badRequest("Please type a question");
  if (question.length > MAX_QUESTION) return badRequest("The question is too long (at most " + MAX_QUESTION + " characters)");
  if (!Array.isArray(history)) return badRequest("Invalid conversation");
  if (history.length > MAX_HISTORY) return badRequest("The conversation is too long, please start a new one");
  for (let i = 0; i < history.length; i++) {
    const turn = history[i];
    const role = (i % 2 === 0) ? "user" : "assistant";
    if (!turn || turn.role !== role || typeof turn.content !== "string" || turn.content.length > MAX_HISTORY_TEXT) {
      return badRequest("Invalid conversation");
    }
  }
  if (history.length % 2 !== 0) return badRequest("Invalid conversation");
  return null;
}

function cost(model, usage) {
  const p = prices[model];
  if (!p || !usage) return null;
  return ((usage.input_tokens ?? 0) * p[0] + (usage.output_tokens ?? 0) * p[1] +
    (usage.cache_read_input_tokens ?? 0) * p[2] + (usage.cache_creation_input_tokens ?? 0) * p[3]) / 1e6;
}

function promptTokens(usage) {
  return (usage.input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0);
}

function logUsage(model, usage) {
  if (!usage) return;
  const dollars = cost(model, usage);
  const tokens = promptTokens(usage);
  config.logger.info("HelpBot: " + model + ", prompt " + tokens + " tokens, answer " + (usage.output_tokens ?? 0) +
    " tokens" + ((dollars === null) ? "" : ", " + dollars.toFixed(4) + " $"));
  if (tokens > PROMPT_TOKEN_WARNING) {
    config.logger.warn("HelpBot: prompt has " + tokens + " tokens, close to the price step at 100k; shorten or unmark wiki pages");
  }
}

function unavailable(message, cause) {
  return Object.assign(new Error(message), { status: SERVICE_UNAVAILABLE, cause: cause });
}

/**
 * Turns an error of the Anthropic API into a message the asker can act
 * on; the original error is logged for the admins.
 * @param {Error} err error thrown by the client
 * @returns {Error} error with status 503 and a readable message
 */
function readableError(err) {
  config.logger.error("HelpBot: Claude API error " + (err.status ?? "") + " " + err.message);
  const text = String(err.message ?? "");
  if (err.status === 401 || err.status === 403) return unavailable("The help bot's API key is not valid. Please tell an admin.", err);
  if (/credit balance/i.test(text)) return unavailable("The help bot's credit is used up. Please tell an admin.", err);
  if (err.status === 429) return unavailable("Too many questions right now. Please try again in a minute.", err);
  if (err.status === 529 || /overloaded/i.test(text)) return unavailable("Claude is overloaded right now. Please try again later.", err);
  if (err.status === undefined) return unavailable("Claude can't be reached right now. Please try again later.", err);
  return unavailable("The help bot could not answer (error " + err.status + "). Please try again later.", err);
}

function answerText(response) {
  if (response.stop_reason === "refusal") return "I can't answer that one. Please ask in Town Square.";
  const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
  if (text === "") throw unavailable("The help bot returned no answer. Please try again.");
  return cleanAnswer(text);
}

/**
 * Asks the help bot one question.
 * @param {object} user the user asking (role, languages go into the prompt)
 * @param {string} question the question, any language
 * @param {object[]} history earlier turns of this conversation,
 *   [{ role: "user", content }, { role: "assistant", content }, …]
 * @param {object} [options] { summaryLanguage }: language code for a short
 *   summary under answers in other languages (Mattermost), default none
 * @returns {Promise<object>} { id, answer, footer, usage, cost } (id for
 *   the feedback, see model/helpBotLog.js); errors
 *   carry status 400 (input) or 503 (Claude not available)
 */
async function ask(user, question, history = [], options = {}) {
  debug("ask");
  const inputError = checkInput(question, history);
  if (inputError) throw inputError;
  if (!active()) throw unavailable("The help bot is not configured. Please tell an admin.");
  const settings = botConfig();
  const model = settings.model ?? defaultModel;
  const pages = await wikiPagesFor(user);
  const system = systemPrompt({ pages: pages, summaryLanguage: options.summaryLanguage, withAsker: true });
  const messages = [
    ...history.map((t) => ({ role: t.role, content: t.content })),
    { role: "user", content: (await askerContext(user)) + "\n\n" + question.trim() }
  ];
  let response;
  try {
    response = await getClient().messages.create({
      model: model,
      max_tokens: 4000,
      output_config: { effort: settings.effort ?? defaultEffort },
      system: system,
      messages: messages
    });
  } catch (err) {
    throw readableError(err);
  }
  logUsage(model, response.usage);
  const text = answerText(response);
  const dollars = cost(model, response.usage);
  const id = logAnswer({
    user: user.OSMUser,
    question: question.trim(),
    answer: text,
    turn: history.length / 2 + 1,
    model: model,
    usage: response.usage,
    cost: dollars,
    wikiPages: pages.map((p) => p.id)
  });
  return { id: id, answer: text, footer: settings.footer ?? DEFAULT_FOOTER, usage: response.usage, cost: dollars };
}

const helpBot = {
  active: active,
  isVisibleFor: isVisibleFor,
  ask: ask,
  fortestonly: {
    setClient: setClient,
    setWikiStore: setWikiStore,
    wikiPagesFor: wikiPagesFor,
    askerContext: askerContext,
    formatTime: formatTime,
    checkInput: checkInput,
    readableError: readableError
  }
};

export default helpBot;
