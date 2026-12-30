


import config from "../config.js";
import util from "../util/util.js";
import assert from "assert";

import configModule from "../model/config.js";

import messageCenter from "../notification/messageCenter.js";
import ConfigFilter from "../notification/ConfigFilter.js";
import { classifyArticleChange } from "../notification/articleChangeFilter.js";
import IteratorReceiver from "../notification/IteratorReceiver.js";
import { suppressMigrationNotifications } from "../notification/migrationFilter.js";

import Slack from "../notification/SlackAPI.js";


import _debug from "debug";
const debug = _debug("OSMBC:notification:slackReceiver");

config.initialise();

const botName = config.getValue("AppName").toLowerCase();

const osmbcUrl = config.getValue("url") + config.htmlRoot();
// not in public/images: a reverse proxy may serve /images/ from another site
// (the media folder, e.g. flags), only favicon.ico stays there
const iconUrl = osmbcUrl + "/osmbc-images/osmbc_im_logo.png";

export class SlackReceiver {
  constructor(name, slack, channel) {
    debug("SlackReceiver::SlackReceiver");

    assert(typeof (name) === "string");
    assert(typeof (slack) === "string");
    // "#channel" for a channel, "@user" for a direct message to a
    // Mattermost user (user notifications, issue #1170)
    assert((channel.substring(0, 1) === "#") || (channel.substring(0, 1) === "@"));
    this.name = name;
    this.slackName = slack;
    if (!slackhook) slackhook = config.getValue("slacktool") || {};
    this.hook = slackhook[this.slackName];
    if (this.hook) this.slack = new Slack(this.hook); else this.slack = null;

    this.channel = channel;
    debug("Name: %s", this.name);
    debug("Slack: %s", this.slackName);
    debug("hook: %s", util.originOf(this.hook));
    debug("channel: %s", this.channel);
  }

  sendInfo(object, callback) {
    debug("SlackReceiver::sendInfo %s", this.name);
    return callback();
  }

  sendWelcomeMail(inviter, callback) {
    debug("SlackReceiver::sendWelcomeMail %s", this.name);
    return callback();
  }

  sendReviewStatus(user, blog, lang, status, callback) {
    debug("SlackReceiver::sendReviewStatus %s", this.name);
    let subject = blogNameSlack(blog.name);


    const links = this._reviewChangesLinks(user, blog, lang);

    if (status === "startreview") {
      subject += "(" + lang + ") review has been started (" + links.all + ")";
    } else if (status === "markexported") {
      subject += "(" + lang + ") is exported to WordPress";
    } else if (status === "reviewing...") {
      subject = "has started Review for: " + subject + "(" + lang + ")";
    } else {
      subject += "(" + lang + ") has been reviewed: " + status + " (" + links.ofUser + ", " + links.all + ")";
    }
    this._sendReviewMessage(user, subject);
    return callback();
  }

  /**
   * A review comment of a language was written, changed or deleted.
   * @param {object} user who did it
   * @param {object} blog the blog
   * @param {string} lang language id
   * @param {{from: (string|undefined), to: string}} change old text
   *   (undefined = new comment) and new text (empty = deleted)
   * @param {function(Error=)} callback called when done
   */
  sendReviewCommentChange(user, blog, lang, change, callback) {
    debug("SlackReceiver::sendReviewCommentChange %s", this.name);
    const links = this._reviewChangesLinks(user, blog, lang);
    let action = "has been reviewed: ";
    if (change.from !== undefined) action = "review comment changed: ";
    let text = action + change.to + " (" + links.ofUser + ", " + links.all + ")";
    if (change.to === "") text = "review comment deleted.";
    this._sendReviewMessage(user, blogNameSlack(blog.name) + "(" + lang + ") " + text);
    return callback();
  }

  /**
   * Links to the text changes of a language since its review start.
   * @param {object} user whose changes `ofUser` shows
   * @param {object} blog the blog
   * @param {string} lang language id
   * @returns {{all: string, ofUser: string}} empty texts without a review
   */
  _reviewChangesLinks(user, blog, lang) {
    const first = (blog["reviewComment" + lang] ?? [])[0];
    if (!first) return { all: "", ofUser: "" };
    const baselink = osmbcUrl + "/changes/log?blog=" + blog.name + "&table=article&property=markdown" + lang + "&date=GE:" + first.timestamp;
    return { all: "<" + baselink + "|Full Review>", ofUser: "<" + baselink + "&user=" + user.OSMUser + "|User Review>" };
  }

  /**
   * Sends a review message; does not wait for the answer, a failure is
   * only logged.
   * @param {object} user who did it, shown as sender
   * @param {string} text the message
   */
  _sendReviewMessage(user, text) {
    if (!this.slack) return;
    this.slack.send({
      text: text,
      channel: this.channel,
      username: botName + "(" + user.OSMUser + ")",
      icon_url: iconUrl
    }, function(_unused, sendErr) {
      if (!sendErr) return;
      config.logger.error("sendReviewStatus notification failed");
      config.logger.error(JSON.stringify(util.summarizeError(sendErr, { hook: util.originOf(this.hook) })));
    }.bind(this));
  }

  /**
   * Auto Close could not close a reviewed language (issue #1130).
   * @param {object} user actor of the rule
   * @param {object} blog the blog
   * @param {string} lang language id
   * @param {string[]} problems messages for the editors
   * @param {function(Error=)} callback called when done
   */
  sendCloseBlocked(user, blog, lang, problems, callback) {
    debug("SlackReceiver::sendCloseBlocked %s", this.name);
    const text = blogNameSlack(blog.name) + "(" + lang + ") could not be closed automatically: " + problems.join(" ");
    if (this.slack) {
      this.slack.send({
        text: text,
        channel: this.channel,
        username: botName + "(" + user.OSMUser + ")",
        icon_url: iconUrl
      }, callback);
    } else return callback();
  }

