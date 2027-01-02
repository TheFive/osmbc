

import { Router } from "express";
import { auto, series, each } from "async";
import { strict as assert } from "assert";
import { promisify } from "util";
import { NOT_FOUND, FORBIDDEN, BAD_GATEWAY, BAD_REQUEST, CONFLICT, SERVICE_UNAVAILABLE } from "http-status-codes";



import util from "../util/util.js";
import { redirectBack, sameHostReferer } from "./redirectBack.js";
import config from "../config.js";
import language from "../model/language.js";
import { osmbcMarkdown } from "../util/md_util.js";




import blogRenderer from "../render/BlogRenderer.js";

import articleModule from "../model/article.js";
import blogModule from "../model/blog.js";
import logModule from "../model/logModule.js";
import configModule from "../model/config.js";
import userModule from "../model/user.js";
import htmlTitle from "../model/htmltitle.js";
import translator from "../model/translator.js";
import firstDraft from "../model/firstDraft.js";

import auth from "../routes/auth.js";

import linkModule from "../model/link.js";
import { findArticleNavigation } from "../model/articleNavigation.js";
import { describePlacement } from "./articlePlacement.js";
import { answerSaveError } from "./articleConflict.js";
import { guestCollectHint } from "../model/guestCollectHint.js";
import { searchForCollect, searchArticlePage } from "../model/collectSearch.js";
import { countArticles, findTextStates, findArticlesByIds } from "../model/articleListQueries.js";
import { pagingFor } from "./listPaging.js";
import { ANCHOR_RE, checkAnchor } from "../util/anchorCheck.js";
import featureImage from "../util/featureImage.js";
import { UNPUBLISHED, NO_CATEGORY_YET, UNPUBLISH_REASONS } from "../model/specialCategories.js";
import { fetchExternalPage } from "../util/externalPage.js";

import { Readability } from "@mozilla/readability";
import { JSDOM } from "jsdom";
import createDOMPurify from "dompurify";



import _debug from "debug";
const debug = _debug("OSMBC:routes:article");

const router      = Router();






const htmlroot = config.htmlRoot();

const ARTICLES_PER_PAGE = 50;

// send info, that disableOldEditor is not needed any longer
config.getValue("diableOldEditor", { deprecated: true });

// This Function converts the ID (used as :article_id in the routes) to
// an article and stores the object in the request
// if article_id is not existing it throws an error.

function getArticleFromID(req, res, next, id) {
  debug("getArticleFromID");
  req.article = null;
  assert(id);
  const idNumber = Number(id);
  if ("" + idNumber !== id) {
    return res.status(NOT_FOUND).send("Check Article ID in Url, it is not a number (conversion error)");
  }
  articleModule.findById(idNumber, function(err, result) {
    debug("getArticleFromID->findById");
    if (err) return next(err);
    if (!result) {
      return res.status(NOT_FOUND).send("Article ID " + idNumber + " does not exist");
    }
    req.article = result;
    return next();
  });
}

/* Read all users and map OSMOser on Access Right
May be optimised later for performance reasons */


function createAccessMapFn(activeLanguages) {
  return function(cb) {
    debug("accessMap");
    userModule.find({}, function(err, userArray) {
      if (err) return cb(err);
      const accessMap = {};
      userArray.forEach(function(user) {
        accessMap[user.OSMUser] = user.access;
      });
      activeLanguages.forEach(function(l) {
        accessMap[l] = "full";
      });
      for (const l in language.getLanguages()) {
        if (!accessMap[l]) accessMap[l] = "denied";
      }
      accessMap.all = "full";
      return cb(null, accessMap);
    });
  };
}

const urlWoErrorWhileEdit = config.getValue("urlWoErrorWhileEdit", { mustExist: true });

