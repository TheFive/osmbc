
// Exported Functions and prototypes are defined at end of file


import { series, each, eachSeries } from "async";
import { strict as assert } from "assert";
import { CONFLICT, BAD_REQUEST, FORBIDDEN } from "http-status-codes";
import _debug from "debug";



import config from "../config.js";
import language from "../model/language.js";

import util from "../util/util.js";
import { parseCommentIndex } from "../util/commentIndex.js";
import featureImage from "../util/featureImage.js";

import messageCenter from "../notification/messageCenter.js";
import blogModule, { findOne as __findOne } from "../model/blog.js";
import logModule from "../model/logModule.js";
import configModule from "../model/config.js";
import pgMap from "../model/pgMap.js";
import translator from "../model/translator.js";
import { checkArticleTypes, checkArticleLengths, checkCommentText } from "./articleFields.js";
import { mentionsUser } from "./mentions.js";
import { generalLinkFilter } from "./generalLinks.js";
import { NO_CATEGORY_YET, UNPUBLISHED, UNPUBLISH_REASONS, UNPUBLISH_REASON_TEXTS } from "./specialCategories.js";
import { GUEST, TRASH, FUTURE, TBC, isSpecialBlog } from "./specialBlogs.js";

const debug = _debug("OSMBC:model:article");




const htmlRoot      = config.htmlRoot();
const url = config.url();




/**
 * Sets "no translation" in `data` for every language that is closed or
 * exported in `targetBlog` and would stay empty for the article. Called
 * when an article arrives in a blog (created or moved there): nobody can
 * write those languages any more, and an empty article would warn in their
 * preview and block nothing that could still be fixed (issue #1133).
 * Changes `data` in place; does nothing without a target blog.
 * @param {object} article the article before the change
 * @param {object|null} targetBlog the blog the article moves to
 * @param {object} data the changes passed to setAndSave
 */
function addNoTranslationForClosedLanguages(article, targetBlog, data) {
  if (!targetBlog) return;
  for (const lang in language.getLanguages()) {
    if (targetBlog["close" + lang] !== true && targetBlog["exported" + lang] !== true) continue;
    const md = (typeof data["markdown" + lang] === "string") ? data["markdown" + lang] : article["markdown" + lang];
    if (typeof md === "string" && md.trim() !== "") continue;
    data["markdown" + lang] = "no translation";
  }
}

/**
 * An error for the caller with an HTTP status.
 * @param {number} status HTTP status code
 * @param {string} message text shown to the user
 * @returns {Error} the error
 */
function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

/** Fields a guest may change besides the texts: what the article page offers them. */
const GUEST_EDITABLE_FIELDS = ["title", "collection"];

/**
 * Tells whether a guest may change `field`: title, collection and the text
 * of a configured language. Everything else (blog, category, position,
 * unpublish reason, comment state …) is decided by editors.
 * @param {string} field name of the article field
 * @returns {boolean} true if a guest may change it
 */
function isGuestEditable(field) {
  if (GUEST_EDITABLE_FIELDS.includes(field)) return true;
  if (!field.startsWith("markdown")) return false;
  return language.checkLanguage(field.substring("markdown".length)) === null;
}

/**
 * Tells whether `data` would change `field` of `article`; unchanged values
 * and empty values for unset fields are no change (forms send them).
 * @param {object} article the article before the change
 * @param {object} data the changes passed to setAndSave
 * @param {string} field the field to look at
 * @returns {boolean} true if the field would change
 */
function changesField(article, data, field) {
  const value = data[field];
  if (typeof value === "undefined") return false;
  if (isSameValue(value, article[field])) return false;
  return !(value === "" && typeof article[field] === "undefined");
}

/**
 * Tells whether `field` of setAndSave's data is no article content: the
 * version always, the first collector only on a guest's new article (the
 * router sets it to the guest).
 * @param {string} field key in setAndSave's data
 * @param {boolean} isNew true for a guest's new article
 * @returns {boolean} true if the key needs no guest check
 */
function isGuestMetaKey(field, isNew) {
  if (field === "version") return true;
  return isNew && ["blog", "categoryEN", "firstCollector"].includes(field);
}

/**
 * Guests submit into the guest blog: an editor picks blog and category when
 * accepting the submission (acceptGuestSubmission). A new article of a
 * guest gets them set here, whatever the form sent. Otherwise a guest may
 * change only title, collection and texts (isGuestEditable); any other
 * changed field is refused, so a guest who may open an article (own
 * submission, mentioned in a comment) cannot move it, unpublish it or
 * change its position in the issue. Changes `data` in place.
 * @param {object} user the user saving
 * @param {object} article the article before the change
 * @param {object} data the changes passed to setAndSave
 * @returns {Error|null} error with status 403 if a guest changes another field
 */
function applyGuestRules(user, article, data) {
  if (user.access !== "guest") return null;
  const isNew = !article.blog;
  if (isNew) {
    data.blog = GUEST;
    data.categoryEN = NO_CATEGORY_YET;
  }
  for (const field in data) {
    if (isGuestEditable(field) || isGuestMetaKey(field, isNew)) continue;
    if (!changesField(article, data, field)) continue;
    return httpError(FORBIDDEN, "Guests can not change the " + field + " of an article.");
  }
  return null;
}

/**
 * Checks the language of every `markdown<lang>` key in `data`: a text for
 * a language that is not configured would be stored but never shown.
 * @param {object} data the changes passed to setAndSave / reviewChanges
 * @returns {Error|null} error with status 400 for an unknown language
 */
function checkMarkdownLanguages(data) {
  for (const field in data) {
    if (!field.startsWith("markdown")) continue;
    const error = language.checkLanguage(field.substring("markdown".length));
    if (error) return error;
  }
  return null;
}

// Blogs without a record an article may be moved to; Guest only by the
// guest rules (a guest's new article), Trash only when unpublished.
const SPECIAL_TARGETS = [FUTURE, TBC, TRASH];
const TARGET_STATUS = ["open", "edit"];

/**
 * Checks the blog an article moves to: one of the special targets, or an
 * existing blog that is open or in edit (closed issues are published,
 * trashed blogs gone). The article page offers only those.
 * @param {string} name the blog name from the request
 * @param {object|null} target the blog record of that name
 * @param {boolean} isGuestSubmission true for a guest's new article
 * @returns {Error|null} error with status 400 (unknown) or 409 (wrong status)
 */
function checkBlogTarget(name, target, isGuestSubmission) {
  if (name === GUEST) return isGuestSubmission ? null : httpError(CONFLICT, "Articles can not be moved into the guest submissions.");
  if (SPECIAL_TARGETS.includes(name)) return null;
  if (!target) return httpError(BAD_REQUEST, "Unknown blog >" + name + "<.");
  if (!TARGET_STATUS.includes(target.status)) return httpError(CONFLICT, "Blog " + name + " is " + target.status + ", articles can not be moved there.");
  return null;
}

/**
 * Checks a category against the categories of the blog the article is in
 * after the change (the global list for blogs without a record).
 * @param {string} categoryEN the category from the request
 * @param {object|null} blog the blog record, null for special blogs
 * @returns {Error|null} error with status 400 for an unknown category
 */
function checkCategory(categoryEN, blog) {
  if (categoryEN === UNPUBLISHED || categoryEN === NO_CATEGORY_YET) return null;
  const categories = blog ? blog.getCategories() : blogModule.getCategories();
  if (categories.some((c) => c.EN === categoryEN)) return null;
  return httpError(BAD_REQUEST, "Unknown category >" + categoryEN + "<.");
}

