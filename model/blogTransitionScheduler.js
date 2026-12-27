import { eachSeries, series } from "async";
import { scheduleJob } from "node-schedule";

import config from "../config.js";
import language from "./language.js";
import blogModule from "./blog.js";
import translationRuns from "./translationRuns.js";
import translator from "./translator.js";
import { normaliseWeeklyTime, nextWeeklyTimeAtOrAfter } from "../util/weeklyTime.js";
import { openCorrectionOf } from "./blogCorrection.js";
import { parseAutoBlogClose, ignoredUsersForActivity, runAutoBlogCloseRule, previewAutoBlogClose, resetAutoBlogClose } from "./autoBlogClose.js";
import _debug from "debug";

const debug = _debug("OSMBC:model:blogTransitionScheduler");

let _transitionJob = null;
let _transitionSweepRunning = 0;
const _warnedOnce = new Set();
// rule + blog id -> last recheck slot that ran, so a slot runs only once
// although the sweep runs every minute. Lost on restart: then the current
// slot runs once more, which is harmless because every rule action is
// idempotent (language already closed / review already started).
const _lastSlot = new Map();

// the sweep runs every minute, so a configuration problem is logged only once
function warnOnce(message) {
  if (_warnedOnce.has(message)) return;
  _warnedOnce.add(message);
  config.logger.warn(message);
}

function parseBoolean(value, fallback) {
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return fallback;
}

function parseNumber(value, fallback) {
  const parsed = Number(value);
  if (Number.isFinite(parsed)) return parsed;
  return fallback;
}

function parseActor(value, fallback) {
  if (typeof value === "string" && value.trim() !== "") return value.trim();
  return fallback;
}

function parseStatusFilter(value) {
  if (!Array.isArray(value) || value.length === 0) return ["edit"];
  return value;
}

// recheck: { everyMinutes, until }, until is a weekday/time or (only for
// rules running before the close) the string "AutoLanguageClose".
// Returns null (rule runs only once at its due time) if it is missing or invalid.
function normaliseRecheck(raw, ruleName, allowCloseRule) {
  if (raw === undefined || raw === null) return null;
  const prefix = "Transition." + ruleName + ".recheck: ";
  const everyMinutes = parseNumber(raw.everyMinutes, NaN);
  if (!(everyMinutes >= 1)) {
    warnOnce(prefix + "everyMinutes must be a number >= 1, recheck ignored");
    return null;
  }
  if (allowCloseRule && raw.until === "AutoLanguageClose") {
    return { everyMinutes: everyMinutes, everyMs: everyMinutes * 60 * 1000, untilClose: true };
  }
  const untilAt = normaliseWeeklyTime(raw.until, true);
  if (!untilAt) {
    warnOnce(prefix + "until missing or invalid, recheck ignored");
    return null;
  }
  return { everyMinutes: everyMinutes, everyMs: everyMinutes * 60 * 1000, untilAt: untilAt };
}

function normaliseLanguageList(languagesConfig) {
  const configuredLanguages = language.getLid();
  if (languagesConfig === "ALL" || typeof languagesConfig === "undefined" || languagesConfig === null) {
    return configuredLanguages;
  }
  if (!Array.isArray(languagesConfig)) {
    return configuredLanguages;
  }
  const filtered = languagesConfig
    .map((lang) => String(lang).trim())
    .filter((lang) => configuredLanguages.indexOf(lang) >= 0);
  if (filtered.length === 0) return configuredLanguages;
  return filtered;
}

function parseAutoLanguageClose(raw) {
  raw = raw || {};
  return {
    enabled: parseBoolean(raw.enabled, false),
    delayDays: parseNumber(raw.delayDays, 3),
    minReviews: parseNumber(raw.minReviews, 2),
    blogStatusFilter: parseStatusFilter(raw.blogStatusFilter),
    onlyIfNotExported: parseBoolean(raw.onlyIfNotExported, true),
    languages: normaliseLanguageList(raw.languages),
    closeAt: normaliseWeeklyTime(raw.closeAt),
    recheck: normaliseRecheck(raw.recheck, "AutoLanguageClose", false),
    actorUser: parseActor(raw.actorUser, "autoclose-review")
  };
}

