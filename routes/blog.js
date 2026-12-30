

import express from "express";
import { ACCEPTED, BAD_REQUEST, CONFLICT, FORBIDDEN, NOT_FOUND } from "http-status-codes";
import { callbackify, promisify } from "util";

import async from "async";
import { strict as assert } from "assert";
import _debug from "debug";

import config from "../config.js";
import language from "../model/language.js";

import util from "../util/util.js";
import { redirectBack } from "./redirectBack.js";
import moment from "moment";
import { dump as yamlDump, load as yamlLoad } from "js-yaml";
import configModule from "../model/config.js";


import blogModule from "../model/blog.js";
import blogTransitionScheduler from "../model/blogTransitionScheduler.js";
import blogRenderer from "../render/BlogRenderer.js";
import logModule from "../model/logModule.js";
import userModule from "../model/user.js";
import linkModule from "../model/link.js";
import translator from "../model/translator.js";
import { blogTranslationOffer, isBlogTranslationService } from "../model/blogTranslate.js";
import { targetsBySource } from "../model/translationRules.js";
import translationRuns, { hasProblem } from "../model/translationRuns.js";

import auth from "../routes/auth.js";
import { calculateListCounts } from "../model/blogListCounts.js";
import pgMap from "../model/pgMap.js";
import { pagingFor } from "./listPaging.js";
const router   = express.Router();
const debug = _debug("OSMBC:routes:blog");

const htmlroot = config.htmlRoot();

// about one year of issues
const BLOGS_PER_PAGE = 50;


const reviewInWP = config.getValue("ReviewInWP", { default: [] });

function findBlogId(req, res, next, id) {
  debug("findBlogId");
  blogModule.findBlogByRouteIdForUser(id, req.user, function(err, result) {
    if (err) return next(err);
    req.blog = result;
    return next();
  });
}

// Route middleware after the access check (router.param runs before it,
// so the 404 must not come from findBlogId): every :blog_id route needs
// an existing blog, its handler can rely on req.blog.
function requireBlog(req, res, next) {
  if (req.blog) return next();
  const error = new Error("Blog >" + req.params.blog_id + "< does not exist");
  error.status = NOT_FOUND;
  return next(error);
}


function renderBlogStat(req, res, next) {
  debug("renderBlogStat");
  const blog = req.blog;

  const name = blog.name;
  let logs = {};
  const editors = {};
  const userMap = {};

  async.series([
    function readLogs(callback) {
      debug("readLogs");
      logModule.countLogsForBlog(name, function(err, result) {
        debug("countLogsForBlog Function");
        logs = result;
        debug(JSON.stringify(logs));
        if (err) return callback(err);

        callback();
      });
    }, function calculateEditors(callback) {
      const addEditors = function (lang, property, min) {
        for (const user in logs[property]) {
          if (logs[property][user] >= min) {
            if (editors[lang].indexOf(user) < 0) {
              editors[lang].push(user);
            }
          }
        }
      };
      for (const lang in language.getLanguages()) {
        editors[lang] = [];
        addEditors(lang, "collection", 3);
        addEditors(lang, "markdown" + lang, 2);
        addEditors(lang, "review" + lang, 1);
        editors[lang].sort();
      }
      callback();
    },
    function(callback) {
      debug("userColors");
      userModule.find({}, function (err, userlist) {
        if (err) return callback(err);
        for (let i = 0; i < userlist.length; i++) {
          userMap[userlist[i].OSMUser] = userlist[i];
        }
        return callback(null);
      });
    }
  ],
  function (err) {
    assert(res.rendervar);

    if (err) return next(err);
    res.set("content-type", "text/html");
    res.rendervar.layout.title = blog.name + "/statistic";
    res.render("blogstat", {
      layout: res.rendervar.layout,
      logs: logs,
      blog: blog,
      editors: editors,
      userMap: userMap,
      languages: language.getLid()
    });
  }
  );
}