  sendCloseStatus(user, blog, lang, status, callback) {
    debug("SlackReceiver::sendCloseStatus %s", this.name);

    let subject = blogNameSlack(blog.name);


    if (status === false) {
      subject += "(" + lang + ") has been reopened";
    } else {
      subject += "(" + lang + ") has been closed";
    }
    const username = botName + "(" + user.OSMUser + ")";

    if (this.slack) {
      this.slack.send({
        text: subject,
        channel: this.channel,
        username: username,
        icon_url: iconUrl
      }, callback);
    } else return callback();
  }

  updateArticle(user, article, change, callback) {
    debug("SlackReceiver::updateArticle %s", this.name);

    assert(typeof (change) === "object");

    const blogName = blogNameSlack(article.blog, change.blog);
    const articleTitle = articleNameSlack(article, change.title);

    let text = "";

    if (change.blog && article.blog && change.blog !== article.blog) {
      text += articleTitle + " moved to " + blogName + "\n";
    }

    if (!article.collection && change.collection) {
      text += articleTitle + " added to " + blogName + "\n";
    }
    if (article.collection && change.collection) {
      text += articleTitle + " changed collection" + "\n";
    }
    const kind = classifyArticleChange(user, article, change);
    if (kind.textLangs.length > 0 && kind.byGuest) {
      text += articleTitle + " text (" + kind.textLangs.join(", ") + ") changed by guest " + user.OSMUser + "\n";
    }
    if (text === "") return callback();
    debug("Sending subject " + text);
    const username = botName + "(" + user.OSMUser + ")";

    if (this.slack) {
      this.slack.send({
        text: text,
        channel: this.channel,
        username: username,
        icon_url: iconUrl
      }, callback);
    } else return callback();
  }

  addComment(user, article, comment, callback) {
    debug("SlackReceiver::addComment %s", this.name);



    const articleTitle = articleNameSlack(article, article.title);

    const text = articleTitle + " added comment:" + "\n" + comment;

    const username = botName + "(" + user.OSMUser + ")";

    if (this.slack) {
      this.slack.send({
        text: text,
        channel: this.channel,
        username: username,
        icon_url: iconUrl
      }, callback);
    } else return callback();
  }

  editComment(user, article, index, comment, callback) {
    debug("SlackReceiver::editComment");


    const articleTitle = articleNameSlack(article, article.title);

    const text = articleTitle + " changed comment:" + "\n" + comment;

    const username = botName + "(" + user.OSMUser + ")";

    if (this.slack) {
      this.slack.send({
        text: text,
        channel: this.channel,
        username: username,
        icon_url: iconUrl
      }, callback);
    } else return callback();
  }

  updateBlog(user, blog, change, callback) {
    debug("SlackReceiver::updateBlog %s", this.name);

    const isCreate = !blog.name && change.name;
    const isStatusChange = typeof change.status !== "undefined" && blog.status !== change.status;
    // Anything else (e.g. only the operational `exportedBy` export marker
    // changed, see model/blog.js markAsExported) is not worth a message -
    // without this check every setAndSave() call, regardless of which
    // field it touched, used to post "changed status to undefined".
    if (!isCreate && !isStatusChange) return callback();

    let subject = blogNameSlack(blog.name, change.name);

    if (isCreate) {
      subject += " was created\n";
    } else {
      subject += " changed status to " + change.status + "\n";
    }
    const username = botName + "(" + user.OSMUser + ")";

    if (this.slack) {
      this.slack.send({
        text: subject,
        channel: this.channel,
        username: username,
        icon_url: iconUrl
      }, callback);
    } else return callback();
  }
};

function blogNameSlack(blog, change) {
  debug("blogNameSlack");
  if (change) return "<" + osmbcUrl + "/blog/" + change + "|" + change + ">";
  return "<" + osmbcUrl + "/blog/" + blog + "|" + blog + ">";
}

function articleNameSlack(article, change) {
  debug("articleNameSlack");
  let title = article.title;
  if (change) title = change;
  if (!title) title = "";
  title = title.replaceAll("<", "«");
  title = title.replaceAll(">", "»");
  title = title.replaceAll("|", "-");

  return "<" + osmbcUrl + "/article/" + article.id + "|" + title + ">";
}












const iteratorReceiver = new IteratorReceiver({});
let channelReceiverMap = {};


let registered = false;
let slackhook = null;

export const initialiseSlackReceiver = function initialiseSlackReceiver(callback) {
  debug("initialiseSlackReceiver");
  slackhook = config.getValue("slacktool");
  messageCenter.initialise();
  configModule.getConfigObject("slacknotification", function(err, slackConfig) {
    if (err) return callback(err);
    const channelList = slackConfig.getJSON();

    channelReceiverMap = {};
    for (let i = 0; i < channelList.length; i++) {
      const channel = channelList[i];
      if (!channel || !channel.channel) continue;
      if (channel.channel.substring(0, 1) !== "#") continue;
      channelReceiverMap["Slack Connection " + i] = new ConfigFilter(channel, new SlackReceiver(channel.slack + channel.channel, channel.slack, channel.channel));
    }
    iteratorReceiver.receiverMap = channelReceiverMap;
    assert(messageCenter.global);
    if (!registered) {
      messageCenter.global.registerReceiver(suppressMigrationNotifications(iteratorReceiver));
      registered = true;
    }
    if (callback) return callback();
  });
};


