// Language state of an issue for the help bot: per language whether it is
// being edited, in review, closed or exported, since when and by whom, how
// many reviews it has and what blocks its close. So the bot can explain a
// concrete event ("why was DE closed at 12:30?"), not only the rule.
//
// Names of persons never go into the prompt (they would reach Anthropic
// with every question): a person is "an editor", only the names of the
// automatic steps (autoclose-review, …) are shown.

import blogModule from "./blog.js";
import logModule from "./logModule.js";
import { openCorrectionOf } from "./blogCorrection.js";
import { automaticUserNames } from "./blogTransitionScheduler.js";

const REVIEW_MARKERS = ["startreview", "reviewing..."];

function findBlog(name) {
  return blogModule.findOne({ name: name });
}

function findCloseChanges(blog) {
  return logModule.find({ table: "blog", oid: blog.id }).then((changes) =>
    (changes || []).filter((change) => typeof change.property === "string" && change.property.startsWith("close")));
}

function closeProblems(blog, langs, actor) {
  if (blog.status !== "edit") return Promise.resolve({});
  return new Promise((resolve, reject) => blog.getCloseProblemsAll(langs, actor, (err, problems) => err ? reject(err) : resolve(problems)));
}

// the last change that set close<lang> to closed (true)
function lastClose(changes, lang) {
  let last = null;
  for (const change of changes) {
    if (change.property !== "close" + lang || !(change.to === true || change.to === "true")) continue;
    if (!last || new Date(change.timestamp) > new Date(last.timestamp)) last = change;
  }
  return last;
}

function reviewParts(blog, lang, ctx) {
  const entries = blog["reviewComment" + lang];
  if (!Array.isArray(entries) || entries.length === 0) return [];
  const parts = [];
  const started = entries.find((entry) => entry.text === "startreview");
  if (started) parts.push("review started" + (started.timestamp ? " " + ctx.time(started.timestamp) : "") + " by " + ctx.who(started.user));
  const reviews = entries.filter((entry) => !REVIEW_MARKERS.includes(entry.text));
  if (reviews.length > 0) {
    const count = blog.getClosedReviewCount(lang);
    const times = reviews.filter((entry) => entry.timestamp).map((entry) => ctx.time(entry.timestamp));
    parts.push(count + " review(s) by different people" + (times.length > 0 ? " (" + times.join(", ") + ")" : ""));
  }
  if (entries.some((entry) => entry.text === "reviewing...")) parts.push("a personal review is running");
  return parts;
}

function languageLine(blog, lang, ctx) {
  const parts = [];
  if (blog["exported" + lang]) parts.push("exported");
  if (openCorrectionOf(blog, lang)) parts.push("reopened for a correction (closed by hand only)");
  if (blog["close" + lang]) {
    const close = lastClose(ctx.closeChanges, lang);
    parts.push("closed" + (close ? " " + ctx.time(close.timestamp) + " by " + ctx.who(close.user) : ""));
  } else if (!blog["exported" + lang]) {
    parts.push("not closed");
  }
  parts.push(...reviewParts(blog, lang, ctx));
  const problems = ctx.problems[lang] || [];
  if (problems.length > 0) parts.push("close blocked: " + problems.join(" "));
  return "  " + lang + ": " + parts.join("; ");
}

/**
 * Lines about one open or edit issue for the help bot's <asker> block:
 * a heading line and one line per language with state, close time and
 * actor, review times and count, and (issue in edit) what blocks the close.
 * Persons are shown as "an editor", automatic steps by their name.
 * @param {string} blogName e.g. "WN855"
 * @param {string[]} langs languages to describe
 * @param {function(number|string): string} time formats a time for the bot
 * @returns {Promise<string[]>} lines, empty if the issue no longer exists
 */
export async function issueStateLines(blogName, langs, time) {
  const blog = await findBlog(blogName);
  if (!blog) return [];
  const automatic = automaticUserNames();
  const ctx = {
    time: time,
    who: (name) => automatic.includes(name) ? name + " (automatic)" : "an editor",
    closeChanges: await findCloseChanges(blog),
    problems: await closeProblems(blog, langs, { OSMUser: "helpbot" })
  };
  return ["Issue " + blog.name + " (status " + blog.status + "):"].concat(langs.map((lang) => languageLine(blog, lang, ctx)));
}
