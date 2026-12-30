import { join } from "path";
import config from "../config.js";
import { strict as assert } from "assert";
import { existsSync } from "fs";
import { createTransport } from "nodemailer";
import pug from "pug";
import { validate } from "email-validator";

import messageCenter from "../notification/messageCenter.js";
import articleModule from "../model/article.js";
import blogModule from "../model/blog.js";

import { convert } from "html-to-text";



import winston from "winston";
import "winston-daily-rotate-file";



import UserConfigFilter from "../notification/UserConfigFilter.js";
import { mailFooterHtml, commentMailReason, articleMailReason, languageStatusMailReason, blogStatusMailReason } from "../notification/mailReason.js";
import { articleMailChanges, articleMailSubject, titleForMail } from "../notification/articleMail.js";
import { classifyArticleChange, userNotifyVia } from "../notification/articleChangeFilter.js";
import { createMattermostUserReceiver } from "../notification/mattermostUserReceiver.js";
import { suppressMigrationNotifications } from "../notification/migrationFilter.js";

import IteratorReceiver from "../notification/IteratorReceiver.js";
import _debug from "debug";
const debug = _debug("OSMBC:notification:mailReceiver");

let logDir = config.getValue("maillog_directory", { mustExist: true });
const logNamePrefix = config.getValue("maillog_prefix", { mustExist: true });
const logNameDateFormat = config.getValue("maillog_dateformat", { mustExist: true });
if (logDir === ".") logDir = join(config.getDirName(), "..");


if (!(existsSync(logDir))) {
  console.error("Missing Directory (maillog_directory) %s", logDir);
  process.exit(1);
}



const transport = new winston.transports.DailyRotateFile({
  filename: logNamePrefix,
  dirname: logDir,
  datePattern: logNameDateFormat,
  level: process.env.ENV === "development" ? "info" : "info"
});

const logger =  winston.createLogger({
  transports: [
    transport
  ]
});



const infoMailtemplateDir = join(config.getDirName(), "email", "infomail");
const infoMailBlogtemplateDir = join(config.getDirName(), "email", "infomailBlog");
const infoMailReviewtemplateDir = join(config.getDirName(), "email", "infomailReview");
const infoMailClosetemplateDir = join(config.getDirName(), "email", "infomailClose");
const welcomeMailtemplateDir = join(config.getDirName(), "email", "welcome");

const transporter = createTransport(config.getValue("SMTP"));

const layout = {
  htmlroot: config.htmlRoot(),
  url: config.getValue("url")
};

// Like Express' "view cache": compiled once in production. renderFile is
// synchronous, and a comment can send a mail to dozens of users, so
// compiling for every mail blocks the server for all other requests.
const cacheMailTemplates = process.env.NODE_ENV === "production";

function renderPugTemplate(templateDir, templateName, data) {
  const templatePath = join(templateDir, templateName);
  return Promise.resolve(pug.renderFile(templatePath, Object.assign({}, data, { cache: cacheMailTemplates })));
}





function sendMailWithLog(user, mailOptions, callback) {
  debug("sendMailWithLog");

  function logMail(error, info) {
    debug("logMail Error response");
    const logObject = {
      user: user.OSMUser,
      table: "mail",
      to: mailOptions.to,
      subject: mailOptions.subject,
      text: mailOptions.text,
      error: error,
      response: (info) ? info.response : "no response"
    };

    logger.info({ user: logObject.user, to: logObject.to, message: logObject.subject, error: logObject.error, response: logObject.response });
    callback();
  }
  // for development Reasons, filter Mail Address
  const allowedMailAddresses = config.getValue("AllowedMailAddresses");
  if (allowedMailAddresses) {
    if (allowedMailAddresses.indexOf(mailOptions.to) < 0) return logMail(null, { response: "Blocked by " + config.getValue("AppName") });
  }

  const appName = config.getValue("AppName");
  if (appName) mailOptions.subject = "[" + appName + "] " + mailOptions.subject;
  transporter.sendMail(mailOptions, logMail);
}

class MailReceiver {
  constructor(user) {
    debug("MailReceiver");
    this.invalidMail = true;
    this.user = user;
    if (validate(user.email)) {
      this.invalidMail = false;
    }
  }

  /**
   * A changed user or configuration: no mail for it.
   * @param {object} data the change log entry
   * @param {function(Error=)} callback called at once
   */
  sendInfo(data, callback) {
    return callback();
  }