// renderArticleId prepares the view for displaying an article
function renderArticleId(req, res, next) {
  debug("renderArticleId");

  const languageFlags = configModule.getConfig("languageflags");
  let linkAttributes = {};
  if (config.getValue("link-attributes") && config.getValue("link-attributes").editor) {
    linkAttributes = config.getValue("link-attributes").editor;
  }

  const votes = configModule.getConfig("votes");

  /* votes.forEach(function(item){
    if (item.icon && item.icon.substring(0,3)==="fa-") item.iconClass = "fa "+item.icon;
    if (item.icon && item.icon.substring(0,10)==="glyphicon-") item.iconClass = "glyphicon "+item.icon;
  }); */

  const article = req.article;
  assert(article);


  let categories = blogModule.getCategories();

  // Params is used for indicating EditMode
  const params = {};
  params.edit = req.query.edit;
  const workingLanguages = req.user.getWorkingLanguages(req.mobileView);
  params.left_lang = workingLanguages[0];
  params.right_lang = workingLanguages[1] ?? null;
  if (req.mobileView) {
    // a second language to show on demand: the other one of the desktop pair
    params.mobile_second_lang = req.user.getWorkingLanguages(false).find((l) => l !== params.left_lang) ?? null;
  }
  params.editComment = null;
  const translationServices = ["deepl", "copy"];
  if (translator.deeplPro.active()) {
    translationServices.push("deeplPro");
  }

  if (req.query.editComment) params.editComment = req.query.editComment;
  let collectedByGuest = false;



  const placeholder = configModule.getPlaceholder();
  auto({
    // Find usage of Links in other articles
    articleReferences: article.findReferencesFor.bind(article, req.user),
    knownLinks: (cb) => linkModule.knownResultsForArticles(req.user, [article], cb),
    // Find the associated blog for this article

    firstCollectorAccess: function (cb) {
      if (typeof article.firstCollector !== "string") return cb();
      userModule.findExact("OSMUser", article.firstCollector, function (err, userArray) {
        if (err) return cb(err);
        let user = null;
        if (userArray.length >= 0) user = userArray[0];
        if (user && user.access === "guest") collectedByGuest = true;
        return cb();
      });
    },
    accessMap: createAccessMapFn(res.rendervar.layout.activeLanguages),
    blog:
    function findBlog(callback) {
      debug("renderArticleId->blog");

      blogModule.findOne({ name: article.blog }, function(err, blog) {
        debug("renderArticleId->findOne");
        if (blog) {
          categories = blog.getCategories();
        } else {
          debug("no blog found !!");
        }
        callback(err, blog);
      });
    },
    // guests may not open the other articles
    articleNavigation: ["blog", function (results, callback) {
      if (req.user.access !== "full") return callback(null, null);
      findArticleNavigation(article, results.blog, callback);
    }],
    originArticle:
    function findOriginArticle(callback) {
      if (article.originArticleId) {
        articleModule.findById(article.originArticleId, callback);
      } else return callback(null, null);
    },
    originBlog: ["originArticle", function findOriginBlog(results, callback) {
      if (results.originArticle) {
        blogModule.findOne({ name: results.originArticle.blog }, callback);
      } else return callback(null, null);
    }],

    // Find all log messages for the article
    changes:
    function (callback) {
      debug("renderArticleId->changes");

      const query = { sql: "where data->>'oid' = $1 and data->>'table' = 'article' and data->>'property' not like 'comment%'", params: [String(article.id)] };
      logModule.find(query, { column: "id", desc: true }, function(err, result) {
        debug("renderArticleId->findLog");

        callback(err, result);
      });
    },
    articleForSort:
    function articleForSort(callback) {
      debug("renderArticleId->articleForSort");
      articleModule.find({ blog: article.blog, categoryEN: article.categoryEN }, function(err, result) {
        if (err) return callback(err);
        callback(null, result);
      });
    }
  },
  function (err, result) {
    debug("renderArticleId->finalFunction");
    if (err) return next(err);
    if (result.notranslate) return res.redirect(result.notranslate);

    // Overwrite Markdown Renderer from layout module, with renderer supporting access map
    const markdown = osmbcMarkdown({ target: "editor" }, result.accessMap);
    res.rendervar.layout.md_renderInline = (text) => markdown.renderInline(text ?? "");

    const renderer = blogRenderer.createRenderer("HTML", null, { target: "editor" });



    for (const lang in language.getLanguages()) {
      if (typeof (article["markdown" + lang]) !== "undefined") {
        article["textHtml" + lang] = "<ul>" + renderer.renderArticle(lang, article) + "</ul>";
      }
    }
    if (typeof (article.comment) !== "undefined") {
      article.commentHtml = markdown.render(article.comment);
    }

    debug("rendering page");

    res.set("content-type", "text/html");
    // change title of page
    res.rendervar.layout.title = article.blog + "#" + article.id + "/" + article.title;
    const pugFile = "article/article_all_column";



    res.render(pugFile, {
      layout: res.rendervar.layout,
      article: article,
      googleTranslateText: configModule.getConfig("automatictranslatetext"),
      urlWoErrorWhileEdit: urlWoErrorWhileEdit,
      params: params,
      placeholder: placeholder,
      votes: votes,
      articleCategories: result.articleForSort,
      articleNavigation: result.articleNavigation,
      // phones: Blog, Category and Predecessor as text until the pencil is tapped
      placement: (req.mobileView && req.user.access === "full")
        ? describePlacement(article, { categories, articles: result.articleForSort, layout: res.rendervar.layout })
        : null,
      blog: result.blog,
      changes: result.changes,
      originArticle: result.originArticle,
      originBlog: result.originBlog,
      articleReferences: result.articleReferences,
      knownLinks: result.knownLinks,
      usedLinks: result.usedLinks,
      categories: categories,
      languageFlags: languageFlags,
      linkAttributes: linkAttributes,
      util: util,
      collectedByGuest: collectedByGuest,
      unpublishReasons: UNPUBLISH_REASONS,
      translationServices: translationServices,
      firstDraftUrls: (firstDraft.isVisibleFor(req.user) && firstDraft.active() && typeof article.collection === "string")
        ? [...new Set(util.getAllURL(article.collection))]
        : [],
      firstDraftModelName: firstDraft.settings().name
    });
  }
  );
}