/**
 * Checks an unpublish reason: empty or one of UNPUBLISH_REASONS.
 * @param {string} reason the reason from the request
 * @returns {Error|null} error with status 400 for another value
 */
function checkUnpublishReason(reason) {
  if (reason === "" || UNPUBLISH_REASONS.includes(reason)) return null;
  return httpError(BAD_REQUEST, "Unknown reason >" + reason + "<.");
}

/**
 * Checks a position: "" (none), "0" (first) or the id of another article
 * in the same blog.
 * @param {object} article the article that gets the position
 * @param {string} predecessorId the value from the request
 * @param {string} blogName the blog of the article after the change
 * @param {Function} callback called with an error (400) or nothing
 * @returns {undefined}
 */
function checkPredecessor(article, predecessorId, blogName, callback) {
  if (predecessorId === "" || predecessorId === "0") return callback();
  if (!/^[1-9][0-9]*$/.test(String(predecessorId)) || String(predecessorId) === String(article.id)) {
    return callback(httpError(BAD_REQUEST, "Unknown predecessor >" + predecessorId + "<."));
  }
  findById(predecessorId, function(err, predecessor) {
    if (err) return callback(err);
    if (!predecessor || predecessor.blog !== blogName) return callback(httpError(BAD_REQUEST, "Unknown predecessor >" + predecessorId + "<."));
    return callback();
  });
}

/**
 * Checks the values of an editor's save that the page offers as choices:
 * blog, category, position and unpublish reason. Only changed fields are
 * checked, so old data stays saveable. Blog sync (setAndSaveFromSync)
 * writes values of another instance and skips this.
 * @param {object} article the article before the change, `_blog` loaded
 * @param {object} data the changes passed to setAndSave
 * @param {object|null} target the blog record of data.blog, if it changes
 * @param {boolean} isGuestSubmission true for a guest's new article
 * @param {Function} callback called with an error (400/409) or nothing
 * @returns {undefined}
 */
function checkChoices(article, data, target, isGuestSubmission, callback) {
  const blogChanges = changesField(article, data, "blog");
  if (blogChanges) {
    const error = checkBlogTarget(data.blog, target, isGuestSubmission);
    if (error) return callback(error);
  }
  const blogName = blogChanges ? data.blog : article.blog;
  const blog = blogChanges ? target : article._blog;
  if (changesField(article, data, "categoryEN") && !isGuestSubmission) {
    const error = checkCategory(data.categoryEN, blog);
    if (error) return callback(error);
  }
  if (changesField(article, data, "unpublishReason")) {
    const error = checkUnpublishReason(data.unpublishReason);
    if (error) return callback(error);
  }
  if (!changesField(article, data, "predecessorId")) return callback();
  checkPredecessor(article, String(data.predecessorId), blogName, callback);
}

/**
 * Checks a vote name against the config `votes` (the buttons the page shows).
 * @param {string} voteName the name from the request
 * @returns {Error|null} error with status 400 for an unknown vote
 */
function checkVoteName(voteName) {
  const votes = configModule.getConfig("votes") || [];
  if (typeof voteName === "string" && votes.some((vote) => vote.name === voteName)) return null;
  return httpError(BAD_REQUEST, "Unknown vote >" + voteName + "<.");
}

/**
 * Checks a list of language ids from a request.
 * @param {*} languages the value to check
 * @returns {Error|null} error with status 400 if it is not an array of known languages
 */
function checkLanguageList(languages) {
  if (!Array.isArray(languages)) {
    const error = new Error("Language list expected");
    error.status = BAD_REQUEST;
    return error;
  }
  for (const lang of languages) {
    const error = language.checkLanguage(lang);
    if (error) return error;
  }
  return null;
}

// Browsers submit textarea line breaks as \r\n, texts written by the server
// (e.g. "Translate whole blog") have \n. setAndSave stores \n only.
function normaliseText(value) {
  return (typeof value === "string") ? value.replace(/\r\n/g, "\n").trim() : value;
}

// A form resubmits every language it shows, so an unchanged text must not
// count as a change, or the editor becomes its last author and the
// auto-translation marker is lost (#1187). Texts stored before #1187 may
// still hold \r\n, so the stored value is normalised for the comparison too.
function isSameValue(newValue, oldValue) {
  return newValue === oldValue || newValue === normaliseText(oldValue);
}

// Whether a field was changed since the user opened the page: the stored
// value is no longer the one the form was loaded with.
function isChangedSince(storedValue, oldValue) {
  const withLf = (value) => (typeof value === "string") ? value.replace(/\r\n/g, "\n") : value;
  if (storedValue) return withLf(storedValue) !== withLf(oldValue);
  return typeof storedValue === "undefined" && oldValue !== "";
}

/**
 * Checks a save without version: every changed field needs its value from
 * before (`data.old`), and that must still be the stored one. Takes unchanged
 * fields out of `data`.
 * @param {object} article the article as stored
 * @param {object} data the changes passed to setAndSave
 * @param {string} [comment] the comment sent along, not saved either
 * @returns {Error|null} 400 if an old value is missing, else 409 with the first
 *   conflict in `message` and `detail` (API) and all of them in `conflict`
 *   (conflict page): `{ fields: [{ field, oldValue, databaseValue, newValue }],
 *   unsaved: { field: value }, comment }`
 */
function checkOldValues(article, data, comment) {
  const conflicts = [];
  const unsaved = {};
  for (const k in data) {
    if (k === "old") continue;
    if (data.old && data.old[k] === data[k]) {
      delete data.old[k];
      delete data[k];
      continue;
    }
    if (!data.old || typeof (data.old[k]) === "undefined") return httpError(BAD_REQUEST, "No Version and no History Value for <" + k + "> given");
    if (isChangedSince(article[k], data.old[k])) {
      conflicts.push({ field: k, oldValue: data.old[k], databaseValue: article[k], newValue: data[k] });
    } else {
      unsaved[k] = data[k];
    }
  }
  if (conflicts.length === 0) return null;
  const { field, ...detail } = conflicts[0];
  const error = httpError(CONFLICT, "Field " + field + " already changed in DB");
  error.detail = detail;
  error.conflict = { fields: conflicts, unsaved, comment };
  return error;
}

class Article {
  constructor(proto) {
    debug("Article constructor");
    this.id = 0;
    for (const k in proto) {
      this[k] = proto[k];
    }
  }

  getTable() {
    return "article";
  }

  // return mention in comments of article
  // user == User is mentioned
  // language == lang1 or lang2 or all is mentioned
  // other == there is a comment, but no mentioning
  // null There is no comment.
  getCommentMention(userName, lang1, lang2) {
    debug("Article.prototype.getCommentMention");

    // No Type Check, Variables can be empty.
    if (this.commentStatus === "solved") return null;
    let comment = this.comment;
    if (this.commentList) {
      for (let i = 0; i < this.commentList.length; i++) {
        comment += " " + this.commentList[i].text;
      }
    }
    if (!comment) return null;
    if (userName && mentionsUser(comment, userName)) return "user";

    if (lang1 && util.mentions(comment, lang1)) return "language";
    if (lang2 && util.mentions(comment, lang2)) return "language";
    if (util.mentions(comment, "all")) return "language";
    if (this.comment || (this.commentList && this.commentList.length > 0)) return "other";
    return null;
  }