  sendWelcomeMail(inviter, callback) {
    debug("MailReceiver::sendWelcomeMail");
    const self = this;
    const data = { user: this.user, inviter: inviter, layout: layout };

    renderPugTemplate(welcomeMailtemplateDir, "welcome html.pug", data).then(function welcomemailRender(result) {
      debug("welcomemailRender");

      const text = convert(result, { tables: ["#valuetable"] });

      const mailOptions = {
        from: config.getValue("EmailSender"), // sender address
        to: self.user.emailInvalidation, // list of receivers
        subject: "Welcome to OSMBC", // Subject line
        text: text,
        html: result
      };

      // send mail with defined transport object
      sendMailWithLog(self.user, mailOptions, callback);
    }).catch(callback);
  }

  /**
   * Renders a notification mail, adds the footer naming the setting that
   * caused it (how to stop such mails) and sends it to the user.
   * @param {string} templateDir directory of the pug template
   * @param {string} templateName file name of the pug template
   * @param {object} data template data
   * @param {{subject: string, reason: (object|null)}} mail subject without the
   *   app name; reason from a mailReason function, null = no footer
   * @param {function(Error=)} callback called when sent and logged
   */
  _renderAndSend(templateDir, templateName, data, mail, callback) {
    const self = this;
    renderPugTemplate(templateDir, templateName, data).then(function mailRender(result) {
      const html = result + mailFooterHtml(mail.reason, layout.url + layout.htmlroot + "/usert/self");
      const mailOptions = {
        from: config.getValue("EmailSender"),
        to: self.user.email,
        subject: mail.subject,
        text: convert(html, { tables: ["#valuetable"] }),
        html: html
      };
      sendMailWithLog(self.user, mailOptions, callback);
    }).catch(callback);
  }

  sendReviewStatus(user, blog, lang, status, callback) {
    debug("MailReceiver::sendReviewStatus");
    if (this.invalidMail) return callback();


    let subject = blog.name + "(" + lang + ") has been reviewed by user " + user.OSMUser;
    if (status === "startreview") {
      subject = blog.name + "(" + lang + ") is ready for proofreading";
    }
    if (status === "markexported") {
      subject = blog.name + "(" + lang + ") is exported to WordPress";
    }
    if (status === "reviewing...") return callback();

    const data = { user: user, blog: blog, status: status, lang: lang, layout: layout };

    this._renderAndSend(infoMailReviewtemplateDir, "infomailReview html.pug", data, { subject: subject, reason: languageStatusMailReason(this.user, lang) }, callback);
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
    debug("MailReceiver::sendReviewCommentChange");
    if (this.invalidMail) return cb();
    let subject = blog.name + "(" + lang + ") has been reviewed by user " + user.OSMUser;
    if (change.from !== undefined) {
      subject = blog.name + "(" + lang + ") review comment " + (change.to === "" ? "deleted" : "changed") + " by user " + user.OSMUser;
    }
    const data = { user: user, blog: blog, status: change.to, isComment: true, commentBefore: change.from, lang: lang, layout: layout };
    this._renderAndSend(infoMailReviewtemplateDir, "infomailReview html.pug", data, { subject: subject, reason: languageStatusMailReason(this.user, lang) }, cb);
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
    debug("MailReceiver::sendCloseBlocked");
    return cb();
  }

  sendCloseStatus(user, blog, lang, status, callback) {
    debug("MailReceiver::sendCloseStatus");
    if (this.invalidMail) return callback();


    let subject = blog.name + "(" + lang + ") has been closed by user " + user.OSMUser;
    if (status === false) {
      subject = blog.name + "(" + lang + ") has been reopened by " + user.OSMUser;
    }

    const data = { user: user, blog: blog, status: status, lang: lang, layout: layout };

    this._renderAndSend(infoMailClosetemplateDir, "infomailClose html.pug", data, { subject: subject, reason: languageStatusMailReason(this.user, lang) }, callback);
  }

  /**
   * Mails a changed article: what changed, with the text before and now.
   * @param {object} user who made the change
   * @param {object} article the article before the change
   * @param {object} change the changed fields with their new values
   * @param {function(Error=)} callback called when sent and logged, at once
   *   for a user without a valid mail address
   */
  updateArticle(user, article, change, callback) {
    debug("MailReceiver::updateArticle");
    if (this.invalidMail) return callback();
    assert(typeof (change) === "object");

    const newArticle = articleModule.create({ ...article, ...change });
    const kind = classifyArticleChange(user, article, change);
    const subject = articleMailSubject(user, newArticle, kind);
    const data = { changeby: user, article: newArticle, title: titleForMail(newArticle), changes: articleMailChanges(article, change), layout: layout };

    this._renderAndSend(infoMailtemplateDir, "infomail html.pug", data, { subject: subject, reason: articleMailReason(this.user, kind) }, callback);
  }