// The partial views below are rendered with res.render (callback form, no
// response sent): it uses Express' template cache ("view cache", on in
// production), pug's renderFile would compile the template on every call.

function renderArticleIdVotes(req, res, next) {
  debug("renderArticleIdVotes");

  const article = req.article;
  assert(article);

  const rendervars = {
    layout: res.rendervar.layout,
    article: article,
    votes: configModule.getConfig("votes")
  };
  res.render("voteButtons", rendervars, function(err, voteButtons) {
    if (err) return next(err);
    res.render("voteButtonsList", rendervars, function(err, voteButtonsList) {
      if (err) return next(err);
      res.json({ "#voteButtons": voteButtons, "#voteButtonsList": voteButtonsList });
    });
  });
}

function renderArticleIdCommentArea(req, res, next) {
  debug("renderArticleCommentArea");


  const article = req.article;
  assert(article);

  const params = {};
  params.editComment = null;
  if (req.query.editComment) params.editComment = req.query.editComment;


  createAccessMapFn(res.rendervar.layout.activeLanguages)(function (err, accessMap) {
    debug("renderArticleCommentArea->finalFunction");
    if (err) return next(err);
    // Overwrite Markdown Renderer from layout module, with renderer supporting access map
    const markdown = osmbcMarkdown({ target: "editor" }, accessMap);
    res.rendervar.layout.md_renderInline = (text) => markdown.renderInline(text ?? "");

    const rendervars = {
      layout: res.rendervar.layout,
      article: article,
      params: params,
      accessMap: accessMap
    };
    res.render("article/commentArea", rendervars, function(err, commentArea) {
      if (err) return next(err);
      res.json({ "#commentArea": commentArea });
    });
  });
}


function renderArticleIdVotesBlog(req, res, next) {
  debug("renderArticleIdVotesBlog");


  const votes = configModule.getConfig("votes");
  const voteName = req.params.votename;

  let vote = null;


  votes.forEach(function(item) {
    if (item.name === voteName) vote = item;
  });


  const article = req.article;
  assert(article);
  // the route takes any second path part, e.g. a mistyped or relative url
  if (!vote) return next();

  const rendervars = {
    layout: res.rendervar.layout,
    article: article,
    vote: vote
  };
  res.render("voteLabel", rendervars, function(err, result) {
    if (err) return next(err);
    const v = {};
    v["#vote_" + voteName + "_" + article.id] = result;
    res.json(v);
  });
}




// Title of the linked page for the collect form. A page that can't be read
// leaves a note in the collection, for the collector to look at the link.
async function readPageTitle(url) {
  if (!url) return { title: undefined, note: "" };
  try {
    return { title: await htmlTitle.getTitle(url), note: "" };
  } catch (err) {
    return { title: "Something is wrong with url", note: "\nPlease Review URL: " + err.message };
  }
}

async function searchAndCreate(req, res) {
  debug("searchAndCreate");
  // a draft from an earlier collect page must not end up in this article
  if (req.session) delete req.session.firstDraft;
  const search = req.query.search || "";
  const found = await searchForCollect(search);
  const page = await readPageTitle(found.url);

  assert(res.rendervar);
  res.set("content-type", "text/html");
  res.render("collect", {
    layout: res.rendervar.layout,
    search: search,
    placeholder: configModule.getPlaceholder(),
    renderer: blogRenderer.createRenderer("HTML", null, { target: "editor" }),
    showCollect: true,
    show: req.query.show || "15",
    title: page.title,
    collection: search + page.note,
    categories: blogModule.getCategories(),
    foundArticles: found.articles,
    searchedLinks: found.links,
    guestHint: (req.user.access === "guest") ? guestCollectHint(req.user.getFirstLang()) : "",
    // First Draft while collecting: the collector knows the page and can
    // judge the draft right away; in the language the user writes in
    firstDraftLang: (firstDraft.isVisibleFor(req.user) && firstDraft.active() && found.url)
      ? req.user.getWorkingLanguages(req.mobileView)[0]
      : null,
    firstDraftUrl: found.url,
    firstDraftModelName: firstDraft.settings().name
  });
}