  isMentioned(what, includeAll) {
    debug("Article.prototype.isMentioned");
    if (typeof (includeAll) === "undefined") includeAll = false;

    if (this.commentStatus === "solved") return null;
    let comment = this.comment;
    if (this.commentList) {
      for (let i = 0; i < this.commentList.length; i++) {
        comment += " " + this.commentList[i].text;
      }
    }
    if (!comment) return null;
    if (what && util.mentions(comment, what)) return true;
    if (includeAll && util.mentions(comment, "all")) return true;
    return false;
  }

  /**
   * Tells whether a guest may open, change and comment on this article:
   * they collected it, or a comment mentions them (e.g. an editor asks
   * them something). Full users need no such check.
   * @param {string} OSMUser name of the guest
   * @returns {boolean} true if the guest may work on the article
   */
  isOpenForGuest(OSMUser) {
    if (this.firstCollector === OSMUser) return true;
    if (!Array.isArray(this.commentList)) return false;
    return this.commentList.some((comment) => mentionsUser(comment.text, OSMUser));
  }

  /**
   * An editor takes a guest submission into an issue: the article moves
   * from the guest blog into `blogName` (open or in edit) with the category
   * `categoryEN`. Errors carry a status: 403 for anyone but a full user,
   * 409 if the article is not (any more) in the guest blog, 400 for an
   * unknown blog, a blog not open or in edit, or a category the blog does
   * not have.
   * @param {object} user the accepting editor
   * @param {object} choice `{ blog, categoryEN }` from the review list
   * @param {Function} callback (err)
   */
  acceptGuestSubmission(user, choice, callback) {
    debug("acceptGuestSubmission");
    const self = this;
    const error = self.#checkGuestReview(user);
    if (error) return callback(error);
    const blogName = (choice && typeof choice.blog === "string") ? choice.blog : "";
    const categoryEN = (choice && typeof choice.categoryEN === "string") ? choice.categoryEN : "";
    __findOne({ name: blogName }, function (err, blog) {
      if (err) return callback(err);
      if (!blog || (blog.status !== "open" && blog.status !== "edit")) {
        return callback(httpError(BAD_REQUEST, "Blog " + blogName + " is not open for new articles."));
      }
      const known = blog.getCategories().some((c) => c.EN === categoryEN);
      if (!known || categoryEN === UNPUBLISHED || categoryEN === NO_CATEGORY_YET) {
        return callback(httpError(BAD_REQUEST, "Choose a category of " + blogName + "."));
      }
      self.setAndSave(user, { version: self.version, blog: blogName, categoryEN: categoryEN }, callback);
    });
  }

  /**
   * An editor turns down a guest submission: it is unpublished with
   * `reason` (one of UNPUBLISH_REASONS) and stays in the guest blog. The
   * comment, addressed to the guest, is required: it tells the guest why.
   * Errors carry a status like acceptGuestSubmission (403, 409, 400 for
   * an unknown reason or an empty comment).
   * @param {object} user the editor
   * @param {object} answer `{ reason, comment }` from the review list
   * @param {Function} callback (err)
   */
  denyGuestSubmission(user, answer, callback) {
    debug("denyGuestSubmission");
    const error = this.#checkGuestReview(user);
    if (error) return callback(error);
    const reason = answer && answer.reason;
    const comment = (answer && typeof answer.comment === "string") ? answer.comment.trim() : "";
    if (!UNPUBLISH_REASONS.includes(reason)) return callback(httpError(BAD_REQUEST, "Unknown reason " + reason + "."));
    if (comment === "") return callback(httpError(BAD_REQUEST, "Tell the guest why the submission is denied."));
    const data = {
      version: this.version,
      categoryEN: UNPUBLISHED,
      unpublishReason: reason,
      addComment: "@" + this.firstCollector + " " + comment
    };
    this.setAndSave(user, data, callback);
  }

  /**
   * Whether the article is unpublished: it stays with its blog (or the
   * guest blog) but is never published (reason in `unpublishReason`).
   * @returns {boolean} true for the category UNPUBLISHED
   */
  isUnpublished() {
    return this.categoryEN === UNPUBLISHED;
  }

  /**
   * The unpublish reason in words (UNPUBLISH_REASON_TEXTS), for guests;
   * an unknown reason as it is stored, none as "".
   * @returns {string} the reason in words
   */
  unpublishReasonText() {
    if (!this.unpublishReason) return "";
    return UNPUBLISH_REASON_TEXTS[this.unpublishReason] || this.unpublishReason;
  }

  /**
   * Whether the article still waits for an editor to choose its category.
   * @returns {boolean} true for the category NO_CATEGORY_YET or none
   */
  hasNoCategoryYet() {
    return !this.categoryEN || this.categoryEN === NO_CATEGORY_YET;
  }

  /**
   * Whether this article is a guest submission still waiting for an
   * editor: in the guest blog and not denied.
   * @returns {boolean} true while it waits for accept or deny
   */
  isOpenGuestSubmission() {
    return this.blog === GUEST && !this.isUnpublished();
  }