function parseAutoTranslate(raw) {
  raw = raw || {};
  // no default for the source language, it has to be one of the configured languages
  let sourceLanguage = null;
  if (typeof raw.sourceLanguage === "string") {
    const candidate = raw.sourceLanguage.trim().toUpperCase();
    if (language.getLid().indexOf(candidate) >= 0) sourceLanguage = candidate;
  }
  return {
    enabled: parseBoolean(raw.enabled, false),
    sourceLanguage: sourceLanguage,
    service: parseActor(raw.service, "deeplPro"),
    languages: normaliseLanguageList(raw.languages).filter((lang) => lang !== sourceLanguage),
    previousBlogs: parseNumber(raw.previousBlogs, 2),
    blogStatusFilter: parseStatusFilter(raw.blogStatusFilter),
    delayDays: parseNumber(raw.delayDays, 3),
    translateAt: normaliseWeeklyTime(raw.translateAt),
    actorUser: parseActor(raw.actorUser, "autotranslate")
  };
}

function parseAutoReviewStart(raw, closeConfig) {
  raw = raw || {};
  const enabled = parseBoolean(raw.enabled, false);
  let recheck = normaliseRecheck(raw.recheck, "AutoReviewStart", true);
  if (enabled && recheck && recheck.untilClose && closeConfig.enabled !== true) {
    warnOnce("Transition.AutoReviewStart.recheck: until AutoLanguageClose, but AutoLanguageClose is off, recheck ignored");
    recheck = null;
  }
  return {
    enabled: enabled,
    languages: normaliseLanguageList(raw.languages),
    blogStatusFilter: parseStatusFilter(raw.blogStatusFilter),
    delayDays: parseNumber(raw.delayDays, 3),
    reviewStartAt: normaliseWeeklyTime(raw.reviewStartAt),
    recheck: recheck,
    acceptAutoTranslated: parseBoolean(raw.acceptAutoTranslated, true),
    actorUser: parseActor(raw.actorUser, "autoreview-start")
  };
}

function getTransitionConfig() {
  const raw = config.getValue("Transition", { default: {} }) || {};
  const rawAutoEditMode = raw.AutoEditMode || {};
  const autoLanguageClose = parseAutoLanguageClose(raw.AutoLanguageClose);

  return {
    enabled: parseBoolean(raw.enabled, true),
    scheduleCron: raw.scheduleCron || "*/1 * * * *",
    runOnStart: parseBoolean(raw.runOnStart, true),
    autoEditMode: {
      enabled: parseBoolean(rawAutoEditMode.enabled, true)
    },
    autoLanguageClose: autoLanguageClose,
    autoTranslate: parseAutoTranslate(raw.AutoTranslate),
    autoReviewStart: parseAutoReviewStart(raw.AutoReviewStart, autoLanguageClose),
    autoBlogClose: parseAutoBlogClose(raw.AutoBlogClose)
  };
}

/**
 * Names under which the automatic steps, translation services and
 * migrations write changes, i.e. no person (actorUser of every rule
 * included, so a renamed actor counts too).
 * @returns {string[]} OSMUser names
 */
export function automaticUserNames() {
  return activityIgnoredUsers(getTransitionConfig());
}

// changes by these users are no sign of a working language team
function activityIgnoredUsers(transitionConfig) {
  return ignoredUsersForActivity([
    transitionConfig.autoTranslate.actorUser,
    transitionConfig.autoReviewStart.actorUser,
    transitionConfig.autoLanguageClose.actorUser,
    transitionConfig.autoBlogClose.actorUser
  ]);
}

const RULE_WINDOW_MS = 1 * 60 * 60 * 1000;

// time from which a rule acts on a blog, null if the blog has no usable endDate
function ruleDueTs(blog, delayDays, at) {
  if (!blog || !blog.endDate) return null;
  const endDateTs = new Date(blog.endDate).getTime();
  if (Number.isNaN(endDateTs)) return null;
  if (at) return nextWeeklyTimeAtOrAfter(endDateTs, at);
  return endDateTs + (delayDays * 24 * 60 * 60 * 1000);
}

// rules act only within one hour after the due time, so they run once without a marker
function isInRuleWindow(dueTs, now) {
  return dueTs !== null && now >= dueTs && now <= dueTs + RULE_WINDOW_MS;
}