function postArticle(req, res, next) {
  debug("postArticle");



  let article = req.article;
  // If article exists, everything is fine, if article NOT exist, it has to be created.

  const changes = {
    blog: req.body.blog,
    collection: req.body.collection,
    comment: req.body.comment,
    predecessorId: req.body.predecessorId,
    categoryEN: req.body.categoryEN,
    version: req.body.version,
    title: req.body.title,
    addComment: req.body.addComment,
    commentStatus: req.body.commentStatus,
    unpublishReason: req.body.unpublishReason,
    unpublishReference: req.body.unpublishReference
  };


  for (const lang in language.getLanguages()) {
    changes["markdown" + lang] = req.body["markdown" + lang];
  }
  let returnToUrl;
  if (article) returnToUrl = htmlroot + "/article/" + article.id;
  // a draft from the collect page is saved after the article, as ClaudeAI
  const collectedDraft = (article) ? null : takeCollectedDraft(req);
  if (collectedDraft) delete changes["markdown" + collectedDraft.lang];

  series([
    function checkFeatureImage(cb) {
      // a new article is checked against an empty one, so nothing is
      // created when the check fails
      (article || articleModule.create()).checkFeatureImageChanges(changes, cb);
    },
    function createArticle(cb) {
      debug("postArticle->createArticle");

      if (typeof (req.article) !== "undefined") return cb();
      articleModule.createNewArticle(function(err, result) {
        debug("postArticle->createArticle->createNewArticle");
        if (err) return next(err);
        if (typeof (result.id) === "undefined") return cb(new Error("Could not create Article"));
        article = result;
        changes.version = result.version;
        changes.firstCollector = req.user.OSMUser;
        returnToUrl = htmlroot + "/article/" + article.id;
        cb();
      });
    }
  ],
  function setValues(err) {
    debug("postArticle->setValues");
    if (err) { return next(err); }
    assert(article);

    article.setAndSave(req.user, changes, function(err) {
      debug("postArticle->setValues->setAndSave");
      if (err) {
        return next(err);
      }
      if (!collectedDraft) return res.redirect(returnToUrl);
      firstDraft.saveCollectedDraft(req.user, article, collectedDraft, req.body["markdown" + collectedDraft.lang])
        .then(() => res.redirect(returnToUrl))
        .catch(next);
    });
  }
  );
}


/**
 * The button "no translation to rest": the form field `language` holds the
 * shown languages as JSON; the article model decides which get
 * "no translation".
 * @param {object} req express request with req.article
 * @param {object} res express response, redirected back to the article
 * @param {Function} next error handler
 */
function postArticleNoTranslation(req, res, next) {
  debug("postArticleNoTranslation");
  let languages;
  try {
    languages = JSON.parse(req.body.language);
  } catch (err) {
    return next(Object.assign(new Error("Language list is not valid JSON"), { status: BAD_REQUEST }));
  }
  req.article.setNoTranslationForEmpty(req.user, languages, function(err) {
    if (err) return next(err);
    res.redirect(htmlroot + "/article/" + req.article.id);
  });
}

function postArticleWithOldValues(req, res, next) {
  debug("postArticleWithOldValues");




  let article = req.article;
  // If article exists, everything is fine, if article NOT exist, it has to be created.

  const changes = {
    blog: req.body.blog,
    collection: req.body.collection,
    predecessorId: req.body.predecessorId,
    categoryEN: req.body.categoryEN,
    title: req.body.title,
    unpublishReason: req.body.unpublishReason,
    unpublishReference: req.body.unpublishReference
  };

  changes.old = {
    blog: req.body.old_blog,
    collection: req.body.old_collection,
    predecessorId: req.body.old_predecessorId,
    categoryEN: req.body.old_categoryEN,
    title: req.body.old_title,
    unpublishReason: req.body.old_unpublishReason,
    unpublishReference: req.body.old_unpublishReference
  };


  for (const lang in language.getLanguages()) {
    if (req.body["markdown" + lang] !== null && typeof req.body["markdown" + lang] !== "undefined") {
      changes["markdown" + lang] = req.body["markdown" + lang];
      changes.old["markdown" + lang] = req.body["old_markdown" + lang];
    }
  }
  let returnToUrl;
  if (article) returnToUrl = htmlroot + "/article/" + article.id;

  // the comment field is saved together with the article, so a failed save
  // keeps no comment (#914); guests may comment where they may open the
  // article (as in postNewComment)
  if (typeof req.body.addComment === "string" && req.body.addComment.trim() !== "") {
    if (!article) return next(new Error("A comment needs an existing article."));
    if (req.user.access === "guest" && !article.isOpenForGuest(req.user.OSMUser)) return next();
    changes.addComment = req.body.addComment;
  }

  series([
    function checkFeatureImage(cb) {
      // a new article is checked against an empty one, so nothing is
      // created when the check fails
      (article || articleModule.create()).checkFeatureImageChanges(changes, cb);
    },
    function createArticle(cb) {
      debug("postArticle->createArticle");

      if (typeof (req.article) !== "undefined") return cb();
      articleModule.createNewArticle(function(err, result) {
        debug("postArticle->createArticle->createNewArticle");
        if (err) return next(err);
        if (typeof (result.id) === "undefined") return cb(new Error("Could not create Article"));
        article = result;
        changes.version = result.version;
        changes.firstCollector = req.user.OSMUser;
        returnToUrl = htmlroot + "/article/" + article.id;
        cb();
      });
    }
  ],
  function setValues(err) {
    debug("postArticle->setValues");
    if (err) { return next(err); }
    assert(article);

    article.setAndSave(req.user, changes, function(err) {
      debug("postArticle->setValues->setAndSave");
      if (err) return answerSaveError(req, res, next, article, err);
      res.redirect(returnToUrl);
    });
  }
  );
}



