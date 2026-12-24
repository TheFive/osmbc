

import { classifyArticleChange } from "./articleChangeFilter.js";
import { commentMailReason, articleMailReason, languageStatusMailReason, blogStatusMailReason } from "./mailReason.js";
import _debug from "debug";

import { strict as assert } from "assert";
const debug = _debug("OSMBC:notification:messageFilter");


class UserConfigFilter {
  constructor(user, receiver) {
    debug("UserConfigFilter");

    this.user = user;
    this.receiver = receiver;
    assert(this.user.OSMUser);
    assert(this.user.access);
  }

  /**
   * A changed user or configuration: no message for a user.
   * @param {object} data the change log entry
   * @param {function(Error=)} cb called at once
   */
  sendInfo(data, cb) {
    return cb();
  }

  /**
   * Passes an article change on if the user wants it: new submission,
   * collection change (each "all" or "only by guests") or a text change by
   * a guest (issue #1170). Only full users get article changes; guests are
   * only informed about comments they are addressed to.
   * @param {object} user the user who made the change
   * @param {object} article the article before the change
   * @param {object} change the changed fields
   * @param {function(Error=)} cb called when done
   */
  updateArticle(user, article, change, cb) {
    debug("UserConfigFilter::updateArticle");
    const kind = classifyArticleChange(user, article, change);
    if (!articleMailReason(this.user, kind)) return cb();
    debug("Notification because of article change");
    this.receiver.updateArticle(user, article, change, cb);
  }

  /**
   * Passes a new comment on if the user wants it (see commentMailReason).
   * @param {object} user the user who wrote the comment
   * @param {object} article the article, its comment list holds the comment
   * @param {string} comment the comment text
   * @param {function(Error=)} cb called when done
   */
  addComment(user, article, comment, cb) {
    debug("UserConfigFilter::addComment");
    if (!commentMailReason(this.user, article, comment)) return cb();
    this.receiver.addComment(user, article, comment, cb);
  }

  /**
   * Passes an edited comment on by the same rule as a new one (until
   * 2026-12 "Thread Mentioning" was ignored for edits).
   * @param {object} user the user who edited the comment
   * @param {object} article the article, its comment list holds the edit
   * @param {number} index position of the comment
   * @param {string} comment the new comment text
   * @param {function(Error=)} cb called when done
   */
  editComment(user, article, index, comment, cb) {
    debug("UserConfigFilter::editComment");
    if (!commentMailReason(this.user, article, comment)) return cb();
    this.receiver.editComment(user, article, index, comment, cb);
  }

  updateBlog(user, blog, change, cb) {
    debug("UserConfigFilter::updateBlog");
    if (!blogStatusMailReason(this.user)) return cb();
    if (!change.status || change.status === blog.status || change.status === "closed") return cb();
    this.receiver.updateBlog(user, blog, change, cb);
  }

  sendReviewStatus(user, blog, lang, status, cb) {
    debug("UserConfigFilter::sendReviewStatus");
    if (!languageStatusMailReason(this.user, lang)) return cb();
    debug("Send out mail");
    this.receiver.sendReviewStatus(user, blog, lang, status, cb);
  }

  /**
   * A review comment of a language was written, changed or deleted.
   * @param {object} user who did it
   * @param {object} blog the blog
   * @param {string} lang language id
   * @param {{from: (string|undefined), to: string}} change old text
   *   (undefined = new comment) and new text (empty = deleted)
   * @param {function(Error=)} cb called when done
   */
  sendReviewCommentChange(user, blog, lang, change, cb) {
    debug("UserConfigFilter::sendReviewCommentChange");
    if (!languageStatusMailReason(this.user, lang)) return cb();
    this.receiver.sendReviewCommentChange(user, blog, lang, change, cb);
  }

  /**
   * Auto Close could not close a reviewed language (issue #1130).
   * @param {object} user actor of the rule
   * @param {object} blog the blog
   * @param {string} lang language id
   * @param {string[]} problems messages for the editors
   * @param {function(Error=)} cb called when done
   */
  sendCloseBlocked(user, blog, lang, problems, cb) {
    debug("UserConfigFilter::sendCloseBlocked");
    return cb();
  }

  sendCloseStatus(user, blog, lang, status, cb) {
    debug("UserConfigFilter::sendCloseStatus");
    if (!languageStatusMailReason(this.user, lang)) return cb();
    debug("Send out mail");
    this.receiver.sendCloseStatus(user, blog, lang, status, cb);
  }
}

export default UserConfigFilter;
