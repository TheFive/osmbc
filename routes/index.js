

import _debug from "debug";
import { strict as assert } from "assert";
import express from "express";
import async from "async";
import HttpStatus from "http-status-codes";
import help from "../routes/help.js";
import config from "../config.js";
import logModule from "../model/logModule.js";
import userModule from "../model/user.js";
import articleModule from "../model/article.js";
import moment from "moment";
import auth from "../routes/auth.js";
import translator from "../model/translator.js";
import configModule from "../model/config.js";
import blogTransitionScheduler from "../model/blogTransitionScheduler.js";
import navbarBlogs from "../model/navbarBlogs.js";
import { findRecentCorrections } from "../model/blog.js";
import { countEditorChangesSince, activityTable } from "../model/recentChanges.js";

const debug = _debug("OSMBC:routes:index");

const router = express.Router();



const appName = config.getValue("AppName", { mustExist: true });

// start page: change summary of the last hours, corrections closed in the last days
const RECENT_CHANGES_HOURS = 4;
const CLOSED_CORRECTION_DAYS = 7;
/* GET home page. */

// the blog status table (mixin blogStatusTable) shows automated
// translations, which the menu bar blogs only count on request
function statusTableCounts(layout) {
  return (cb) => navbarBlogs.calculateAutoTranslate([...layout.listOfOpenBlog, ...layout.editBlog], cb);
}

function renderHome(req, res, next) {
  debug("renderHome");
  assert(res.rendervar.layout);
  const date = new Date();
  date.setTime(date.getTime() - 1000 * 60 * 10);

  const todayStart = new Date();
  todayStart.setHours(0);
  todayStart.setMinutes(0);
  todayStart.setSeconds(0);
  const changesSince = new Date(Date.now() - RECENT_CHANGES_HOURS * 3600 * 1000);

  async.auto({
    recentChanges: (cb) => countEditorChangesSince(changesSince, cb),
    corrections: (cb) => findRecentCorrections(new Date(Date.now() - CLOSED_CORRECTION_DAYS * 24 * 3600 * 1000), cb),
    activeUser: userModule.find.bind(userModule, { lastAccess: ">" + date.toISOString() }, { column: "lastAccess", desc: true }),
    fullVisitorsToday: userModule.find.bind(userModule, { lastAccess: ">" + todayStart.toISOString(), access: "full" }, { column: "OSMUser", desc: false }),
    guestVisitorsToday: userModule.find.bind(userModule, { lastAccess: ">" + todayStart.toISOString(), access: "guest" }, { column: "OSMUser", desc: false }),
    newUsers: userModule.getNewUsers.bind(userModule),
    nextActions: blogTransitionScheduler.getNextActions,
    statusTable: statusTableCounts(res.rendervar.layout)
  }, function(err, result) {
    if (err) return next(err);

    res.set("content-type", "text/html");
    const view = "index";
    assert(req.user.access === "full");
    res.render(view, {
      title: appName,
      layout: res.rendervar.layout,
      activeUserList: result.activeUser,
      fullVisitorsToday: result.fullVisitorsToday,
      guestVisitorsToday: result.guestVisitorsToday,
      newUsers: result.newUsers,
      nextActions: result.nextActions,
      activity: activityTable(result.recentChanges, result.corrections),
      recentChangesHours: RECENT_CHANGES_HOURS,
      changesSince: changesSince.toISOString(),
      corrections: result.corrections
    });
  }
  );
}

function renderGuestHome(req, res, next) {
  debug("renderGuestHome");
  assert(res.rendervar.layout);
  assert(req.user.access === "guest");
  // newest first: a new submission (blog "Guest") is on top
  articleModule.findByFirstCollector(req.user.OSMUser, function(err, articles) {
    if (err) return next(err);
    res.set("content-type", "text/html");
    res.render("index_guest", {
      title: appName,
      articles: articles,
      layout: res.rendervar.layout
    });
  });
}

const userIsOldInDays = config.getValue("userIsOldInDays", { mustExist: true });

function renderAdminHome(req, res, next) {
  debug("renderAdminHome");
  assert(res.rendervar.layout);
  let date = new moment();
  date = date.subtract(userIsOldInDays, "Days").toISOString();

  function usageTemp(callback) {
    translator.deeplUsage().then((result) => { return callback(null, result); }).catch((err) => { return callback(err); });
  }


  async.auto({
    historie: logModule.find.bind(logModule, { table: "IN(usert,config)" }, { column: "id", desc: true, limit: 20 }),
    longAbsent: userModule.find.bind(userModule, { lastAccess: "<" + date, access: "full" }),
    deeplUsage: usageTemp,
    upcoming: blogTransitionScheduler.getUpcomingActions
  }, function(err, result) {
    if (err) return next(err);
    res.set("content-type", "text/html");
    res.render("adminindex", {
      title: appName,
      layout: res.rendervar.layout,
      longAbsent: result.longAbsent,
      changes: result.historie,
      configs: configModule.getOverview(),
      deeplUsage: result.deeplUsage,
      upcoming: result.upcoming
    });
  }
  );
}