// One page of the blog list. The numbers per language need the articles of
// every shown blog, so they are calculated for this page only.
async function renderBlogList(req, res) {
  debug("renderBlogList");
  const status = req.query.status;
  // the help blogs are no issues, they appear only when asked for
  const search = (status === undefined) ? { sql: "where data->>'status' is distinct from 'help'", params: [] } : { status: status };

  const total = await promisify(pgMap.count)({ table: "blog" }, search);
  const paging = pagingFor(req, { path: "/blog/list", total: total, perPage: BLOGS_PER_PAGE });
  const order = { column: "name", desc: true, limit: paging.limit, offset: paging.offset };
  const blogs = await promisify(blogModule.find)(search, order);
  await calculateListCounts(blogs);

  assert(res.rendervar);
  res.set("content-type", "text/html");
  res.rendervar.layout.title = "blog/list";
  res.render("bloglist", {
    layout: res.rendervar.layout,
    blogs: blogs,
    paging: paging
  });
}




function renderBlogPreview(req, res, next) {
  debug("renderBlogPreview");
  if (req.session) req.session.articleReturnTo = req.originalUrl;
  const blog = req.blog;

  const returnToUrl = req.session ? req.session.articleReturnTo : req.originalUrl;
  const selectedExportProfile = (typeof req.query.exportProfile === "string") ? req.query.exportProfile : "";

  // Support both exportProfile (new) and renderer (legacy) parameters
  const exportOptions = { lang: req.query.lang };
  if (req.query.exportProfile) {
    exportOptions.exportProfile = req.query.exportProfile;
  } else if (req.query.renderer) {
    exportOptions.renderer = req.query.renderer;
  } else {
    exportOptions.renderer = "HTML";
  }

  blog.buildPreviewExport(exportOptions, function(err, result) {
    debug("renderBlogPreview->final function");
    if (err) return next(err);

    const languageFlags = configModule.getConfig("languageflags");
    const doDownload = (req.query.download === "true") || result.forceDownload;
    if (doDownload) {
      res.set("content-type", result.mimeType);
      if (result.bodyType === "string") {
        return res.attachment(result.fileName).end(result.body);
      }
      res.attachment(result.fileName);
      result.body.pipe(res);
      return;
    }

    assert(res.rendervar);
    res.rendervar.layout.title = blog.name + "/preview";
    res.render("blogpreview", {
      layout: res.rendervar.layout,
      languageFlags: languageFlags,
      blog: blog,
      asMarkdown: result.asMarkdown,
      preview: result.preview,
      lang: result.lang,
      selectedExportProfile: selectedExportProfile,
      returnToUrl: returnToUrl,
      categories: blog.getCategories()
    });
  });
}

const blogTitleForExport = config.getValue("Blog Title For Export", { mustExist: true });

function renderBlogPreviewHeader(req, res, next) {
  debug("renderBlogPreviewHeader");
  try {
    if (req.session) req.session.articleReturnTo = req.originalUrl;
    const blog = req.blog;

    function listify(result, value, index) {
      if (index === 0) return value;
      return result + "-" + value;
    }
    const lang = language.getLid();

    const translation = configModule.getConfig("categorytranslation");

    const titleTrans = translation.filter(function isTitle(trans) { if (trans.EN === blogTitleForExport) return true; else return false; });
    if (titleTrans.length === 1) {
      const map = titleTrans[0];
      const number = blog.name.substring(2, 99);
      let content = "";
      lang.forEach((value) => { if (map[value]) content = content + `[:${language.wpExportName(value).toLowerCase()}]${map[value]} ${number}`; });
      content = content + "[:]";
      return res.attachment(`Header ${blog.name} ${lang.reduce(listify)} ${moment().locale(language.momentLocale(lang)).format()}.txt`).end(content);
    }
    res.next(new Error("Category translation is missing the title"));
  } catch (err) {
    console.error("Error in renderBlogPreviewHeader");
    console.error(err);
    return next(err);
  }
}