  /**
   * Mails a new comment of an article.
   * @param {object} user who wrote the comment
   * @param {object} article the article
   * @param {string} text the comment
   * @param {function(Error=)} callback called when sent and logged, at once
   *   for a user without a valid mail address
   */
  addComment(user, article, text, callback) {
    debug("MailReceiver::addComment");
    this._sendCommentMail(user, article, text, { addedComment: text }, callback);
  }

  /**
   * Mails a changed comment of an article.
   * @param {object} user who changed the comment
   * @param {object} article the article
   * @param {number} index position of the comment
   * @param {string} text the new text of the comment
   * @param {function(Error=)} callback called when sent and logged, at once
   *   for a user without a valid mail address
   */
  editComment(user, article, index, text, callback) {
    debug("MailReceiver::editComment");
    this._sendCommentMail(user, article, text, { editedComment: text }, callback);
  }

  /**
   * The common part of the mails about a new and a changed comment.
   * @param {object} user who wrote or changed it
   * @param {object} article the article
   * @param {string} text the comment
   * @param {{addedComment: (string|undefined), editedComment: (string|undefined)}} comment
   *   the text under the name the template shows it by
   * @param {function(Error=)} callback called when sent and logged
   */
  _sendCommentMail(user, article, text, comment, callback) {
    if (this.invalidMail) return callback();
    assert(typeof (text) === "string");
    const title = titleForMail(article);
    const data = { changeby: user, article: article, title: title, changes: [], layout: layout, ...comment };
    const subject = article.blog + " comment: " + title;
    this._renderAndSend(infoMailtemplateDir, "infomail html.pug", data, { subject: subject, reason: commentMailReason(this.user, article, text) }, callback);
  }

  /**
   * Mails a new blog or a changed blog status.
   * @param {object} user who made the change
   * @param {object} blog the blog before the change
   * @param {object} change the changed fields with their new values
   * @param {function(Error=)} callback called when sent and logged, at once
   *   for a user without a valid mail address
   */
  updateBlog(user, blog, change, callback) {
    debug("MailReceiver::updateBlog");
    if (this.invalidMail) return callback();

    const newBlog = blogModule.create({ ...blog, ...change });
    const isNew = !blog.name && change.name;
    const subject = newBlog.name + (isNew ? " was created" : " changed status to " + newBlog.status);
    const data = { user: this.user, changeby: user, blog: blog, newBlog: newBlog, layout: layout, blogName: newBlog.name };

    this._renderAndSend(infoMailBlogtemplateDir, "infomailBlog html.pug", data, { subject: subject, reason: blogStatusMailReason(this.user) }, callback);
  }
}


const iteratorReceiver = new IteratorReceiver({});
let userReceiverMap = {};
let registered = false;

function initialise(userList) {
  debug("initialise");
  messageCenter.initialise();
  userReceiverMap = {};
  // Ensure old receiver references are dropped immediately.
  iteratorReceiver.receiverMap = userReceiverMap;
  for (let i = 0; i < userList.length; i++) {
    const u = userList[i];
    mailReceiverUpdateUser(u);
  }
  assert(messageCenter.global);
  if (!registered) {
    messageCenter.global.registerReceiver(suppressMigrationNotifications(iteratorReceiver));
    registered = true;
  }
}


/**
 * (Re)creates the notification receivers of one user after a change of
 * the user: mail (to the mail address) and Mattermost direct message (to
 * the Mattermost User), as chosen in notifyVia (issue #1170).
 * @param {object} user the saved user
 */
export function mailReceiverUpdateUser(user) {
  debug("mailReceiverUpdateUser");
  delete userReceiverMap[user.OSMUser];
  delete userReceiverMap[user.OSMUser + " (Mattermost)"];
  iteratorReceiver.receiverMap = userReceiverMap;
  if (user.access !== "full" && user.access !== "guest") return;
  const mattermost = createMattermostUserReceiver(user);
  if (mattermost) userReceiverMap[user.OSMUser + " (Mattermost)"] = mattermost;
  if (!userNotifyVia(user).mail) return;
  if (!user.email) return;
  if (user.email.trim() === "") return;
  userReceiverMap[user.OSMUser] = new UserConfigFilter(user, new MailReceiver(user));
}


const _MailReceiver = MailReceiver;
export { _MailReceiver as MailReceiver };
export { initialise as initialiseMailReceiver };

export const MailReceiverForTestOnly = { transporter: transporter, logger: config.logger };


// setup e-mail data with unicode symbols