// answer of the language menus: refusals of the model as plain text, the
// menu shows them
function languageMenuAnswer(res, next) {
  return function (err) {
    if (err && err.status) return res.status(err.status).type("text/plain").end(err.message);
    if (err) return next(err);
    res.end("OK");
  };
}

// one of the language menus: position (0 = first) and the language to show
// there, or "none" to remove it
function languageSwitcher(req, res, next) {
  debug("languageSwitcher");
  const position = /^\d+$/.test(req.body.position) ? Number(req.body.position) : null;
  if (req.body.lang === "none") return req.user.removeLanguageAt(position, languageMenuAnswer(res, next));
  req.user.setLanguageAt(position, req.body.lang, languageMenuAnswer(res, next));
}

function mobileLanguageSwitcher(req, res, next) {
  debug("mobileLanguageSwitcher");
  req.user.setMobileLang(req.body.lang, languageMenuAnswer(res, next));
}

function applyAllActiveLanguages(user, cb) {
  navbarBlogs.getActiveLanguages(function (err, languages) {
    if (err) return cb(err);
    user.applyAllActiveLanguages(languages, cb);
  });
}

// the language set menu: save the current languages as a set, apply a set
// (it becomes the user's language list), delete one, or add all active
// languages (fixed set "All active languages"); checks in the model
const LANGUAGE_SET_ACTIONS = {
  save: (user, set, cb) => user.saveLanguageSet(set, cb),
  set: (user, set, cb) => user.applyLanguageSet(set, cb),
  delete: (user, set, cb) => user.deleteLanguageSet(set, cb),
  all: (user, set, cb) => applyAllActiveLanguages(user, cb)
};

function languageSetSwitcher(req, res, next) {
  debug("languageSetSwitcher");
  const action = Object.hasOwn(LANGUAGE_SET_ACTIONS, req.body.action) ? LANGUAGE_SET_ACTIONS[req.body.action] : null;
  if (!action) return res.status(HttpStatus.BAD_REQUEST).end("Unknown action");
  action(req.user, req.body.set, languageMenuAnswer(res, next));
}

function setUserConfig(req, res, next) {
  debug("setUserConfig");

  const user = req.user;
  if (!req.body.view) {
    const err = new Error("missing view in option");
    err.status = HttpStatus.BAD_REQUEST;
    return next(err);
  }
  if (!req.body.option) {
    const err = new Error("missing option in option");
    err.status = HttpStatus.BAD_REQUEST;
    return next(err);
  }
  if (!req.body.value) {
    const err = new Error("missing value in option");
    err.status = HttpStatus.BAD_REQUEST;
    return next(err);
  }
  user.setOption(req.body.view, req.body.option, req.body.value);

  req.user.save(function finalLanguageSwitcher(err) {
    if (err) return next(err);
    res.end("OK");
  });
}

function createBlog(req, res) {
  debug("createBlog");
  assert(res.rendervar.layout);
  res.render("createblog", { layout: res.rendervar.layout });
}


function renderChangelog(req, res, next) {
  debug("renderChangelog");
  assert(res.rendervar.layout);
  const text = help.getChangelog();
  req.user.lastChangeLogView = res.rendervar.layout.osmbc_version;
  req.user.save(function(err) {
    if (err) return next(err);
    res.set("content-type", "text/html");
    res.render("help", { layout: res.rendervar.layout, text: text });
  });
}

function renderAdminConfigHelp(req, res) {
  debug("renderAdminConfigHelp");
  assert(res.rendervar.layout);
  res.set("content-type", "text/html");
  res.render("help", { layout: res.rendervar.layout, text: help.getDocText("admin-config.md") });
}

// what the help bot mark on wiki pages means (docs/wiki.md section 8)
function renderWikiHelpBotHelp(req, res) {
  debug("renderWikiHelpBotHelp");
  assert(res.rendervar.layout);
  res.set("content-type", "text/html");
  res.render("help", { layout: res.rendervar.layout, text: "<h1>Pages for the help bot</h1>" + help.getDocSection("wiki.md", "helpbot") });
}

const htmlRoot = config.htmlRoot();

function redirectHome(req, res) {
  debug("redirectHome");
  res.redirect(htmlRoot + "/");
}

router.get("/", auth.hasRole(["full"]), renderHome);
router.get("/", auth.checkRole(["guest"]), renderGuestHome);
router.get("/osmbc.html", redirectHome);
router.get("/osmbc", redirectHome);
router.get("/osmbc/admin", auth.checkRole(["full"]), renderAdminHome);
router.get("/changelog", auth.checkRole(["full", "guest"]), renderChangelog);
router.get("/help/admin-config", auth.checkRole(["full"]), renderAdminConfigHelp);
router.get("/help/wiki-helpbot", auth.checkRole(["full", "guest"]), renderWikiHelpBotHelp);
// the language menus are for editors, guests write in their main language
router.post("/language", auth.checkRole(["full"]), languageSwitcher);
router.post("/languageset", auth.checkRole(["full"]), languageSetSwitcher);
router.post("/mobilelanguage", auth.checkRole(["full"]), mobileLanguageSwitcher);
router.post("/setuserconfig", auth.checkRole(["full", "guest"]), setUserConfig);
router.get("/createblog", auth.checkRole(["full"]), createBlog);



export default router;