// action of a button of the review form (views/blog/blogheader.pug)
const reviewFormActions = {
  startpersonalreview: (blog, lang, user, text, cb) => blog.startPersonalReview(lang, user, cb),
  stoppersonalreview: (blog, lang, user, text, cb) => blog.stopPersonalReview(lang, user, cb),
  comment: (blog, lang, user, text, cb) => blog.addReviewComment(lang, user, text, cb)
};

function setReviewComment(req, res, next) {
  debug("setReviewComment");

  // without action: a page loaded before the buttons sent one, its
  // only field is the comment - keep it instead of losing the text
  const action = req.body.action ?? "comment";
  if (!Object.hasOwn(reviewFormActions, action)) {
    const error = new Error("Unknown action >" + action + "<");
    error.status = BAD_REQUEST;
    return next(error);
  }
  reviewFormActions[action](req.blog, req.body.lang, req.user, req.body.text, function(err) {
    if (err) return next(err);
    redirectBack(req, res);
  });
}

function editReviewComment(req, res, next) {
  debug("editReviewComment");

  const lang = req.body.lang;
  const user = req.user;
  const change = { text: req.body.text, old: req.body.old_text };
  const index = req.params.index;

  req.blog.editReviewComment(lang, user, index, change, function(err) {
    if (err) return next(err);
    redirectBack(req, res);
  });
}

// action of a status button (blogReviewButtons) -> blog method
// (reason: from the reopen form, a correction needs one)
const blogStatusActions = {
  startreview: (blog, lang, user, reason, cb) => blog.startReview(lang, user, cb),
  markexported: (blog, lang, user, reason, cb) => blog.markExported(lang, user, cb),
  deleteallreviews: (blog, lang, user, reason, cb) => blog.deleteAllReviews(lang, user, cb),
  closelang: (blog, lang, user, reason, cb) => blog.closeLanguage(lang, user, cb),
  editlang: (blog, lang, user, reason, cb) => blog.reopenLanguage(lang, user, reason, cb),
  addcorrectionreason: (blog, lang, user, reason, cb) => blog.addCorrectionReason(lang, user, reason, cb)
};

// action of a blog status button (views/blog/blog_edit.pug, bloglist) ->
// blog method; which actions a blog offers: blog.getStatusActions()
const blogStatusChanges = {
  startEdit: (blog, user, reason, cb) => blog.startEdit(user, cb),
  backToCollect: (blog, user, reason, cb) => blog.backToCollect(user, cb),
  closeBlog: (blog, user, reason, cb) => blog.closeBlog(user, cb),
  reopenBlog: (blog, user, reason, cb) => blog.reopenBlog(user, reason, cb),
  trashBlog: (blog, user, reason, cb) => blog.trashBlog(user, cb),
  restoreBlog: (blog, user, reason, cb) => blog.restoreBlog(user, cb)
};

function changeBlogStatus(req, res, next) {
  debug("changeBlogStatus");
  const action = req.body.action;
  if (!Object.hasOwn(blogStatusChanges, action)) {
    const error = new Error("Unknown action >" + action + "<");
    error.status = BAD_REQUEST;
    return next(error);
  }
  blogStatusChanges[action](req.blog, req.user, req.body.reason, function(err) {
    if (err) return next(err);
    redirectBack(req, res);
  });
}

function setBlogStatus(req, res, next) {
  debug("setBlogStatus");

  const action = req.body.action;
  if (!Object.hasOwn(blogStatusActions, action)) {
    const error = new Error("Unknown action >" + action + "<");
    error.status = BAD_REQUEST;
    return next(error);
  }
  blogStatusActions[action](req.blog, req.body.lang, req.user, req.body.reason, function(err) {
    // e.g. close refused because articles are not written yet:
    // the page shows the message to the editor
    if (err && (err.status === CONFLICT || err.status === BAD_REQUEST)) {
      return res.status(err.status).type("text/plain").send(err.message);
    }
    if (err) return next(err);
    res.send("OK");
  });
}