  #checkGuestReview(user) {
    if (!user || user.access !== "full") return httpError(FORBIDDEN, "Only full editors review guest submissions.");
    if (!this.isOpenGuestSubmission()) return httpError(CONFLICT, "This article is no open guest submission (any more).");
    return null;
  }

  getCommentRead(user) {
    debug("Article.prototype.getCommentUnread");
    if (!this.commentList) return false;
    if (!this.commentRead) return false;
    if (typeof (this.commentRead[user]) === "undefined") return false;
    if (this.commentRead[user] < this.commentList.length - 1) return false;
    return true;
  }

  isChangeAllowed(property) {
    debug("Article.prototype.isChangeAllowed");
    // someone should have set _blog, so that this function can work without callback
    // blog is set to null, so no dependency;
    if (this._blog === null) return true;
    assert.equal(typeof this._blog, "object");
    assert.equal(this.blog, this._blog.name);
    const langlist = language.getLanguages();
    let result = true;
    const self = this;

    switch (property) {
      case "title":
      case "blog":
      case "predecessorId":
      case "collection":
      case "categoryEN":
      case "unpublishReason":
      case "unpublishReference":
        // an open correction is there to fix exactly such things
        if (self._blog.hasOpenCorrection()) break;
        for (const l in langlist) {
          if (self._blog["exported" + l] === true && self["markdown" + l] !== "no translation") result = false;
          if (self._blog["close" + l] === true && self["markdown" + l] !== "no translation") result = false;
        }
        if (self._blog.status === "closed") result = false;
        if (!result) return result;
        break;
      default:
        for (const l in langlist) {
          if (property === "markdown" + l && self._blog.isLanguageLocked(l)) return false;
        }
    }
    return result;
  }

  // Set a Value (List of Values) and store it in the database
  // Store the changes in the change (history table) too.
  // There are 3 parameter
  // user: the user stored in the change object
  // data: the JSON with the changed values
  // callback
  // Logging is written based on an in memory compare
  // the object is written in total
  // There is no version checking on the database, so it is
  /**
   * Saves an editor's (or guest's) changes: checks version or old values,
   * guest rules, languages, the offered choices (blog, category, position,
   * unpublish reason) and the locks, logs every change and stores the
   * article. Errors carry a status (400/403/409).
   * @param {object} user the user saving
   * @param {object} data field name to new value; `version` or `old`
   * @param {Function} callback called with an error or after saving
   * @returns {undefined}
   */
  setAndSave(user, data, callback) {
    return this.#setAndSave(user, data, true, callback);
  }

  /**
   * setAndSave for the blog sync and its rollback: they copy values of
   * another instance (old categories, reasons, positions), so the offered
   * choices are not checked. Version, languages and locks still are.
   * @param {object} user the sync user
   * @param {object} data field name to new value; `version` or `old`
   * @param {Function} callback called with an error or after saving
   * @returns {undefined}
   */
  setAndSaveFromSync(user, data, callback) {
    return this.#setAndSave(user, data, false, callback);
  }

  #setAndSave(user, data, checkOfferedChoices, callback) {
    debug("setAndSave");
    util.requireTypes([user, data, callback], ["object", "object", "function"]);

    const typeError = checkArticleTypes(data);
    if (typeError) return callback(typeError);

    const self = this;
    const isGuestSubmission = user.access === "guest" && !self.blog;

    if (data.comment) return callback(httpError(BAD_REQUEST, "comment in article setAndSave is unsupported"));
    // a new comment is stored with the same save as the other changes, so a
    // failed save stores no comment either (#914)
    const comments = [];
    if (typeof data.addComment === "string" && data.addComment.trim() !== "") comments.push(data.addComment);
    delete data.addComment;
    // the sync copies old texts of another instance, whatever their length
    const lengthError = checkOfferedChoices && (checkArticleLengths(self, data) || (comments.length > 0 && checkCommentText(comments[0])));
    if (lengthError) return callback(lengthError);

    debug("Version of Article %s", self.version);
    debug("Version of dataset %s", data.version);
    if (data.version) {
      if (self.version !== parseInt(data.version)) {
        return callback(httpError(CONFLICT, "Version Number Differs"));
      }
    } else { // no version is given, check all fields for old field
      const conflictError = checkOldValues(self, data, comments[0]);
      if (conflictError) return callback(conflictError);
      delete data.old;
    }

    const guestError = applyGuestRules(user, self, data);
    if (guestError) return callback(guestError);
    const languageError = checkMarkdownLanguages(data);
    if (languageError) return callback(languageError);

    // check to set the commentStatus to open
    if (data.comment && !self.commentStatus) {
      data.commentStatus = "open";
    }

    if (data.categoryEN === UNPUBLISHED || data.blog === "Trash") {
      if ((!data.unpublishReason || data.unpublishReason.trim() === "") &&
        (!self.unpublishReason || self.unpublishReason.trim() === "")) {
        return callback(httpError(BAD_REQUEST, "Missing reason for unpublishing article."));
      }
    }
    if (self.categoryEN !== UNPUBLISHED && data.blog === "Trash") {
      return callback(httpError(CONFLICT, "Only unpublished articles can be moved to trash."));
    }



    let target = null;
    series([
      function checkID(cb) {
        if (self.id === 0) {
          self.save(cb);
        } else cb();
      },
      function loadBlog(cb) {
        if (self._blog) return cb();
        __findOne({ name: self.blog }, function (err, result) {
          if (err) return cb(err);
          self._blog = result;
          return cb();
        });
      },
      function loadTargetBlog(cb) {
        if (!data.blog || data.blog === self.blog || isSpecialBlog(data.blog)) return cb();
        __findOne({ name: data.blog }, function (err, result) {
          if (err) return cb(err);
          target = result;
          return cb();
        });
      },
      function checkOffered(cb) {
        if (!checkOfferedChoices) return cb();
        checkChoices(self, data, target, isGuestSubmission, cb);
      },
      function fillClosedLanguages(cb) {
        addNoTranslationForClosedLanguages(self, target, data);
        return cb();
      },
      function addCommentWhenUnpublished(cb) {
        debug("addCommentWhenUnpublished");
        if (data.categoryEN === UNPUBLISHED || data.blog === "Trash") {
          let text = "#solved because set to --unpublished--.\n\nReason: " + data.unpublishReason;
          if (data.unpublishReference) text += "\n" + data.unpublishReference;
          comments.push(text);
        }
        cb();
      }
    ], function (err) {
      if (err) return callback(err);
      assert(typeof self.id !== "undefined");
      assert(self.id !== 0);
      delete data.version;

      for (const k in data) {
        if (data[k] === undefined) { delete data[k]; continue; }
        data[k] = normaliseText(data[k]);
        if (isSameValue(data[k], self[k])) { delete data[k]; continue; }
        if (data[k] === ""&& typeof (self[k]) === "undefined") { delete data[k]; continue; }

        // all values that not have to be changed are now deleted.
        // Now check, wether deletion is allowed or not.
        if (!self.isChangeAllowed(k)) {
          return callback(httpError(CONFLICT, k + " can not be edited. Blog is already exported."));
        }
      }

      series(
        [function logIt(cb) {
          const oa = create(self);
          // do not wait on email, so put empty callback handler
          messageCenter.global.updateArticle(user, oa, data, cb);
        },
        function putValues(cb) {
          for (const k in data) {
            if (typeof (data[k]) !== "undefined") self[k] = data[k];
          }
          for (let i = 0; i < comments.length; i++) comments[i] = self.#pushComment(user, comments[i]);
          cb();
        }],
        function setAndSaveFinalCB(err) {
          if (err) return callback(err);
          self.save(function (err) {
            if (err) return callback(err);
            // tell about the comments only once they are stored
            series(comments.map((text) => (cb) => messageCenter.global.addComment(user, self, text, cb)), (err) => callback(err));
          });
        });
    });
  }

  // Validates the feature image of a Picture article before an editor saves
  // (the Hugo export takes its featureImage from it, a broken one breaks the
  // Hugo build). Checks every markdown that changes, or every language if
  // the article is just becoming a Picture article.
  // Deliberately NOT part of setAndSave: migration/sync code (api.js,
  // wp-reconcile) has to be able to write old issues with long dead links.
  // callback(err) with err.message as the editor facing explanation.
  checkFeatureImageChanges(changes, callback) {
    debug("checkFeatureImageChanges");
    const self = this;
    const category = changes.categoryEN || self.categoryEN;
    if (category !== "Picture") return callback();
    const categoryChanged = (category !== self.categoryEN);

    function normalise(md) {
      return (typeof md === "string") ? md.replace(/(\r\n)/gm, "\n").trim() : "";
    }
    const langsToCheck = [];
    for (const lang in language.getLanguages()) {
      const changed = changes["markdown" + lang];
      if (typeof changed === "undefined") {
        if (categoryChanged) langsToCheck.push({ lang: lang, md: self["markdown" + lang] });
        continue;
      }
      if (!categoryChanged && normalise(changed) === normalise(self["markdown" + lang])) continue;
      langsToCheck.push({ lang: lang, md: changed });
    }
    eachSeries(langsToCheck, function(item, cb) {
      featureImage.checkFeatureImage(item.md, function(err, result) {
        if (err) return cb(err);
        if (result !== "OK") return cb(httpError(BAD_REQUEST, item.lang + ": " + result));
        return cb();
      });
    }, callback);
  }

  /**
   * Accepts an automatic translation as reviewed ("Mark Auto Translation OK").
   * `data` maps a field (e.g. `markdownDE`) to the text the user saw; it must
   * still match the stored text (line breaks \r\n and \n count as equal),
   * otherwise the callback gets a 409 CONFLICT error. Nothing is changed in the
   * article, only a "Review Change of ..." entry is logged.
   * @param {object} user the reviewing user
   * @param {object} data field name to text shown to the user
   * @param {Function} callback called with an error or after logging
   */
  reviewChanges(user, data, callback) {
    debug("reviewChanges");
    util.requireTypes([user, data, callback], ["object", "object", "function"]);

    const self = this;
    const languageError = checkMarkdownLanguages(data);
    if (languageError) return callback(languageError);

    // browsers submit textarea line breaks as \r\n, compare like setAndSave does
    const normalise = (v) => (typeof v === "string") ? v.replace(/\r\n/g, "\n") : v;
    for (const k in data) {
      if ((self[k] && normalise(self[k]) !== normalise(data[k])) || (typeof (self[k]) === "undefined" && data[k] !== "")) {
        const error = httpError(CONFLICT, "Field " + k + " already changed in DB");
        error.detail = { oldValue: data[k], databaseValue: self[k], Action: "Review Translation Command", field: k };
        error.conflict = { fields: [{ field: k, databaseValue: self[k] }], unsaved: {}, isReview: true };
        return callback(error);
      }
    }
    data.action = "Review Change of " + Object.keys(data);

    series([
      function checkID(cb) {
        debug("reviewChanges->checkId");
        if (self.id === 0) {
          self.save(cb);
        } else cb();
      },
      function loadBlog(cb) {
        debug("reviewChanges->loadBlog");
        if (self._blog) return cb();
        __findOne({ name: self.blog }, function (err, result) {
          if (err) return cb(err);
          self._blog = result;
          return cb();
        });
      }
    ], function (err) {
      debug("reviewChanges->finalCallback");
      if (err) return callback(err);
      assert(typeof self.id !== "undefined");
      assert.notEqual(self.id, 0);
      for (const k in data) {
        // Now check, wether deletion is allowed or not.
        if (k !== "action" && !self.isChangeAllowed(k)) {
          return callback(httpError(CONFLICT, k + " can not be edited. Blog is already exported."));
        }
      }

      const oa = create(self);
      // do not wait on email, so put empty callback handler
      messageCenter.global.updateArticle(user, oa, data, callback);
    });
  }

  // Calculate all links in markdown (final Text) and collection
  // there is no double check for the result
  calculateLinks() {
    debug("calculateLinks");
    let links = [];
    const languageFlags = configModule.getConfig("languageflags");

    const listOfField = ["collection"];
    for (const l in language.getLanguages()) {
      listOfField.push("markdown" + l);
    }
    for (let i = 0; i < listOfField.length; i++) {
      if (typeof (this[listOfField[i]]) !== "undefined") {
        const res = util.getAllURL(this[listOfField[i]]);
        // var res = this[listOfField[i]].match(/(http|ftp|https):\/\/([\w\-_]+(?:(?:\.[\w\-_]+)+))([\w\-\.,@?^=%&amp;:/~\+#]*[\w\-\@?^=%&amp;/~\+#])?/g);
        for (let respoint = 0; respoint < res.length; respoint++) {
          let add = true;
          for (const k in languageFlags) {
            if (res[respoint] === languageFlags[k]) {
              add = false;
              break;
            }
          }
          if (links.indexOf(res[respoint]) >= 0) add = false;
          if (add && res[respoint]) links = links.concat(res[respoint]);
        }
      }
    }
    return links;
  }

  // Calculate a Title with a maximal length for Article
  // The properties are tried in this order
  // a) Title
  // b) Markdown (final Text)
  // c) Collection
  // the maximal length is optional (default is 30)
  // Article.prototype.displayTitle = displayTitle;
  displayTitle(maxlength) {
    if (typeof (maxlength) === "undefined") maxlength = 30;
    let result = "";
    if (typeof (this.title) !== "undefined" && this.title !== "") {
      result = util.shorten(this.title, maxlength);
    } else if (typeof (this.collection) !== "undefined" && this.collection !== "") {
      result = util.shorten(this.collection, maxlength);
    }
    if (result.trim() === "") result = "No Title";
    return result;
  }

  // calculateUsedLinks(callback)
  // Async function to search for each Link in the article in the database
  // callback forwards every error, and as result offers an
  // object map, with and array of Articles for each shortened link
  calculateUsedLinks(options, callback) {
    debug("calculateUsedLinks");
    // Get all Links in this article
    if (typeof options === "function") {
      callback = options;
      options = {};
    }
    const usedLinks = this.calculateLinks();
    const self = this;

    const articleReferences = {};
    articleReferences.count = 0;

    if ((this.categoryEN === "Upcoming Events") || (this.categoryEN === "Releases")) {
      return callback(null, articleReferences);
    }
    const isIgnored = options.ignoreStandard ? generalLinkFilter() : () => false;

    // For each link, search in DB on usage
    each(usedLinks,
      function forEachUsedLink(item, cb) {
        debug("forEachUsedLink");
        if (isIgnored(item)) return cb();
        const reference = item;

        // shorten HTTP / HTTPS links by the leading HTTP(s)
        // if (reference.substring(0,5) == "https") reference = reference.substring(5,999);
        // if (reference.substring(0,4) == "http") reference = reference.substring(4,999);
        // search in the full Module for the link
        fullTextSearch(reference, { column: "blog", desc: true }, function (err, result) {
          debug("fullTextSearch Result");
          if (err) {
            result = [];
            // eslint-disable-next-line object-curly-spacing
            result.add({id: 0, blog: "Error"});
            return cb(err);
          }
          if (result) {
            for (let i = result.length - 1; i >= 0; i--) {
              let dropIt = false;
              if (result[i].id === self.id) dropIt = true;
              if (result[i].blog === "Trash") dropIt = true;
              if (result[i].categoryEN === UNPUBLISHED) dropIt = true;
              if (dropIt) {
                result.splice(i, 1);
              }
            }
            articleReferences[reference] = result;
            articleReferences.count += result.length;
          } else articleReferences[reference] = [];
          cb();
        });
      }, function finalFunction(err) {
        debug("finalFunction");
        callback(err, articleReferences);
      }
    );
  }

  /**
   * What the article page of another article may show about this one in
   * "Links used in other Post": never texts, collection, votes or comments.
   * Guests get for an article that is not open to them only what their
   * collect search shows (title and state) and the id the page links to;
   * opening it is refused.
   * @param {object} user the user looking at the page
   * @returns {{id: (string|number), blog: string, categoryEN: string, displayTitle: Function}} the reference
   */
  asReferenceFor(user) {
    const title = this.displayTitle();
    const reference = { id: this.id, blog: this.blog, categoryEN: this.categoryEN, displayTitle: () => title };
    if (user.access === "full" || this.isOpenForGuest(user.OSMUser)) return reference;
    reference.categoryEN = "";
    if (this.isOpenGuestSubmission()) reference.blog = "waiting for the editors";
    return reference;
  }

  /**
   * The other articles using the links of this article, reduced to what the
   * article page may show to `user` (asReferenceFor). Links of the config
   * "ignoreforsearch" are left out.
   * @param {object} user the user looking at the page
   * @param {Function} callback (err, references): link -> list of
   *   references, plus `count`, the number of different articles (one
   *   sharing two links with this article counts once)
   */
  findReferencesFor(user, callback) {
    this.calculateUsedLinks({ ignoreStandard: true }, function(err, usedLinks) {
      if (err) return callback(err);
      const { count: _countPerLink, ...articlesByLink } = usedLinks;
      const articleIds = Object.values(articlesByLink).flat().map((article) => article.id);
      const references = { count: new Set(articleIds).size };
      for (const [link, articles] of Object.entries(articlesByLink)) {
        references[link] = articles.map((article) => article.asReferenceFor(user));
      }
      return callback(null, references);
    });
  }

  /**
   * Adds a comment on its own (the "Add Comment" buttons), saves the article
   * and then tells the message center. A comment that comes with other
   * changes goes through setAndSave (`data.addComment`) instead, so both are
   * stored by one save.
   * @param {object} user the commenting user
   * @param {string} text comment text, must not be empty
   * @param {Function} callback called with an error, if any
   */
  addCommentFunction(user, text, callback) {
    debug("Article.prototype.addCommentFunction");
    util.requireTypes([user, callback], ["object", "function"]);
    const textError = checkCommentText(text);
    if (textError) return callback(textError);

    // check on empty comment
    if (text.trim() === "") return callback(httpError(BAD_REQUEST, "Empty Comment Added"));
    const self = this;
    const stored = self.#pushComment(user, text);
    self.save(function (err) {
      if (err) return callback(err);
      // send message because changed comment as described in message center
      messageCenter.global.addComment(user, self, stored, callback);
    });
  }

  // Adds the comment to commentList in memory only (no save, no message):
  // marks it read for its author and sets commentStatus (#solved / #open).
  // Returns the text as stored.
  #pushComment(user, text) {
    text = normaliseArticleNumber(text);
    if (!this.commentList) this.commentList = [];
    this.commentList.push({ user: user.OSMUser, timestamp: new Date(), text: text });

    // Set the self written comment (and all before) to be read by OSMUser
    if (!this.commentRead) this.commentRead = {};
    this.commentRead[user.OSMUser] = this.commentList.length - 1;

    this.commentStatus = "open";
    if (text.indexOf("#solved") >= 0) this.commentStatus = "solved";
    if (text.indexOf("#open") >= 0) this.commentStatus = "open";
    return text;
  }

  editComment(user, index, text, callback) {
    debug("Article.prototype.editComment");
    util.requireTypes([user, callback], ["object", "function"]);
    const textError = checkCommentText(text);
    if (textError) return callback(textError);
    if (text.trim() === "") return callback(httpError(BAD_REQUEST, "Empty Comment Added"));
    text = normaliseArticleNumber(text);
    const self = this;

    if (!self.commentList) self.commentList = [];
    index = parseCommentIndex(index);
    if (index === null || index < 0 || index > self.commentList.length - 1) {
      return callback(httpError(BAD_REQUEST, "There is no comment with this number."));
    }
    if (user.OSMUser !== self.commentList[index].user) {
      const error = new Error("Only the writer is allowed to change a comment");
      error.status = CONFLICT;
      return callback(error);
    }
    series([
      function sendit(cb) {
        debug("sendit");
        messageCenter.global.editComment(user, self, index, text, cb);
      },
      function setValues(cb) {
        const commentObject = self.commentList[index];
        commentObject.editstamp = new Date();
        commentObject.text = text;
        cb();
      }, function searchStatus(cb) {
        if (text.indexOf("#solved") >= 0) {
          self.commentStatus = "solved";
        }
        if (text.indexOf("#open") >= 0) {
          self.commentStatus = "open";
        }
        cb();
      }
    ], function finalFunction(err) {
      debug("finalFunction");
      if (err) return callback(err);
      self.save(callback);
    }
    );
  }

  copyToBlog(blogName, languages, callback) {
    debug("Article.prototype.copyToBlog");
    const newArticle = {};
    const self = this;
    newArticle.collection = self.collection;
    newArticle.categoryEN = self.categoryEN;
    newArticle.title = self.title;
    newArticle.originArticleId = self.id;
    newArticle.blog = blogName;
    languages.forEach(function (l) {
      if (self["markdown" + l]) newArticle["markdown" + l] = "Former Text:\n\n" + self["markdown" + l];
    });
    if (!self.copyTo) self.copyTo = {};

    // check wether it is allready copied to that blog
    if (self.copyTo[blogName]) return callback(httpError(CONFLICT, "Article <" + self.title + "> already copied to <" + blogName + ">, ID<" + self.copyTo[blogName] + ">"));

    self.copyTo[blogName] = 0;
    let storeArticle = null;
    series([
      function (cb) {
        __findOne({ name: blogName }, function (err, target) {
          if (err) return cb(err);
          addNoTranslationForClosedLanguages({}, target, newArticle);
          return cb();
        });
      },
      function (cb) {
        createNewArticle(newArticle, function (err, a) {
          storeArticle = a;
          return cb(err);
        });
      },
      function (cb) {
        self.copyTo[blogName] = storeArticle.id;
        return cb();
      },
      function (cb) {
        self.save(cb);
      }
    ], function (err) { return callback(err); });
  }

  /**
   * Stores up to which comment `user` has read: -1 = nothing read (same as
   * no value), an index past the last comment marks all as read.
   * @param {object} user the reading user
   * @param {number|string} index index of the last read comment (a string
   *   from the request is accepted)
   * @param {Function} callback (err); 400 for an index that is no whole
   *   number or below -1
   */
  markCommentRead(user, index, callback) {
    debug("Article.prototype.markCommentRead");
    assert.equal(typeof (user), "object");
    assert.equal(typeof (callback), "function");
    const self = this;

    index = parseCommentIndex(index);
    if (index === null || index < -1) return callback(httpError(BAD_REQUEST, "Comment index must be a number from -1 on."));

    // nothing to read, ignore request.
    if (!self.commentList) return callback();

    // Do not mark more comments then necessary as read
    if (index >= self.commentList.length) index = self.commentList.length - 1;

    if (!self.commentRead) self.commentRead = {};
    self.commentRead[user.OSMUser] = index;
    self.save(callback);
  }

  /**
   * Adds the user's vote `voteName` (a name of the config `votes`).
   * @param {object} user the voting user
   * @param {string} voteName name of the vote
   * @param {Function} callback called with an error (400 for an unknown
   *   vote) or after saving
   * @returns {undefined}
   */
  setVote(user, voteName, callback) {
    debug("Article.prototype.setVote");
    const error = checkVoteName(voteName);
    if (error) return callback(error);
    if (!this.votes) this.votes = {};
    if (!this.votes[voteName]) this.votes[voteName] = [];
    if (this.votes[voteName].includes(user.OSMUser)) return callback();
    this.votes[voteName].push(user.OSMUser);
    this.save(callback);
  }

  /**
   * Takes the user's vote `voteName` back.
   * @param {object} user the voting user
   * @param {string} voteName name of the vote (config `votes`)
   * @param {Function} callback called with an error (400 for an unknown
   *   vote) or after saving
   * @returns {undefined}
   */
  unsetVote(user, voteName, callback) {
    debug("Article.prototype.unsetVote");
    const error = checkVoteName(voteName);
    if (error) return callback(error);
    const index = (this.votes && this.votes[voteName]) ? this.votes[voteName].indexOf(user.OSMUser) : -1;
    if (index < 0) return callback();
    this.votes[voteName].splice(index, 1);
    this.save(callback);
  }

  /**
   * True when at least one configured language has a real text: not empty,
   * not only spaces, not "no translation". Without one, "no translation to
   * rest" would remove the article from every language.
   * @returns {boolean} whether some language is written
   */
  hasWrittenText() {
    return language.getLid().some((lang) => {
      const text = this["markdown" + lang];
      return typeof text === "string" && text.trim() !== "" && text !== "no translation";
    });
  }

  /**
   * The button "no translation to rest": every given language without text
   * gets "no translation"; languages with text stay as they are (a text of
   * only spaces counts as empty). Who clicks doesn't matter.
   * @param {object} user who clicked
   * @param {string[]} languages the languages shown to the user, e.g. ["DE", "EN"]
   * @param {function(Error=)} callback error with status 400 for a
   *   language list that is not an array or holds an unknown language, or
   *   when no language has a text yet (hasWrittenText)
   */
  setNoTranslationForEmpty(user, languages, callback) {
    debug("Article::setNoTranslationForEmpty");
    const inputError = checkLanguageList(languages);
    if (inputError) return callback(inputError);
    if (!this.hasWrittenText()) {
      return callback(httpError(BAD_REQUEST, "No language has a text yet. Write the text of the language the article is for first."));
    }
    const change = { old: {} };
    for (const lang of languages) {
      if (this["markdown" + lang] && this["markdown" + lang].trim() !== "") continue;
      change.old["markdown" + lang] = this["markdown" + lang] ?? "";
      change["markdown" + lang] = "no translation";
    }
    return this.setAndSave(user, change, callback);
  }

  /**
   * Adds derived values from the change log: `author[prop]` lists the users
   * who changed `prop` (comma separated, newest first, e.g.
   * `author.markdownDE`, `author.collection`) and `_lastChange[prop]` the
   * latest timestamp. Both stay unset for an article without log entries.
   * Does nothing if already calculated. For many articles use
   * calculateDerivedFromChangesForList (one query instead of one per article).
   * @param {Function} cb called with an error or when done
   */
  calculateDerivedFromChanges(cb) {
    debug("Article.prototype.calculateDerivedFromChanges");
    calculateDerivedFromChangesForList([this], cb);
  }

  /**
   * Users who changed the collection, newest first. Needs `author` from
   * calculateDerivedFromChanges, else empty.
   * @returns {string[]} OSM user names
   */
  getCollectors() {
    return this._usersWhoChanged("collection");
  }

  /**
   * Users who changed the text in `lang`, newest first. Needs `author` from
   * calculateDerivedFromChanges, else empty.
   * @param {string} lang language key, e.g. "DE"
   * @returns {string[]} OSM user names
   */
  getEditors(lang) {
    return this._usersWhoChanged("markdown" + lang);
  }

  /**
   * True if `user` is one of the collectors (see getCollectors).
   * @param {string} user OSM user name
   * @returns {boolean} user changed the collection
   */
  isCollectedBy(user) {
    return this.getCollectors().includes(user);
  }

  /**
   * `author[property]` as a list (the change log keeps it comma separated).
   * @param {string} property article field, e.g. "collection"
   * @returns {string[]} OSM user names, empty if unknown
   */
  _usersWhoChanged(property) {
    if (!this.author || !this.author[property]) return [];
    return this.author[property].split(",");
  }

  /**
   * True if the last author of the text in `lang` is a translation service
   * (the text still needs a human review). Needs `author` from
   * calculateDerivedFromChanges, else false.
   * @param {string} lang language key, e.g. "DE"
   * @returns {boolean} text is an unreviewed automated translation
   */
  isTranslatedAutomated(lang) {
    const lastAuthor = this.getEditors(lang)[0];
    if (!lastAuthor) return false;
    for (const service in translator) {
      if (translator[service].user && translator[service].user === lastAuthor) return true;
    }
    return false;
  }

  /**
   * State of the text in `lang` as the blog views mark it: "automated" (last
   * author is a translation service, needs review), "noTranslation",
   * "notFormulated" (empty) or "formulated". Needs `author` from
   * calculateDerivedFromChanges, else an automated text counts as formulated.
   * @param {string} lang language key, e.g. "DE"
   * @returns {string} one of the four states
   */
  translationState(lang) {
    if (this.isTranslatedAutomated(lang)) return "automated";
    if (this.isNoTranslation(lang)) return "noTranslation";
    if (!this.isFormulated(lang)) return "notFormulated";
    return "formulated";
  }

  isFormulated(lang) {
    return (this["markdown" + lang] && this["markdown" + lang].length > 0 && this["markdown" + lang] !== "no translation");
  }

  isNoTranslation(lang) {
    return (this["markdown" + lang] && this["markdown" + lang] === "no translation");
  }

  /**
   * Status of the text in `lang` as the blog counts it (status badges,
   * start page table, menu bar) and the article list filters
   * `writtenLang` / `unwrittenLang` select it — the one place of this
   * rule, see docs/architecture.md "Text status of an article".
   * "unpublished": not counted at all; "noTranslation": left untranslated
   * on purpose; "unwritten": no text yet, or still without a category;
   * "written": everything else.
   * @param {string} lang language key, e.g. "DE"
   * @returns {string} "unpublished", "noTranslation", "unwritten" or "written"
   */
  textStatus(lang) {
    if (this.isUnpublished()) return "unpublished";
    const m = this["markdown" + lang];
    if (m === "no translation") return "noTranslation";
    if (!m || this.categoryEN === NO_CATEGORY_YET) return "unwritten";
    return "written";
  }
}