function postNewComment(req, res, next) {
  debug("postNewComment");
  const article = req.article;
  assert(article);
  const comment = req.body.comment;
  let returnToUrl;

  if (article) returnToUrl = htmlroot + "/article/" + article.id;

  // a guest mentioned in a comment may answer it
  if (req.user.access === "guest" && !article.isOpenForGuest(req.user.OSMUser)) return next();


  article.addCommentFunction(req.user, comment, function(err) {
    debug("postNewComment->setValues->addComment");
    if (err) {
      return next(err);
    }
    if (req.query.reload === "false") {
      res.end("OK");
    } else {
      res.redirect(returnToUrl);
    }
  });
}


function postSetMarkdown(req, res, next) {
  debug("postSetMarkdown");

  const lang = req.params.lang;
  const article = req.article;
  assert(article);

  const markdown = req.body.markdown;
  const oldMarkdown = req.body.oldMarkdown;


  const change = {};
  change["markdown" + lang] = markdown;
  change.old = {};
  change.old["markdown" + lang] = oldMarkdown;
  series([
    (cb) => article.checkFeatureImageChanges(change, cb),
    (cb) => article.setAndSave(req.user, change, cb)
  ], function(err) {
    if (err) return answerSaveError(req, res, next, article, err);
    // inline editors in the blog views save in the background; they get the
    // new state of the text (e.g. no longer an automated translation) from
    // the model instead of deciding it themselves, and the text as stored
    // (trimmed): their next save has to send it as the old text
    if (req.xhr) {
      delete article._lastChange;
      return article.calculateDerivedFromChanges(function(err) {
        if (err) return next(err);
        res.json({ markdown: article["markdown" + lang] || "", state: article.translationState(lang) });
      });
    }
    redirectBack(req, res);
  });
}

function postReviewChange(req, res, next) {
  debug("postReviewChange");


  const lang = req.params.lang;
  const article = req.article;
  assert(article);
  const object = {};

  object["markdown" + lang] = req.body.markdown;


  article.reviewChanges(req.user, object, function(err) {
    if (err) return answerSaveError(req, res, next, article, err);
    redirectBack(req, res);
  });
}

function postEditComment(req, res, next) {
  debug("postEditComment");

  const number = req.params.number;
  const article = req.article;
  assert(article);

  const comment = req.body.comment;
  const returnToUrl = htmlroot + "/article/" + article.id;


  article.editComment(req.user, number, comment, function(err) {
    debug("postNewComment->setValues->addComment");
    if (err) {
      return next(err);
    }
    if (req.query.reload === "false") {
      res.end("OK");
    } else {
      res.redirect(returnToUrl);
    }
  });
}

function markCommentRead(req, res, next) {
  debug("markCommentRead");

  const number = req.query.index;



  const article = req.article;
  assert(article);
  article.markCommentRead(req.user, number, function(err) {
    debug("markCommentRead->markCommentRead");
    if (err) {
      return next(err);
    }
    let returnToUrl  = htmlroot + "/article/" + article.id;

    returnToUrl = sameHostReferer(req) ?? returnToUrl;
    if (req.query.reload === "false") {
      res.end("OK");
    } else {
      res.redirect(returnToUrl);
    }
  });
}



function doAction(req, res, next) {
  debug("doAction");

  const action = req.params.action;
  const tag = req.params.tag;

  if (!["setVote", "unsetVote"].includes(action)) return next(Object.assign(new Error(action + " is unknown"), { status: BAD_REQUEST }));


  const article = req.article;
  assert(article);

  article[action](req.user, tag, function(err) {
    debug("doAction->%s callback", action);
    if (err) {
      return next(err);
    }
    res.end("OK");
  });
}
/**
 * Readability view of an external page for the editor (button next to a
 * link): JSON with the extracted article, its HTML sanitized. Errors are
 * answered as plain text with status 200 (the page script shows them).
 * @param {object} req express request, query `link` is the page
 * @param {object} res express response
 */
function getExternalText(req, res) {
  debug("getExternalText");
  const link = req.query.link;
  if (!link) return res.type("text/plain").end("No Link Found");
  fetchExternalPage(link).then(function(html) {
    const doc = new JSDOM(html, link);
    const article = new Readability(doc.window.document).parse();
    if (!article || !article.content) {
      return res.type("text/plain").end("Readability Failed for " + link);
    }
    // Readability does not sanitize. Besides scripts the page must not bring
    // attributes that OSMBC's own scripts and styles react to (data-*, id,
    // class …), so only these are let through.
    const content = createDOMPurify(doc.window).sanitize(article.content, {
      ALLOWED_ATTR: ["href", "src", "alt", "title", "width", "height", "colspan", "rowspan", "lang", "dir"],
      ALLOW_DATA_ATTR: false,
      ALLOW_ARIA_ATTR: false,
      FORBID_TAGS: ["form", "input", "button", "select", "textarea", "style"]
    });
    res.json({ title: article.title, content, textContent: article.textContent });
  }).catch(function(err) {
    res.type("text/plain").end(err.message);
  });
}