// close problems of every language that is still open, and whether Auto
// Close is already due, for the Close button and the banner (#1137, #1130)
function collectCloseInfo(blog, user, callback) {
  blog.getCloseProblemsAll(language.getLid(), user, function(err, problems) {
    if (err) return callback(err);
    callback(null, { problems: problems, autoClose: blogTransitionScheduler.getLanguageCloseState(blog) });
  });
}

function mayTranslateBlog(user, layout) {
  const visibleFor = layout.blogTranslationVisibleFor;
  return visibleFor === "full" || (Array.isArray(visibleFor) && visibleFor.includes(user.OSMUser));
}

// For the page: menu entry and frame of the dialog "Translate Blog", null
// for users who may not use it. The rows come from sendTranslations.
async function translationFrame(blog, user, layout) {
  if (!mayTranslateBlog(user, layout)) return null;
  const runs = await translationRuns.lastRuns(blog.name);
  return {
    services: user.getTranslations().filter(isBlogTranslationService),
    problem: runs.some(hasProblem)
  };
}

// suggestions for the review comment, { <lang>: texts }: only for languages
// where the user is reviewing right now (the others show no text field)
function collectFrequentReviewComments(blog, user, langs, callback) {
  const reviewing = langs.filter((lang) => lang && blog.isPersonalReviewRunning(lang, user));
  async.map(reviewing, (lang, cb) => blogModule.findFrequentReviewComments(user, lang, cb), function(err, lists) {
    if (err) return callback(err);
    return callback(null, Object.fromEntries(reviewing.map((lang, i) => [lang, lists[i]])));
  });
}

function renderBlogTab(req, res, next) {
  debug("renderBlogTab");

  const blog = req.blog;

  let tab = req.query.tab;
  if (!tab) tab = req.params.tab;


  const votes = configModule.getConfig("votes");

  if (!tab) tab = req.session.lasttab;
  if (!tab) tab = "Overview";

  if (["full", "overview", "review"].indexOf(tab.toLowerCase()) < 0) return next();

  req.session.lasttab = tab;

  if (req.params.blog_id === "TBC") tab = "TBC";

  const [leftLang, rightLang = null] = req.user.getWorkingLanguages(req.mobileView);


  async.auto({
    dataCollect: function(callback) {
      debug("converter function");
      blog.getPreviewData({ lang: leftLang, collectors: true }, function(err, result) {
        return callback(err, result);
      });
    },
    userMap: function(callback) {
      debug("userColors");
      const userMap = {};
      userModule.find({}, function(err, userlist) {
        if (err) return callback(err);
        for (let i = 0; i < userlist.length; i++) {
          userMap[userlist[i].OSMUser] = userlist[i];
        }
        return callback(null, userMap);
      });
    },
    review: function (callback) {
      if (typeof (req.query.reviewComment) !== "undefined") {
        return callback(new Error("?reviewComment= parameter is not supported any longer"));
      } else return callback();
    },
    setStatus: function (callback) {
      if (typeof (req.query.setStatus) !== "undefined") {
        // a GET must not change data: status buttons POST to /setStatus
        const error = new Error("?setStatus= parameter is not supported any longer");
        error.status = BAD_REQUEST;
        return callback(error);
      } else return callback();
    },
    translation: function (callback) {
      callbackify(translationFrame)(blog, req.user, res.rendervar.layout, callback);
    },
    closeInfo: function (callback) {
      collectCloseInfo(blog, req.user, callback);
    },
    frequentReviewComments: function (callback) {
      collectFrequentReviewComments(blog, req.user, [leftLang, rightLang], callback);
    },
    // link check results already known for the links of the shown articles
    knownLinks: ["dataCollect", function (result, callback) {
      const shown = [];
      for (const group of [result.dataCollect.articles, result.dataCollect.futureArticles]) {
        for (const category in (group || {})) shown.push(...group[category]);
      }
      linkModule.knownResultsForArticles(req.user, shown, callback);
    }],
    closeLang: function (callback) {
      if (typeof (req.query.closeLang) !== "undefined") {
        return callback(new Error("?closelang= parameter is not supported any longer"));
      } else return callback();
    }


  },
  function(err, result) {
    debug("renderBlogTab->final function");
    if (err) return next(err);
    assert(res.rendervar);

    const apiAuthors = [];
    apiAuthors.push(translator.deeplPro.user);
    const languageFlags = configModule.getConfig("languageflags");


    const renderer = blogRenderer.createRenderer("HTML", blog, { target: "editor" });
    res.rendervar.layout.title = blog.name + "/" + tab.toLowerCase();
    res.render("blog/blog_" + tab.toLowerCase(), {
      layout: res.rendervar.layout,
      blog: blog,
      articles: result.dataCollect.articles,
      futureArticles: result.dataCollect.futureArticles,
      teamString: result.teamString,
      userMap: result.userMap,
      languageFlags: languageFlags,
      lang: leftLang,
      tab: tab,
      votes: votes,
      left_lang: leftLang,
      right_lang: rightLang,
      renderer: renderer,
      reviewInWP: reviewInWP,
      util: util,
      categories: blog.getCategories(),
      apiAuthors: apiAuthors,
      closeInfo: result.closeInfo,
      frequentReviewComments: result.frequentReviewComments,
      knownLinks: result.knownLinks,
      translation: result.translation
    });
  }
  );
}