// timing of a rule for one blog: due time, and with a recheck its end and slot length.
// A recheck that would end at or before the due time is ignored.
function ruleTiming(blog, ruleConfig, at, closeConfig) {
  const timing = { dueTs: ruleDueTs(blog, ruleConfig.delayDays, at), recheck: null, untilTs: null };
  const recheck = ruleConfig.recheck;
  if (timing.dueTs === null || !recheck) return timing;
  const untilTs = recheck.untilClose
    ? ruleDueTs(blog, closeConfig.delayDays, closeConfig.closeAt)
    : nextWeeklyTimeAtOrAfter(timing.dueTs, recheck.untilAt);
  if (untilTs === null || untilTs <= timing.dueTs) return timing;
  timing.recheck = recheck;
  timing.untilTs = untilTs;
  return timing;
}

// index of the recheck slot "now" falls in (slot 0 starts at the due time),
// null before the due time and from the end of the recheck on
function recheckSlot(timing, now) {
  if (now < timing.dueTs || now >= timing.untilTs) return null;
  return Math.floor((now - timing.dueTs) / timing.recheck.everyMs);
}

// true if a rule should act on a blog in this sweep.
// Without a recheck: every sweep within one hour after the due time.
// With a recheck: once per slot from the due time until its end.
function shouldRun(ruleName, blog, timing, now) {
  if (timing.dueTs === null) return false;
  if (!timing.recheck) return isInRuleWindow(timing.dueTs, now);
  const slot = recheckSlot(timing, now);
  if (slot === null) return false;
  const key = ruleName + ":" + blog.id;
  if (_lastSlot.get(key) === slot) return false;
  _lastSlot.set(key, slot);
  return true;
}

// true if the preview should still show the blog for this rule
function isUpcoming(timing, now) {
  if (timing.dueTs === null) return false;
  if (timing.recheck) return now < timing.untilTs;
  return now <= timing.dueTs + RULE_WINDOW_MS;
}

// minutes between two sweeps for the simple schedules "* * * * *" and
// "*/N * * * *", null for any other scheduleCron
function sweepMinutes(scheduleCron) {
  const fields = String(scheduleCron).trim().split(/\s+/);
  if (fields.length !== 5 || fields.slice(1).some((field) => field !== "*")) return null;
  if (fields[0] === "*") return 1;
  const match = /^\*\/(\d+)$/.exec(fields[0]);
  return match ? Number(match[1]) : null;
}

// time window in which a rule acts on a blog: from the due time until
// untilTs, checked every everyMinutes. Without a recheck that is every sweep
// within one hour (everyMinutes null if scheduleCron is no simple interval).
function ruleWindow(timing, scheduleCron) {
  if (timing.recheck) return { untilTs: timing.untilTs, everyMinutes: timing.recheck.everyMinutes };
  return { untilTs: timing.dueTs + RULE_WINDOW_MS, everyMinutes: sweepMinutes(scheduleCron) };
}

// preview fields of the window: its end, how often it checks and, with a
// recheck, the next slot start (null if no slot is left)
function windowPreview(timing, now, scheduleCron) {
  const window = ruleWindow(timing, scheduleCron);
  if (!timing.recheck) return window;
  let nextTs = timing.dueTs;
  if (now >= timing.dueTs) {
    nextTs = timing.dueTs + (Math.floor((now - timing.dueTs) / timing.recheck.everyMs) + 1) * timing.recheck.everyMs;
  }
  window.nextTs = (nextTs < timing.untilTs) ? nextTs : null;
  return window;
}

// close problems (blog.getCloseProblemsAll) of every language still open,
// as { lang: [message, ...] }
function closeProblemsOf(blog, ruleConfig, user, callback) {
  blog.getCloseProblemsAll(ruleConfig.languages, user, callback);
}

// a language with close problems (articles not written, broken anchors) is
// never closed (#1137, #1130; closeLanguage refuses it too); a language
// reopened for a correction is closed by hand only (model/blogCorrection.js)
function planLanguageClose(blog, ruleConfig, problems) {
  const plan = { close: [], waiting: [], blocked: [], done: [], correction: [] };
  ruleConfig.languages.forEach(function(lang) {
    if (blog["close" + lang] === true) return plan.done.push(lang);
    if (openCorrectionOf(blog, lang)) return plan.correction.push(lang);
    if (ruleConfig.onlyIfNotExported && blog["exported" + lang] === true) return plan.done.push(lang);
    const reviews = blog.getClosedReviewCount(lang);
    const langProblems = problems[lang] || [];
    if (langProblems.length > 0) return plan.blocked.push({ lang: lang, reviews: reviews, problems: langProblems });
    if (reviews < ruleConfig.minReviews) return plan.waiting.push({ lang: lang, reviews: reviews });
    plan.close.push(lang);
  });
  return plan;
}

