import { eachOfSeries, series } from "async";
import { strict as assert } from "assert";
import logModule from "../model/logModule.js";
import util from "../util/util.js";

import _debug from "debug";
const debug = _debug("OSMBC:notification:LogModuleReceiver");






class LogModuleReceiver {
  sendInfo(object, cb) {
    debug("LogModuleReceiver::sendInfo");
    logModule.log(object, cb);
  }

  updateArticle(user, article, change, cb) {
    debug("LogModuleReceiver::updateArticle");
    assert(article.id);
    assert(article.id !== 0);
    assert(typeof (user) === "object");
    assert(typeof user.OSMUser === "string");
    let logblog = article.blog;
    if (change.blog) logblog = change.blog;
    let timestamp = new Date();
    if (change.timestamp) timestamp = change.timestamp;
    eachOfSeries(change, function setAndSaveEachOf(value, key, cbEachOf) {
      // There is no Value for the key, so do nothing
      if (typeof (value) === "undefined") return cbEachOf();

      // The Value to be set, is the same then in the object itself
      // so do nothing
      if (!change.action && value === article[key]) return cbEachOf();
      if (typeof (article[key]) === "undefined" && value === "") return cbEachOf();

      series([
        function (cb) {
          const entry = {
            oid: article.id,
            blog: logblog,
            user: user.OSMUser,
            table: "article",
            property: key,
            from: article[key],
            to: value,
            timestamp: timestamp
          };
          // ClaudeAI (First Draft): the model that wrote the text
          if (typeof user.model === "string") entry.model = user.model;
          logModule.log(entry, cb);
        }
      ], function (err) {
        cbEachOf(err);
      });
    }, function finalFunction(err) { cb(err); });
  }

  updateBlog(user, blog, change, cb) {
    debug("LogModuleReceiver::updateBlog");

    assert(blog.id);
    assert(blog.id !== 0);
    assert(typeof (user) === "object");
    assert(typeof user.OSMUser === "string");
    const timestamp = new Date();
    eachOfSeries(change, function setAndSaveEachOf(value, key, cbEachOf) {
      debug("setAndSaveEachOf");
      // There is no Value for the key, so do nothing
      if (typeof (value) === "undefined") return cbEachOf();
      // The Value to be set, is the same then in the object itself
      // so do nothing
      if (value === blog[key]) return cbEachOf();

      if (typeof (blog[key]) === "undefined" && value === "") return cbEachOf();

      if (typeof (value) === "object") {
        if (util.sameJson(value, blog[key])) return cbEachOf();
      }

      series([
        function writeLog(cb) {
          debug("writeLog");
          logModule.log({
            oid: blog.id,
            blog: blog.name,
            user: user.OSMUser,
            table: "blog",
            property: key,
            from: blog[key],
            to: value,
            timestamp: timestamp
          }, cb);
        }
      ], function (err) {
        cbEachOf(err);
      });
    }, function finalFunction(err) { cb(err); });
  }

  sendReviewStatus(user, blog, lang, status, cb) {
    debug("LogModuleReceiver::sendReviewStatus");
    assert(blog.id);
    assert(blog.id !== 0);
    assert(typeof (user) === "object");
    assert(typeof user.OSMUser === "string");
    assert(user.OSMUser);
    const timestamp = new Date();
    logModule.log({
      oid: blog.id,
      blog: blog.name,
      user: user.OSMUser,
      table: "blog",
      property: "reviewComment" + lang,
      from: "Add",
      to: status,
      timestamp: timestamp
    }, cb);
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
    debug("LogModuleReceiver::sendReviewCommentChange");
    logModule.log({
      oid: blog.id,
      blog: blog.name,
      user: user.OSMUser,
      table: "blog",
      property: "reviewComment" + lang,
      from: change.from ?? "Add",
      to: change.to,
      timestamp: new Date()
    }, cb);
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
    debug("LogModuleReceiver::sendCloseBlocked");
    return cb();
  }

  sendCloseStatus(user, blog, lang, status, cb) {
    debug("LogModuleReceiver::sendCloseStatus");
    assert(blog.id);
    assert(blog.id !== 0);
    assert(typeof (user) === "object");
    assert(typeof user.OSMUser === "string");
    assert(user.OSMUser);
    const timestamp = new Date();
    logModule.log({
      oid: blog.id,
      blog: blog.name,
      user: user.OSMUser,
      table: "blog",
      property: "close" + lang,
      to: status,
      timestamp: timestamp
    }, cb);
  }

  editComment(user, article, index, text, callback) {
    debug("LogModuleReceiver::editComment");
    assert(article.id);
    assert(article.id !== 0);
    assert(typeof (user) === "object");
    assert(typeof user.OSMUser === "string");
    assert(user.OSMUser);
    const timestamp = new Date();
    logModule.log({
      oid: article.id,
      blog: article.blog,
      user: user.OSMUser,
      table: "article",
      property: "comment" + index,
      from: article.commentList[index].text,
      to: text,
      timestamp: timestamp
    }, callback);
  }

  addComment(user, article, text, callback) {
    debug("LogModuleReceiver::addComment");
    assert(article.id);
    assert(article.id !== 0);
    assert(typeof (user) === "object");
    assert(typeof user.OSMUser === "string");
    assert(user.OSMUser);
    const timestamp = new Date();
    logModule.log({
      oid: article.id,
      blog: article.blog,
      user: user.OSMUser,
      table: "article",
      property: "comment" + article.commentList.length,
      from: "",
      to: text,
      timestamp: timestamp
    }, callback);
  }
}








export default LogModuleReceiver;