/**
 * Fills `author` and `_lastChange` (see calculateDerivedFromChanges) from
 * the rows of logModule.findAuthorSummary. Articles that already have
 * `_lastChange` are left as they are.
 * @param {Array<Article>} articles articles to fill
 * @param {Array<object>} rows {oid, property, user, timestamp}, per article
 *   and property ordered newest first
 */
function applyAuthorSummary(articles, rows) {
  const byId = {};
  for (const row of rows) {
    if (!byId[row.oid]) byId[row.oid] = [];
    byId[row.oid].push(row);
  }
  for (const article of articles) {
    if (article._lastChange) continue;
    const list = byId[String(article.id)];
    if (!list || list.length === 0) continue;
    const users = {};
    article._lastChange = {};
    for (const r of list) {
      if (!users[r.property]) users[r.property] = {};
      users[r.property][r.user] = true;
      const last = article._lastChange[r.property];
      if (typeof last === "undefined" || r.timestamp > last) article._lastChange[r.property] = r.timestamp;
    }
    article.author = {};
    for (const p in users) article.author[p] = Object.keys(users[p]).join(",");
  }
}

/**
 * calculateDerivedFromChanges for many articles with one database query
 * (used for every blog on every page, see routes/layout.js).
 * @param {Array<Article>} articles articles to fill, may be empty
 * @param {Function} cb called with an error or when done
 */