// translate only languages with an active team, that closed one of the previous blogs,
// and only once per blog and language (marker autoTranslated)
function planTranslate(blog, previousBlogs, ruleConfig) {
  const plan = { translate: [], inactive: [], translated: [], done: [] };
  ruleConfig.languages.forEach(function(lang) {
    if (blog.autoTranslated && blog.autoTranslated[lang]) return plan.translated.push(lang);
    if (!blog.isEditable(lang)) return plan.done.push(lang);
    if (previousBlogs.some((previous) => previous["close" + lang] === true)) return plan.translate.push(lang);
    plan.inactive.push(lang);
  });
  return plan;
}

// start the review of a language when every article is written: it has a text
// or "no translation" (--unpublished-- articles do not count). A machine
// translation counts as written unless acceptAutoTranslated is false. A
// language with only "no translation" articles has no active team and waits.
// Needs blog.calculateDerived to have run.
function planReviewStart(blog, ruleConfig) {
  const plan = { start: [], waiting: [], done: [] };
  ruleConfig.languages.forEach(function(lang) {
    if (!blog.isEditable(lang) || blog.isReviewStarted(lang)) return plan.done.push(lang);
    const unedited = blog.getUnEdited(lang);
    const autoTranslated = ruleConfig.acceptAutoTranslated ? 0 : blog.getAutoTranslate(lang);
    const written = blog.getWritten(lang);
    if (unedited > 0 || autoTranslated > 0 || written === 0) {
      return plan.waiting.push({ lang: lang, unedited: unedited, autoTranslated: autoTranslated, written: written });
    }
    plan.start.push(lang);
  });
  return plan;
}

function autoTranslateProblem(ruleConfig) {
  if (!ruleConfig.sourceLanguage) {
    return "Transition.AutoTranslate: sourceLanguage missing or not a configured language, rule skipped";
  }
  const service = translator[ruleConfig.service];
  if (!service || typeof service.active !== "function" || !service.active()) {
    return "Transition.AutoTranslate: translation service " + ruleConfig.service + " not available, rule skipped";
  }
  return null;
}

function findBlogsWithStatus(statusList, callback) {
  blogModule.find({ status: "IN(" + statusList.join(",") + ")" }, { column: "endDate", desc: false }, function(err, blogs) {
    if (err) return callback(err);
    callback(null, blogs || []);
  });
}

function runLanguageAutoCloseRule(callback) {
  const transitionConfig = getTransitionConfig();
  const ruleConfig = transitionConfig.autoLanguageClose;

  if (ruleConfig.enabled !== true) return callback();

  const now = Date.now();

  findBlogsWithStatus(ruleConfig.blogStatusFilter, function(err, blogs) {
    if (err) return callback(err);

    eachSeries(blogs, function(blog, cbBlog) {
      const timing = ruleTiming(blog, ruleConfig, ruleConfig.closeAt);
      if (!shouldRun("AutoLanguageClose", blog, timing, now)) return cbBlog();

      const actor = { OSMUser: ruleConfig.actorUser };
      closeProblemsOf(blog, ruleConfig, actor, function(err, problems) {
        if (err) return cbBlog(err);
        const plan = planLanguageClose(blog, ruleConfig, problems);
        eachSeries(plan.close, function(lang, cbLanguage) {
          debug("Auto close language %s for blog %s", lang, blog.name);
          blog.closeLanguage(lang, actor, function(err) {
            // a problem in one language should not stop the others
            if (err) config.logger.error(err);
            cbLanguage();
          });
        }, function(err) {
          if (err) return cbBlog(err);
          // tell the team once why its reviewed language stays open (#1130)
          const reviewed = plan.blocked.filter((entry) => entry.reviews >= ruleConfig.minReviews);
          eachSeries(reviewed, function(entry, cbLanguage) {
            blog.reportCloseBlocked(actor, entry.lang, entry.problems, function(err) {
              if (err) config.logger.error(err);
              cbLanguage();
            });
          }, cbBlog);
        });
      });
    }, callback);
  });
}