function createArticle(req, res, next) {
  debug("createArticle");


  const placeholder = configModule.getPlaceholder();
  const proto = {};
  if (typeof (req.query.blog) !== "undefined") {
    proto.blog = blogModule.sanitizeBlogKey(req.query.blog);
  }
  if (typeof (req.query.categoryEN) !== "undefined") {
    proto.categoryEN = req.query.categoryEN;
  }

  series([
    function calculateWN(callback) {
      debug("createArticle->calculatenWN");
      // Blog Name is defined, so nothing to calculate
      if (proto.blog) return callback();
      blogModule.findOne({ status: "open" }, { column: "name", desc: false },
        function calculateWNResult(err, blog) {
          if (err) return callback(err);
          debug("createArticle->calculateWNResult");
          if (blog) {
            if (typeof (proto.blog) === "undefined") {
              proto.blog = blog.name;
            }
          }
          callback();
        });
    }
  ],
  function finalFunction(err) {
    debug("createArticle->finalFunction");
    if (err) return next(err);
    assert(res.rendervar);
    res.set("content-type", "text/html");
    res.render("collect", {
      layout: res.rendervar.layout,
      search: "",
      placeholder: placeholder,
      showCollect: true,
      categories: blogModule.getCategories()
    });
  }
  );
}


async function searchArticles(req, res) {
  debug("search");
  const search = req.query.search || "";
  // the menu entry opens the page without a search
  const pageOf = (total) => pagingFor(req, { path: "/article/search", total: total, perPage: ARTICLES_PER_PAGE });
  const found = (search === "") ? { articles: null, links: [] } : await searchArticlePage(search, pageOf);

  assert(res.rendervar);
  res.render("collect", {
    layout: res.rendervar.layout,
    search: search,
    show: req.query.show || "15",
    foundArticles: found.articles,
    paging: found.paging,
    searchedLinks: found.links,
    renderer: blogRenderer.createRenderer("HTML", null, { target: "editor" }),
    placeholder: { categories: {} },
    showCollect: false,
    categories: blogModule.getCategories()
  });
}


// Link check for the page (osmbc_staff.js checkAllLinks): footnote anchors
// against the database, http(s) links through model/link.js (stored check,
// a new request only for unknown or stale urls). Guests get "OK".
function urlExist(req, res) {
  debug("urlExists");
  let urls = req.body.urls;
  if (!urls) return req.next(new Error("Expected parameter urls"));
  if (typeof urls === "string") urls = [urls];
  if (!Array.isArray(urls)) return req.next(new Error("Expected parameter urls as array"));
  const result = {};
  const toCheck = [];

  each(urls,
    (url, callback) => {
      if (ANCHOR_RE.test(url)) {
        return checkAnchor(url, null, function(err, status) {
          if (err) return callback(err);
          result[url] = status;
          return callback();
        });
      }
      // Do not test google translate links
      // this test is generating to much false positive
      if (req.user.access === "guest" || url.search(".translate.goog/") > 0) {
        result[url] = "OK";
        return callback();
      }
      toCheck.push(url);
      return callback();
    },
    function final(err) {
      if (err) return req.next(err);
      linkModule.checkUrls(toCheck, function(err, checked) {
        if (err) return req.next(err);
        res.json(Object.assign(result, checked));
      });
    }
  );
}


// Lets the editor check a Picture article's feature image before saving,
// so a rejected save does not throw away the typed text.
function checkFeatureImage(req, res, next) {
  debug("checkFeatureImage");
  featureImage.checkFeatureImage(req.body.markdown, function(err, result) {
    if (err) return next(err);
    res.json({ result: result });
  });
}


// The articles of a blog (or of all), filtered by the state of a text with
// the rule the blog's status counts use (Article.textStatus). Only the
// articles of the page are loaded completely.
async function findListPage({ blog, writtenLang, unwrittenLang }, pageOf) {
  const search = (blog === undefined) ? {} : { blog: blog };
  const order = (blog === "Trash") ? { column: "id", desc: true } : { column: "title" };
  if (typeof writtenLang !== "string" && typeof unwrittenLang !== "string") {
    const paging = pageOf(await countArticles(search));
    const articles = await articleModule.find(search, { ...order, limit: paging.limit, offset: paging.offset });
    return { articles, paging };
  }
  let found = await findTextStates(search, order);
  if (typeof writtenLang === "string") found = found.filter((article) => article.textStatus(writtenLang) === "written");
  if (typeof unwrittenLang === "string") found = found.filter((article) => article.textStatus(unwrittenLang) === "unwritten");
  const paging = pageOf(found.length);
  const ids = found.slice(paging.offset, paging.offset + paging.limit).map((article) => article.id);
  return { articles: await findArticlesByIds(ids), paging };
}

// lists that come complete from the database (few articles)
function cutPage(articles, pageOf) {
  const paging = pageOf(articles.length);
  return { articles: articles.slice(paging.offset, paging.offset + paging.limit), paging };
}