function calculateDerivedFromChangesForList(articles, cb) {
  debug("calculateDerivedFromChangesForList");
  const todo = (articles || []).filter((a) => !a._lastChange && a.id);
  if (todo.length === 0) return cb();
  logModule.findAuthorSummary(todo.map((a) => a.id), function(err, rows) {
    if (err) return cb(err);
    applyAuthorSummary(todo, rows);
    return cb();
  });
}

function create (proto) {
  debug("create");
  return new Article(proto);
}


function createNewArticle (proto, callback) {
  if (typeof (proto) === "function") {
    callback = proto;
    proto = null;
  }
  function _createNewArticle(proto, callback) {
    debug("createNewArticle");
    if (proto && proto.id) return callback(new Error("ProtoID Exists"));
    const article = create(proto);
    article.save(function (err) {
      return callback(err, article);
    });
  }
  if (callback) {
    return _createNewArticle(proto, callback);
  }
  return new Promise((resolve, reject) => {
    _createNewArticle(proto, (err, result) => err ? reject(err) : resolve(result));
  });
}











function find(obj, order, callback) {
  if (typeof order === "function") {
    callback = order;
    order = undefined;
  }

  function _find(obj, order, callback) {
    debug("find");
    let createFunction = create;

    if (typeof obj.blog === "object") {
      const blog = obj.blog;
      obj.blog = blog.name;
      createFunction = function() {
        return create({ _blog: blog });
      };
    }
    if (typeof obj.blog === "string") {
      if (isSpecialBlog(obj.blog)) {
        createFunction = function() {
          return create({ _blog: null });
        };
      }
    }
    assert.notEqual(typeof createFunction, undefined);
    pgMap.find({ table: "article", create: createFunction }, obj, order, callback);
  }
  if (callback) {
    return _find(obj, order, callback);
  }
  return new Promise((resolve, reject) => {
    _find(obj, order, (err, result) => err ? reject(err) : resolve(result));
  });
}