function runAutoReviewStartRule(callback) {
  const transitionConfig = getTransitionConfig();
  const ruleConfig = transitionConfig.autoReviewStart;

  if (ruleConfig.enabled !== true) return callback();

  const now = Date.now();
  const actor = { OSMUser: ruleConfig.actorUser };

  findBlogsWithStatus(ruleConfig.blogStatusFilter, function(err, blogs) {
    if (err) return callback(err);

    eachSeries(blogs, function(blog, cbBlog) {
      const timing = ruleTiming(blog, ruleConfig, ruleConfig.reviewStartAt, transitionConfig.autoLanguageClose);
      if (!shouldRun("AutoReviewStart", blog, timing, now)) return cbBlog();

      blog.calculateDerived(actor, function(err) {
        if (err) return cbBlog(err);
        eachSeries(planReviewStart(blog, ruleConfig).start, function(lang, cbLanguage) {
          debug("Auto review start language %s for blog %s", lang, blog.name);
          blog.startReview(lang, actor, function(err) {
            // a problem in one language should not stop the others
            if (err) config.logger.error(err);
            cbLanguage();
          });
        }, cbBlog);
      });
    }, callback);
  });
}

function runAutoTranslateRule(callback) {
  const transitionConfig = getTransitionConfig();
  const ruleConfig = transitionConfig.autoTranslate;

  if (ruleConfig.enabled !== true) return callback();
  const problem = autoTranslateProblem(ruleConfig);
  if (problem) {
    warnOnce(problem);
    return callback();
  }

  const now = Date.now();

  findBlogsWithStatus(ruleConfig.blogStatusFilter, function(err, blogs) {
    if (err) return callback(err);

    eachSeries(blogs, function(blog, cbBlog) {
      if (!isInRuleWindow(ruleDueTs(blog, ruleConfig.delayDays, ruleConfig.translateAt), now)) return cbBlog();

      blogModule.findPreviousBlogs(blog, ruleConfig.previousBlogs, function(err, previousBlogs) {
        if (err) return cbBlog(err);

        eachSeries(planTranslate(blog, previousBlogs, ruleConfig).translate, function(lang, cbLanguage) {
          debug("Auto translate language %s for blog %s", lang, blog.name);
          const actor = { OSMUser: ruleConfig.actorUser };
          const job = { fromLang: ruleConfig.sourceLanguage, toLang: lang, service: ruleConfig.service };
          translationRuns.runAndWait(blog, actor, job, function(err) {
            // a problem in one language should not stop the others
            if (err) {
              config.logger.error(err);
              return cbLanguage();
            }
            // the sweep runs every minute within the window, translate only once
            blog.markAsAutoTranslated(actor, lang, function(err) {
              if (err) config.logger.error(err);
              cbLanguage();
            });
          });
        }, cbBlog);
      });
    }, callback);
  });
}

function byTs(a, b) { return a.ts - b.ts; }

// preview helper: open blogs will be in status edit when a later rule is due
function isPreviewCandidate(blog, statusFilter, autoEditEnabled) {
  if (statusFilter.indexOf(blog.status) >= 0) return true;
  return blog.status === "open" && autoEditEnabled && statusFilter.indexOf("edit") >= 0;
}

function previewAutoEdit(blogs, enabled, now) {
  const result = { enabled: enabled, blogs: [] };
  if (!enabled) return result;
  blogs.forEach(function(blog) {
    if (blog.status !== "open") return;
    const ts = ruleDueTs(blog, 0, null);
    if (ts === null) return;
    // the new blog follows the blog with the highest number, normally this open one
    const newBlogEndTs = new Date(blogModule.calculateNewBlogDates(ts).endDate).getTime();
    result.blogs.push({ name: blog.name, ts: ts, overdue: ts < now, newBlogEndTs: newBlogEndTs });
  });
  result.blogs.sort(byTs);
  return result;
}

function previewLanguageClose(blogs, transitionConfig, now, callback) {
  const closeConfig = transitionConfig.autoLanguageClose;
  const result = { enabled: closeConfig.enabled === true, minReviews: closeConfig.minReviews, blogs: [] };
  if (!result.enabled) return callback(null, result);
  const actor = { OSMUser: closeConfig.actorUser };
  eachSeries(blogs, function(blog, cbBlog) {
    if (!isPreviewCandidate(blog, closeConfig.blogStatusFilter, transitionConfig.autoEditMode.enabled === true)) return cbBlog();
    const timing = ruleTiming(blog, closeConfig, closeConfig.closeAt);
    if (!isUpcoming(timing, now)) return cbBlog();
    closeProblemsOf(blog, closeConfig, actor, function(err, problems) {
      if (err) return cbBlog(err);
      result.blogs.push(Object.assign({ name: blog.name, ts: timing.dueTs }, windowPreview(timing, now, transitionConfig.scheduleCron), planLanguageClose(blog, closeConfig, problems)));
      cbBlog();
    });
  }, function(err) {
    if (err) return callback(err);
    result.blogs.sort(byTs);
    callback(null, result);
  });
}

