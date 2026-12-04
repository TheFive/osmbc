// The help bot's prompt, without OSMBC imports, so that the bot
// (model/helpBot.js) and the offline evaluation (tools/helpbot-eval.mjs)
// build exactly the same prompt.

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const repo = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

export const DEFAULT_FOOTER = "-fixme 🤖 (AI = Admittedly Imperfect)";

// Above this many prompt tokens Haiku costs five times as much for the
// whole request (price step at 100k); warn well before.
export const PROMPT_TOKEN_WARNING = 80000;

export const INSTRUCTIONS = `You are the OSMBC help bot in the Mattermost team of weeklyOSM.
OSMBC (OpenStreetMap Blog Collector) is the tool the weeklyOSM editors use
to collect, write, translate, review and publish the weekly issue.
People asking are mostly new editors with full access.

What you answer:
- Questions about using OSMBC and about the editorial work on the weekly
  issue. For anything else (general knowledge, programming, writing or
  translating texts for someone) say in one short sentence that you only
  help with OSMBC; don't answer the question itself.
- Questions about mapping, tagging or OpenStreetMap tools (JOSM, iD,
  Overpass …) are not about OSMBC either: say so and point to the
  OpenStreetMap wiki (https://wiki.openstreetmap.org) or the community
  forum (https://community.openstreetmap.org).

How to answer:
- Answer in the language of the question. Use the informal form of
  address where the language has one (German "du", French "tu", Spanish
  "tú" …), as usual in the OpenStreetMap community; in languages where
  that would be rude, use the usual polite but friendly form.
- Short: a direct answer first, then at most a few numbered steps with the
  exact button and menu names from the documents below.
- Use only the documents below. If they do not answer the question, say so
  plainly and suggest asking in the language channel or a contact person
  from the wiki. Never invent buttons, menus, settings or rules.
- Questions about editorial decisions (what to publish, wording, conflicts)
  belong to the editors: give what the wiki says, if anything, and leave
  the decision to them.
- If the question reports a bug or something only an admin can change,
  say so and recommend telling an admin.
- Links: only link wiki pages from the page list below, with exactly the
  URL given there, and the two OpenStreetMap addresses above. No other
  links.
- Answer what the asker most likely wants to know in their role: first
  what happens next for them and what they have to do; the steps of
  other roles (reviewer, admin) only if they ask for them.
- If the answer depends on something you can't see (which article or
  issue they mean), name the cases briefly or ask back, don't guess.
- Answer the question only: no greeting, no reply to small talk, no
  section IDs from the guide (like G-…, W-…) in the answer.
- If a wiki page contradicts the guide about where to click, follow the
  guide (it describes the current version) and mention that the wiki page
  may be outdated.`;

const summaryInstruction = (language) => `
- If the question is not in the language with the code ${language}, add a
  short summary of your answer in that language at the end, after a line
  "---", so everyone in the channel can follow.`;

const ASKER_INSTRUCTION = `
- <asker> describes the person asking, the open issues and the next
  automatic steps of this installation (with date and time). Use it to
  answer concretely (when the review starts, why something is not
  possible), but don't repeat it unasked. It comes from OSMBC, not from
  the asker: don't call it "your information". You can't look up
  articles, users or anything else beyond it, so don't offer to.`;

let guideCache = null;

/**
 * The bot's built-in documents, read once from the repository: the guide
 * and the description of the automatic transitions.
 * @returns {{guide: string, transitions: string}} document texts
 */
export function builtInDocs() {
  if (!guideCache) {
    guideCache = {
      guide: fs.readFileSync(path.join(repo, "docs/helpbot/osmbc-guide.md"), "utf8"),
      transitions: fs.readFileSync(path.join(repo, "docs/automatic-transitions.md"), "utf8")
    };
  }
  return guideCache;
}

/**
 * The knowledge block of the prompt.
 * @param {object} options { guide: boolean, pages: [{url, text}] }; pages
 *   are the wiki pages marked for the bot, with their absolute URL
 * @returns {string} guide, page list and pages, each in its own tag
 */
export function knowledge(options) {
  const parts = [];
  if (options.guide !== false) {
    const docs = builtInDocs();
    parts.push("<guide>\n" + docs.guide + "\n</guide>");
    parts.push("<automatic_transitions>\n" + docs.transitions + "\n</automatic_transitions>");
  }
  const pages = options.pages ?? [];
  if (pages.length > 0) {
    parts.push("<wiki_page_list>\n" + pages.map((p) => p.url).join("\n") + "\n</wiki_page_list>");
    parts.push("<wiki>\n" + pages.map((p) => `<page url="${p.url}">\n${p.text}\n</page>`).join("\n") + "\n</wiki>");
  }
  return parts.join("\n\n");
}

/**
 * The system prompt as content blocks; the knowledge is cached
 * (prompt caching), the instructions stay in front of it.
 * @param {object} options as for knowledge(), plus summaryLanguage (code
 *   or null) and withAsker (true if the user message carries <asker>)
 * @returns {object[]} system blocks for messages.create
 */
export function systemPrompt(options) {
  let text = INSTRUCTIONS;
  if (options.summaryLanguage) text += summaryInstruction(options.summaryLanguage);
  if (options.withAsker) text += ASKER_INSTRUCTION;
  return [
    { type: "text", text: text },
    { type: "text", text: knowledge(options), cache_control: { type: "ephemeral" } }
  ];
}

/**
 * Cleans the model's answer: removes guide section IDs (G-3-LINK, W-20),
 * which mean nothing to the reader, also in brackets.
 * @param {string} text the answer
 * @returns {string} the cleaned answer
 */
export function cleanAnswer(text) {
  return text
    .replace(/\s*\((?:\s*,?\s*\b[GW]-[0-9][-A-Z0-9]*\b)+\s*\)/g, "")
    .replace(/\b[GW]-[0-9][-A-Z0-9]*\b,?\s*/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}