/**
 * Finds the articles a user collected first, newest first. The name is
 * compared exactly, never read as a search operator (see #1188).
 * @param {string} userName OSMBC user name
 * @param {function(Error=, Article[]=)} callback called with the articles
 */
function findByFirstCollector(userName, callback) {
  debug("findByFirstCollector");
  const query = { sql: "where data->>'firstCollector' = $1", params: [userName] };
  pgMap.find({ table: "article", create: create }, query, { column: "id", desc: true }, callback);
}

function findById(id, callback) {
  function _findById(id, callback) {
    debug("findById %s", id);
    pgMap.findById(id, { table: "article", create: create }, function(err, result) {
      if (err) return callback(err);
      if (!result) return callback(null, result);

      __findOne({ name: result.blog }, function(err, blog) {
        result._blog = blog;

        return callback(err, result);
      });
    });
  }
  if (callback) {
    return _findById(id, callback);
  }
  return new Promise((resolve, reject) => {
    _findById(id, (err, result) => err ? reject(err) : resolve(result));
  });
}


function findOne(obj1, obj2, callback) {
  debug("findOne");
  pgMap.findOne({ table: "article", create: create }, obj1, obj2, callback);
}

/**
 * Number of articles fullTextSearch finds, without loading them.
 * @param {string} search words or one url
 * @returns {Promise<number>} the number
 */