function previewAutoTranslate(blogs, transitionConfig, now, callback) {
  const translateConfig = transitionConfig.autoTranslate;
  const result = {
    enabled: translateConfig.enabled === true,
    sourceLanguage: translateConfig.sourceLanguage,
    previousBlogs: translateConfig.previousBlogs,
    blogs: []
  };
  if (!result.enabled) return callback(null, result);
  result.problem = autoTranslateProblem(translateConfig);
  if (result.problem) return callback(null, result);

  eachSeries(blogs, function(blog, cbBlog) {
    if (!isPreviewCandidate(blog, translateConfig.blogStatusFilter, transitionConfig.autoEditMode.enabled === true)) return cbBlog();
    const ts = ruleDueTs(blog, translateConfig.delayDays, translateConfig.translateAt);
    if (ts === null || now > ts + RULE_WINDOW_MS) return cbBlog();
    blogModule.findPreviousBlogs(blog, translateConfig.previousBlogs, function(err, previousBlogs) {
      if (err) return cbBlog(err);
      result.blogs.push(Object.assign({ name: blog.name, ts: ts }, planTranslate(blog, previousBlogs, translateConfig)));
      cbBlog();
    });
  }, function(err) {
    if (err) return callback(err);
    result.blogs.sort(byTs);
    callback(null, result);
  });
}

function previewAutoReviewStart(blogs, transitionConfig, now, callback) {
  const reviewConfig = transitionConfig.autoReviewStart;
  const result = {
    enabled: reviewConfig.enabled === true,
    acceptAutoTranslated: reviewConfig.acceptAutoTranslated,
    blogs: []
  };
  if (!result.enabled) return callback(null, result);
  const actor = { OSMUser: reviewConfig.actorUser };

  eachSeries(blogs, function(blog, cbBlog) {
    if (!isPreviewCandidate(blog, reviewConfig.blogStatusFilter, transitionConfig.autoEditMode.enabled === true)) return cbBlog();
    const timing = ruleTiming(blog, reviewConfig, reviewConfig.reviewStartAt, transitionConfig.autoLanguageClose);
    if (!isUpcoming(timing, now)) return cbBlog();
    blog.calculateDerived(actor, function(err) {
      if (err) return cbBlog(err);
      result.blogs.push(Object.assign({ name: blog.name, ts: timing.dueTs }, windowPreview(timing, now, transitionConfig.scheduleCron), planReviewStart(blog, reviewConfig)));
      cbBlog();
    });
  }, function(err) {
    if (err) return callback(err);
    result.blogs.sort(byTs);
    callback(null, result);
  });
}

/**
 * Whether Auto Language Close is switched on and already due for a blog, so
 * the blog page can tell the editors why a reviewed language stays open.
 * @param {object} blog blog with endDate
 * @returns {{due: boolean, minReviews: number}} due false if the rule is off
 *   or its time has not come yet
 */
export function getLanguageCloseState(blog) {
  const transitionConfig = getTransitionConfig();
  const closeConfig = transitionConfig.autoLanguageClose;
  const result = { due: false, minReviews: closeConfig.minReviews };
  if (transitionConfig.enabled !== true || closeConfig.enabled !== true) return result;
  const dueTs = ruleDueTs(blog, closeConfig.delayDays, closeConfig.closeAt);
  result.due = dueTs !== null && Date.now() >= dueTs;
  return result;
}

// timing of a rule that also tells its window (ruleWindow) to getNextActions
function withWindow(timing, scheduleCron) {
  if (timing.dueTs === null) return timing;
  return Object.assign({ window: ruleWindow(timing, scheduleCron) }, timing);
}