async function renderList(req, res) {
  debug("renderList");
  req.session.articleReturnTo = req.originalUrl;
  const { user, property, writtenLang, unwrittenLang } = req.query;
  const blog = blogModule.sanitizeBlogKey(req.query.blog);
  const pageOf = (total) => pagingFor(req, { path: "/article/list", total: total, perPage: ARTICLES_PER_PAGE });

  let list;
  if (typeof user === "string" && typeof property === "string") {
    // who changed what, from the statistic of a blog
    list = cutPage(await promisify(articleModule.findUserEditFieldsArticles)(blog, user, property), pageOf);
  } else if (req.query.myArticles === "true") {
    const lang = req.user.getWorkingLanguages(req.mobileView)[0];
    list = cutPage(await promisify(articleModule.findEmptyUserCollectedArticles)(lang, req.user.displayName), pageOf);
  } else {
    list = await findListPage({ blog, writtenLang, unwrittenLang }, pageOf);
  }

  assert(res.rendervar);
  res.set("content-type", "text/html");
  res.render("articlelist", {
    layout: res.rendervar.layout,
    articles: list.articles,
    paging: list.paging
  });
}


function fixMarkdownLinks(string) {
  let r = string;
  r = r.replace(/(\b)\[/g, "$1 \[");
  r = r.replace(/\)(\b)/g, "\) $1");
  r = r.replace(/\] \(/g, "\]\(");
  return r;
}


// Answers the translated markdown as plain text. A failure has an error
// status, so the page never takes the message for a translation.
function translateWithPlugin(translatePlugin) {
  return function(req, res) {
    debug("translateWithPlugin %s", translatePlugin);

    if (!translator[translatePlugin].active()) {
      return res.status(SERVICE_UNAVAILABLE).type("text/plain").send("No license for " + translator[translatePlugin].name + " configured");
    }

    const options = {
      fromLang: req.params.fromLang,
      toLang: req.params.toLang,
      text: req.body.text
    };
    translator[translatePlugin].translate(options, function(err, result) {
      if (err) return res.status(BAD_GATEWAY).type("text/plain").send(err.message);
      return res.type("text/plain").send(result);
    });
  };
}


// One log line per failed draft, else the cause is lost: where, server of the
// link, status of the page or of Claude, message
function logDraftError(req, err) {
  const place = (req.article) ? "article " + req.article.id : "collect";
  const url = req.body.url;
  const host = (URL.canParse(url)) ? new URL(url).host : "no valid url";
  const status = err.response?.status ?? err.status ?? err.code ?? "none";
  const line = "FirstDraft failed: " + place + " " + req.params.lang + ", " + host + ", status " + status + ": " + err.message;
  config.logger.warn(line.replace(/[\r\n]+/g, " "));
}

// input and conflict errors from the model keep their status; everything
// else (page not loadable, Claude failed) is a 502, also when the error
// carries the status of the external page
function sendDraftError(req, res, err) {
  logDraftError(req, err);
  const status = ([BAD_REQUEST, NOT_FOUND, CONFLICT].includes(err.status)) ? err.status : BAD_GATEWAY;
  res.status(status).type("text/plain").send(err.message);
}

/**
 * Collect page: a draft with working title and category as JSON
 * { markdown, title, category }. The draft is kept in the session; when the
 * article is created (postArticle), it is saved as ClaudeAI first.
 * @param {object} req express request, body { url, blog }
 * @param {object} res express response
 */
function postFirstDraft(req, res) {
  debug("postFirstDraft");
  if (!firstDraft.isVisibleFor(req.user)) {
    return res.status(FORBIDDEN).type("text/plain").send("First Draft is not enabled for " + req.user.OSMUser);
  }
  const lang = req.params.lang;
  firstDraft.draftForCollect(req.user, { lang: lang, url: req.body.url, blog: req.body.blog })
    .then((draft) => {
      req.session.firstDraft = { url: req.body.url, lang: lang, markdown: draft.markdown, model: draft.model };
      res.json(draft);
    })
    .catch((err) => sendDraftError(req, res, err));
}

/**
 * Article page: the draft is saved into the article as ClaudeAI, the answer
 * is JSON { markdown, model, modelName }: the saved markdown and the model
 * that wrote it.
 * @param {object} req express request with req.article, body { url, old }
 * @param {object} res express response
 */
function postArticleFirstDraft(req, res) {
  debug("postArticleFirstDraft");
  if (!firstDraft.isVisibleFor(req.user)) {
    return res.status(FORBIDDEN).type("text/plain").send("First Draft is not enabled for " + req.user.OSMUser);
  }
  firstDraft.draftIntoArticle(req.user, req.article, { lang: req.params.lang, url: req.body.url, old: req.body.old })
    .then((draft) => res.json(draft))
    .catch((err) => sendDraftError(req, res, err));
}

// The draft made on the collect page, if the new article is for its link.
// Taken out of the session in any case: it belongs to one collect page.
function takeCollectedDraft(req) {
  const draft = req.session?.firstDraft;
  if (req.session) delete req.session.firstDraft;
  if (!draft || typeof req.body.collection !== "string") return null;
  return (req.body.collection.includes(draft.url)) ? draft : null;
}