function fullTextCount(search) {
  debug("fullTextCount");
  assert(typeof search === "string");
  return new Promise((resolve, reject) => {
    pgMap.fullTextCount(search, (err, result) => err ? reject(err) : resolve(result));
  });
}

function fullTextSearch(search, order, callback) {
  debug("fullTextSearch");
  assert(typeof search === "string");
  if (typeof order === "function") {
    callback = order;
    order = null;
  }
  if (callback) return pgMap.fullTextSearch({ table: "article", create: create }, search, order, callback);

  return new Promise((resolve, reject) => {
    pgMap.fullTextSearch({ table: "article", create: create }, search, order, (err, result) => err ? reject(err) : resolve(result));
  });
}

function findEmptyUserCollectedArticles(lang, user, callback) {
  debug("findEmptyUserCollectedArticles");
  const query = "select distinct on (article.id) article.id as id, article.data as data from article, changes,blog \
           where (article.id)::text = changes.data->>'oid' and changes.data->>'table'='article' \
           and changes.data->>'blog' = blog.data->>'name' \
           and article.data->>'blog' != $3 \
           and changes.data->>'property' = 'collection' \
           and article.data->>'categoryEN' != $4 \
           and changes.data->>'user' = $1 \
           and blog.data->>'status' != 'closed' \
           and ((blog.data->concat('exported', $2::text)) is null or blog.data->>concat('exported', $2::text) != 'true') \
           and ((article.data->>concat('markdown',$2) ) is null or article.data->>concat('markdown', $2) = '')";
  const queryObject = {
    sql: query,
    params: [user, lang, TRASH, UNPUBLISHED]
  };
  pgMap.find({ table: "article", create: create }, queryObject, callback);
}

function findUserEditFieldsArticles(blog, user, field, callback) {
  debug("findUserEditFieldsArticles");
  const query = "select distinct on (article.id) article.id as id, article.data as data from article, changes \
           where (article.id)::text = changes.data->>'oid' and changes.data->>'table'='article' \
           and changes.data->>'blog' = $1 \
           and changes.data->>'user' = $2 \
           and changes.data->>'property' like $3";
  const queryObject = {
    sql: query,
    params: [blog, user, field]
  };
  pgMap.find({ table: "article", create: create }, queryObject, callback);
}






const pgObject = {};

pgObject.table = "article";
pgObject.createString = "CREATE TABLE article (  id bigserial NOT NULL,  data jsonb,  \
                  CONSTRAINT article_pkey PRIMARY KEY (id) ) WITH (  OIDS=FALSE);";
pgObject.indexDefinition = {
  article_blog_idx: "CREATE INDEX article_blog_idx ON article USING btree (((data ->> 'blog'::text)))",
  article_text_idx: "CREATE INDEX article_text_idx ON article USING gin  \
                      (to_tsvector('german'::regconfig,   \
                          ((((COALESCE((data ->> 'title'::text), ''::text) || ' '::text) ||  \
                            COALESCE((data ->> 'collection'::text), ''::text)) || ' '::text) || \
                            COALESCE((data ->> 'markdownDE'::text), ''::text))))",
  article_texten_idx: "CREATE INDEX article_texten_idx ON article USING gin \
                (to_tsvector('english'::regconfig, \
                  ((COALESCE((data ->> 'collection'::text), ''::text) || ' '::text) || \
                  COALESCE((data ->> 'markdownEN'::text), ''::text))))"

};
pgObject.viewDefinition = {

};
const pg = pgObject;




function normaliseArticleNumber(comment) {
  return comment.replaceAll(url + htmlRoot + "/article/", "#");
}


















function isMarkdown(text) {
  debug("isMarkdown");
  if (typeof (text) !== "string") return false;
  if (text.trim() === "") return false;
  if (text === "no translation") return false;
  return true;
}








// save stores the current object to database
Article.prototype.save = pgMap.save;

// remove deletes the current object from the database
Article.prototype.remove = pgMap.remove;












/**
 * The guest submissions waiting for an editor (Article.isOpenGuestSubmission),
 * oldest first.
 * @param {Function} callback (err, articles)
 */
function findOpenGuestSubmissions(callback) {
  find({ blog: GUEST }, { column: "id" }, function (err, list) {
    if (err) return callback(err);
    return callback(null, list.filter((article) => article.isOpenGuestSubmission()));
  });
}

const articleModule = {
  calculateDerivedFromChangesForList: calculateDerivedFromChangesForList,
  isMarkdown: isMarkdown,
  findOne: findOne,
  fullTextSearch: fullTextSearch,
  fullTextCount: fullTextCount,
  findById: findById,
  findByFirstCollector: findByFirstCollector,
  findUserEditFieldsArticles: findUserEditFieldsArticles,
  findEmptyUserCollectedArticles: findEmptyUserCollectedArticles,
  find: find,
  findOpenGuestSubmissions: findOpenGuestSubmissions,
  createNewArticle: createNewArticle,
  create: create,
  pg: pg,
  Class: Article
};

export default articleModule;