// first blog of a rule whose action is still to come (until the end of its
// window); the action carries the window if the timing has one (withWindow)
function nextOfRule(rule, blogs, isCandidate, timingOf, now) {
  let next = null;
  blogs.forEach(function(blog) {
    if (!isCandidate(blog)) return;
    const timing = timingOf(blog);
    if (!isUpcoming(timing, now)) return;
    if (next && timing.dueTs >= next.ts) return;
    next = { rule: rule, name: blog.name, ts: timing.dueTs };
    if (timing.window) Object.assign(next, timing.window);
  });
  return next;
}

/**
 * Short form of getUpcomingActions for the start page: per rule only the
 * next blog and its due time, no languages. Needs one blog query and no
 * article, so it is cheap enough for every start page view. Auto Blog Close
 * has no due time and is left out, Auto Translate also when its config has a
 * problem (the admin page shows it).
 * @param {function(Error|null, object=)} callback gets `{ enabled, timezone,
 *   actions, switchedOn, minReviews }`, actions sorted by time, each
 *   `{ rule, name, ts }` with rule one of `edit`, `translate`,
 *   `reviewStart`, `close`; the last two also carry their window
 *   `untilTs`, `everyMinutes` (null: no simple scheduleCron interval), as
 *   the rules check again until then; switchedOn tells per rule whether it
 *   is on at all; minReviews is the number Auto Close needs
 */
export function getNextActions(callback) {
  debug("getNextActions");
  const transitionConfig = getTransitionConfig();
  const result = {
    enabled: transitionConfig.enabled === true,
    timezone: new Intl.DateTimeFormat().resolvedOptions().timeZone,
    actions: []
  };
  if (!result.enabled) return callback(null, result);

  const now = Date.now();
  const autoEditEnabled = transitionConfig.autoEditMode.enabled === true;
  const translateConfig = transitionConfig.autoTranslate;
  const reviewConfig = transitionConfig.autoReviewStart;
  const closeConfig = transitionConfig.autoLanguageClose;
  result.switchedOn = {
    edit: autoEditEnabled,
    translate: translateConfig.enabled === true,
    reviewStart: reviewConfig.enabled === true,
    close: closeConfig.enabled === true
  };
  result.minReviews = closeConfig.minReviews;
  const statusList = ["open"].concat(translateConfig.blogStatusFilter, reviewConfig.blogStatusFilter, closeConfig.blogStatusFilter)
    .filter((status, index, list) => list.indexOf(status) === index);
  const candidateFor = (ruleConfig) => (blog) => isPreviewCandidate(blog, ruleConfig.blogStatusFilter, autoEditEnabled);

  findBlogsWithStatus(statusList, function(err, blogs) {
    if (err) return callback(err);
    const next = [];
    if (autoEditEnabled) {
      next.push(nextOfRule("edit", blogs, (blog) => blog.status === "open",
        (blog) => ({ dueTs: ruleDueTs(blog, 0, null) }), now));
    }
    if (translateConfig.enabled === true && !autoTranslateProblem(translateConfig)) {
      next.push(nextOfRule("translate", blogs, candidateFor(translateConfig),
        (blog) => ({ dueTs: ruleDueTs(blog, translateConfig.delayDays, translateConfig.translateAt) }), now));
    }
    if (reviewConfig.enabled === true) {
      next.push(nextOfRule("reviewStart", blogs, candidateFor(reviewConfig),
        (blog) => withWindow(ruleTiming(blog, reviewConfig, reviewConfig.reviewStartAt, closeConfig), transitionConfig.scheduleCron), now));
    }
    if (closeConfig.enabled === true) {
      next.push(nextOfRule("close", blogs, candidateFor(closeConfig),
        (blog) => withWindow(ruleTiming(blog, closeConfig, closeConfig.closeAt), transitionConfig.scheduleCron), now));
    }
    result.actions = next.filter((action) => action !== null).sort(byTs);
    callback(null, result);
  });
}

/**
 * Read only preview of what the next sweeps will do, for the admin page.
 * Uses the same decisions as the rules, but changes nothing. Due times are
 * calculated in the timezone of the server process (`timezone` in the result).
 * With transitions off the result holds only `enabled` and `timezone`.
 * @param {function(Error|null, object=)} callback gets the preview per rule
 *   (`autoEdit`, `autoTranslate`, `autoReviewStart`, `autoLanguageClose`)
 */