function copyAllArticles(req, res, next) {
  debug("copyCompleteLang");

  const blog = req.blog;

  const user = req.user;

  const fromLang = req.params.fromLang;
  const toLang = req.params.toLang;

  blog.copyAllArticles(user, fromLang, toLang, function (err) {
    if (err) return next(err);
    redirectBack(req, res);
  });
}

// Dialog "Translate Blog": queues the translation and answers at once; the
// dialog asks sendTranslations for the state.
function startTranslation(req, res, next) {
  debug("startTranslation");
  const { service } = req.params;
  const job = { service, fromLang: req.params.fromLang.toUpperCase(), toLang: req.params.toLang.toUpperCase() };

  translationRuns.start(req.blog, req.user, job).then(() => res.status(ACCEPTED).json({}), (err) => {
    if (err.status !== CONFLICT && err.status !== BAD_REQUEST) return next(err);
    return res.status(err.status).type("text/plain").send(err.message);
  });
}

async function sendTranslations(req, res, next) {
  debug("sendTranslations");
  const { blog, user } = req;
  const layout = res.rendervar.layout;
  if (!mayTranslateBlog(user, layout)) {
    const error = new Error("Translate Blog is not enabled for " + user.OSMUser);
    error.status = FORBIDDEN;
    return next(error);
  }
  try {
    await promisify(blog.calculateStatus).call(blog);
    // a user can start a language nobody has written in yet
    const active = [...layout.activeLanguages, ...user.getLanguages()];
    const targets = targetsBySource(configModule.getConfig("blogtranslation"), active);
    res.json(blogTranslationOffer(blog, targets, await translationRuns.lastRuns(blog.name)));
  } catch (err) {
    next(err);
  }
}

function createBlog(req, res, next) {
  debug("createBlog");

  blogModule.createNewBlog(req.user, function(err) {
    if (err) return next(err);
    res.redirect(htmlroot + "/blog/list?status=open");
    // res.render('bloglist',{blogs:blogs,user:req.user});
  });
}