// Review list of guest submissions (Article.isOpenGuestSubmission): accept
// into an open blog with a category, or deny with a comment to the guest.
// The votes with displayInGuestList (config `votes`) show the editors' opinion.
function renderGuestSubmissions(req, res, next) {
  debug("renderGuestSubmissions");
  articleModule.findOpenGuestSubmissions(function(err, articles) {
    if (err) return next(err);
    const layout = res.rendervar.layout;
    const blogs = [...layout.listOfOpenBlog, ...layout.editBlog];
    const categories = (blogs.length > 0) ? blogs[0].getCategories() : blogModule.getCategories();
    const votes = configModule.getConfig("votes");
    res.render("guestSubmissions", {
      layout: layout,
      articles: articles,
      votes: Array.isArray(votes) ? votes.filter((vote) => vote.displayInGuestList) : [],
      blogs: blogs,
      categories: categories.filter((c) => c.EN !== UNPUBLISHED && c.EN !== NO_CATEGORY_YET),
      reasons: UNPUBLISH_REASONS
    });
  });
}

function postAcceptGuestSubmission(req, res, next) {
  debug("postAcceptGuestSubmission");
  const choice = { blog: req.body.blog, categoryEN: req.body.categoryEN };
  req.article.acceptGuestSubmission(req.user, choice, function(err) {
    if (err) return next(err);
    res.redirect(htmlroot + "/article/guest");
  });
}

function postDenyGuestSubmission(req, res, next) {
  debug("postDenyGuestSubmission");
  const answer = { reason: req.body.reason, comment: req.body.comment };
  req.article.denyGuestSubmission(req.user, answer, function(err) {
    if (err) return next(err);
    res.redirect(htmlroot + "/article/guest");
  });
}


// Guests only get articles they may work on (Article.isOpenForGuest);
// routes without an article (collect, search) pass.
function requireOpenForGuest(req, res, next) {
  if (!req.article) return next();
  if (req.article.isOpenForGuest(req.user.OSMUser)) return next();
  res.status(FORBIDDEN).send("This article is not allowed for guests");
}

const allowFullAccess = auth.checkRole("full");
const allowGuestAccess = auth.checkRole(["full", "guest"], [null, requireOpenForGuest]);


// And configure router to use render Functions
router.get("/list", allowFullAccess, renderList);
router.get("/guest", allowFullAccess, renderGuestSubmissions);
router.get("/create", allowGuestAccess, createArticle);
router.get("/searchandcreate", allowGuestAccess, searchAndCreate);
router.get("/search", allowFullAccess, searchArticles);
router.post("/create", allowGuestAccess, postArticle);
router.post("/translate/deeplPro/:fromLang/:toLang", allowFullAccess, translateWithPlugin("deeplPro"));
router.post("/translate/copy/:fromLang/:toLang", allowFullAccess, translateWithPlugin("copy"));
// who may use it decides FirstDraftConfig.visibleFor (also guests)
router.post("/firstdraft/:lang", allowGuestAccess, postFirstDraft);
router.post("/:article_id/firstdraft/:lang", allowGuestAccess, postArticleFirstDraft);
router.post("/urlexist", allowGuestAccess, urlExist);
router.post("/checkfeatureimage", allowFullAccess, checkFeatureImage);
router.get("/readability", allowFullAccess, getExternalText);

router.param("article_id", getArticleFromID);

router.get("/:article_id", allowGuestAccess, renderArticleId);
router.get("/:article_id/votes", allowFullAccess, renderArticleIdVotes);
router.get("/:article_id/commentArea", allowGuestAccess, renderArticleIdCommentArea);

router.get("/:article_id/:votename", allowFullAccess, renderArticleIdVotesBlog);
// change data: POST only, so a link on another site can't trigger them
router.post("/:article_id/markCommentRead", allowGuestAccess, markCommentRead);
router.post("/:article_id/:action.:tag", allowFullAccess, doAction);


router.post("/:article_id/addComment", allowGuestAccess, postNewComment);
router.post("/:article_id/setMarkdown/:lang", allowFullAccess, postSetMarkdown);
router.post("/:article_id/reviewChange/:lang", allowFullAccess, postReviewChange);
router.post("/:article_id/editComment/:number", allowGuestAccess, postEditComment);
router.post("/:article_id", allowFullAccess, postArticle);
router.post("/:article_id/notranslation", allowFullAccess, postArticleNoTranslation);
router.post("/:article_id/acceptGuest", allowFullAccess, postAcceptGuestSubmission);
router.post("/:article_id/denyGuest", allowFullAccess, postDenyGuestSubmission);
router.post("/:article_id/witholdvalues", allowGuestAccess, postArticleWithOldValues);




const _router = router;
export { _router as router };

const fortestonly = {};
fortestonly.getArticleFromID = getArticleFromID;
fortestonly.fixMarkdownLinks = fixMarkdownLinks;

const articleRouter = {
  fortestonly: fortestonly,
  router: router

};

export default articleRouter;