export function getUpcomingActions(callback) {
  debug("getUpcomingActions");
  const transitionConfig = getTransitionConfig();
  const result = {
    enabled: transitionConfig.enabled,
    timezone: new Intl.DateTimeFormat().resolvedOptions().timeZone
  };
  if (transitionConfig.enabled !== true) return callback(null, result);

  const now = Date.now();
  const statusList = ["open"].concat(
    transitionConfig.autoTranslate.blogStatusFilter,
    transitionConfig.autoReviewStart.blogStatusFilter,
    transitionConfig.autoLanguageClose.blogStatusFilter
  ).filter((status, index, list) => list.indexOf(status) === index);

  findBlogsWithStatus(statusList, function(err, blogs) {
    if (err) return callback(err);

    result.autoEdit = previewAutoEdit(blogs, transitionConfig.autoEditMode.enabled === true, now);
    series([
      (cb) => previewAutoTranslate(blogs, transitionConfig, now, cb),
      (cb) => previewAutoReviewStart(blogs, transitionConfig, now, cb),
      (cb) => previewLanguageClose(blogs, transitionConfig, now, cb),
      (cb) => previewAutoBlogClose(transitionConfig.autoBlogClose, activityIgnoredUsers(transitionConfig), cb)
    ], function(err, previews) {
      if (err) return callback(err);
      result.autoTranslate = previews[0];
      result.autoReviewStart = previews[1];
      result.autoLanguageClose = previews[2];
      result.autoBlogClose = previews[3];
      callback(null, result);
    });
  });
}

/**
 * Run all transition rules once, in the order Auto Edit, Auto Translate,
 * Auto Review Start, Auto Language Close, Auto Blog Close. A sweep that starts while another
 * one is still running returns at once without doing anything.
 * @param {function(Error=)} [callback] called when the sweep is done
 */
export function runTransitionSweep(callback) {
  debug("runTransitionSweep");
  if (_transitionSweepRunning > 0) {
    if (callback) callback();
    return;
  }

  const transitionConfig = getTransitionConfig();

  _transitionSweepRunning += 1;
  series([
    function runOpenToEditAndCreate(cb) {
      if (transitionConfig.autoEditMode.enabled !== true) return cb();
      blogModule.runAutoEditMode(cb);
    },
    function runAutoTranslate(cb) {
      // before the language close, a closed language can not be edited any more
      runAutoTranslateRule(cb);
    },
    function runAutoReviewStart(cb) {
      // after the translation, so its texts count as written
      runAutoReviewStartRule(cb);
    },
    function runLanguageAutoClose(cb) {
      runLanguageAutoCloseRule(cb);
    },
    function runAutoBlogClose(cb) {
      // last: the language closes of this sweep count already
      runAutoBlogCloseRule(transitionConfig.autoBlogClose, activityIgnoredUsers(transitionConfig), cb);
    }
  ], function(err) {
    _transitionSweepRunning -= 1;
    if (callback) callback(err);
  });
}

/**
 * Stop the cron job of the scheduler and forget which recheck slots ran.
 * @param {function()} [callback] called when stopped
 */
export function stopTransitionScheduler(callback) {
  debug("stopTransitionScheduler");
  if (_transitionJob) {
    _transitionJob.cancel();
    _transitionJob = null;
  }
  _lastSlot.clear();
  resetAutoBlogClose();
  if (callback) callback();
}

/**
 * Start the cron job (`Transition.scheduleCron`) that runs the sweep, and
 * with `runOnStart` one sweep at once. Does nothing if `Transition.enabled`
 * is false or the job is already running.
 * @param {function(Error=)} [callback] called after start (and the first sweep)
 */
export function startTransitionScheduler(callback) {
  debug("startTransitionScheduler");
  const transitionConfig = getTransitionConfig();

  if (transitionConfig.enabled === false) {
    if (callback) callback();
    return;
  }

  if (_transitionJob) {
    if (callback) callback();
    return;
  }

  _transitionJob = scheduleJob(transitionConfig.scheduleCron, function () {
    runTransitionSweep(function(err) {
      if (err) config.logger.error(err);
    });
  });

  if (transitionConfig.runOnStart) {
    runTransitionSweep(callback);
    return;
  }

  if (callback) callback();
}

const blogTransitionScheduler = {
  start: startTransitionScheduler,
  stop: stopTransitionScheduler,
  runSweep: runTransitionSweep,
  getUpcomingActions: getUpcomingActions,
  getNextActions: getNextActions,
  getLanguageCloseState: getLanguageCloseState
};

export default blogTransitionScheduler;