function editBlogId(req, res, next) {
  debug("editBlogId");
  const blog = req.blog;
  assert(res.rendervar);
  const params = {};
  if (req.query.edit) params.edit = req.query.edit;
  if (params.edit && params.edit === "false") {
    return res.redirect(htmlroot + "/blog/edit/" + req.params.blog_id);
  }
  blog._categories_yaml = yamlDump(blog.categories);
  res.set("content-type", "text/html");
  let copyLanguageFromAnother = config.getValue("copyLanguageFromAnother");
  if (!copyLanguageFromAnother) copyLanguageFromAnother = {};
  collectCloseInfo(blog, req.user, function(err, closeInfo) {
    if (err) return next(err);
    res.render("blog/blog_edit.pug", {
      layout: res.rendervar.layout,
      blog: blog,
      params: params,
      reviewInWP: reviewInWP,
      copyLanguageFromAnother: copyLanguageFromAnother,
      categories: blog.getCategories(),
      closeInfo: closeInfo
    });
  });
}

/**
 * Reads the categories YAML of the blog form. Missing field = no change.
 * @param {string|undefined} text YAML from the form
 * @returns {{categories: (Array|undefined), error: (Error|undefined)}}
 *   error has status 400 if the text is no YAML
 */
function readCategoriesYaml(text) {
  if (typeof text !== "string" || text.trim() === "") return {};
  try {
    return { categories: yamlLoad(text) };
  } catch (err) {
    const error = new Error("Categories are not valid YAML: " + err.message);
    error.status = BAD_REQUEST;
    return { error: error };
  }
}

function postBlogId(req, res, next) {
  debug("postBlogId");
  const blog = req.blog;

  const { categories, error } = readCategoriesYaml(req.body.categories_yaml);
  if (error) return next(error);
  const changes = {
    name: req.body.name,
    startDate: req.body.startDate,
    endDate: req.body.endDate,
    markdownImage: req.body.markdownImage
  };
  // A stored manual override is data, not an issue-era special case.
  // Respect it whenever the payload contains it; do not hide it behind a WN
  // number gate that only exists because the feature was once ui-only.
  for (const lang of language.getLid()) {
    const field = "teamString" + lang;
    if (typeof req.body[field] !== "undefined") changes[field] = req.body[field];
  }
  const changeCategories = (categories === undefined)
    ? (cb) => cb()
    : (cb) => blog.changeCategories(req.user, categories, cb);
  changeCategories(function(err) {
    if (err) return next(err);
    blog.setAndSave(req.user, changes, function(err) {
      if (err) return next(err);
      res.redirect(htmlroot + "/blog/edit/" + blog.name);
    });
  });
}




router.param("blog_id", findBlogId);
router.get("/edit/:blog_id", auth.checkRole(["full"]), requireBlog, editBlogId);
router.post("/edit/:blog_id", auth.checkRole(["full"]), requireBlog, postBlogId);
router.post("/:blog_id/setReviewComment", auth.checkRole(["full"]), requireBlog, setReviewComment);
router.post("/:blog_id/editReviewComment/:index", auth.checkRole(["full"]), requireBlog, editReviewComment);
router.post("/:blog_id/setStatus", auth.checkRole(["full"]), requireBlog, changeBlogStatus);
router.post("/:blog_id/setLangStatus", auth.checkRole(["full"]), requireBlog, setBlogStatus);
router.post("/:blog_id/copy/:fromLang/:toLang", auth.checkRole(["full"]), requireBlog, copyAllArticles);
router.post("/:blog_id/translate/:service/:fromLang/:toLang/", auth.checkRole(["full"]), requireBlog, startTranslation);


router.post("/create", auth.checkRole(["full"]), createBlog);
router.get("/list", auth.checkRole(["full"]), renderBlogList);
router.get("/:blog_id", auth.checkRole(["full"]), requireBlog, renderBlogTab);
router.get("/:blog_id/translations", auth.checkRole(["full"]), requireBlog, sendTranslations);
router.get("/:blog_id/stat", auth.checkRole(["full"]), requireBlog, renderBlogStat);
router.get("/:blog_id/preview", auth.checkRole(["full"]), requireBlog, renderBlogPreview);
router.get("/:blog_id/previewHeader", auth.checkRole(["full"]), requireBlog, renderBlogPreviewHeader);
router.get("/:blog_id/:tab", auth.checkRole(["full"]), requireBlog, renderBlogTab);





export default router;
