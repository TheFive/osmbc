// Why a user gets a notification mail: the profile setting behind it.
// UserConfigFilter asks these functions whether to send a mail at all,
// MailReceiver asks the same functions why, for the footer that tells the
// reader which setting to change to stop such mails. One rule for both,
// so the footer never names a setting that did not cause the mail.

import util from "../util/util.js";
import { articleChangeWanted, userArticleSettings } from "./articleChangeFilter.js";

// profile labels (views/user.pug) of the settings that cause mails
const SETTINGS = {
  mailAllComment: { label: "Mail All Comments", inProfile: true },
  mailComment: { label: "Mail for mentions", inProfile: true },
  mailCommentGeneral: { label: "Thread Mentioning", inProfile: true },
  notifyNewCollection: { label: "New Submissions", inProfile: true },
  notifyCollectionChange: { label: "Changed Collections", inProfile: true },
  notifyGuestTextChange: { label: "Text Changes by Guests", inProfile: true },
  mailBlogLanguageStatusChange: { label: "Mail Change in Review Status", inProfile: true },
  // old setting without a profile field (no user had it on 2026-12-07)
  mailBlogStatusChange: { label: "Blog Status Change", inProfile: false }
};

// a guest gets a comment mail only when mentioned by name
const GUEST_MENTION = Object.freeze({ guestMention: true });

function reason(setting, detail) {
  return Object.assign({ setting: setting, detail: detail }, SETTINGS[setting]);
}

function asList(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === "string" && value !== "") return [value];
  return [];
}

// the whole thread as one text, with an "@author" behind every comment
// other than `comment`, so a user who wrote in the thread is "mentioned"
function threadText(article, comment) {
  return (article.commentList || []).map(function (item) {
    if (item.text === comment) return item.text;
    return item.text + " @" + item.user + " ";
  }).join(" ### ");
}

/**
 * Why `user` gets a mail about a new or edited comment, or null if not.
 * Order: "Mail All Comments", then a "Mail for mentions" entry named in
 * the comment, then (with "Thread Mentioning") an entry named anywhere in
 * the thread or the user's own earlier comment. A guest only when the
 * comment mentions the guest by name.
 * @param {object} user receiving user with its mail settings
 * @param {object} article the article with its comment list
 * @param {string} comment text of the new or edited comment
 * @returns {object|null} reason ({setting, label, detail, inProfile} or {guestMention}) or null
 */
export function commentMailReason(user, article, comment) {
  if (user.access === "guest") return util.mentions(comment, user.OSMUser) ? GUEST_MENTION : null;
  if (user.mailAllComment === "true") return reason("mailAllComment");
  const names = asList(user.mailComment);
  const inComment = names.find((name) => util.mentions(comment, name));
  if (inComment) return reason("mailComment", "@" + inComment);
  if (user.mailCommentGeneral !== "true") return null;
  const thread = threadText(article, comment);
  const inThread = names.find((name) => util.mentions(thread, name));
  return inThread ? reason("mailCommentGeneral", "@" + inThread) : null;
}

/**
 * Why `user` gets a mail about an article change, or null if not. Only
 * full users get article changes (issue #1170).
 * @param {object} user receiving user with its notify settings
 * @param {object} kind classifyArticleChange result
 * @returns {object|null} reason or null
 */
export function articleMailReason(user, kind) {
  if (user.access !== "full") return null;
  const settings = userArticleSettings(user);
  const none = { newSubmission: false, collectionChange: false, textLangs: [], byGuest: kind.byGuest };
  if (articleChangeWanted(Object.assign({}, none, { newSubmission: kind.newSubmission }), settings)) return reason("notifyNewCollection");
  if (articleChangeWanted(Object.assign({}, none, { collectionChange: kind.collectionChange }), settings)) return reason("notifyCollectionChange");
  if (articleChangeWanted(Object.assign({}, none, { textLangs: kind.textLangs }), settings)) return reason("notifyGuestTextChange");
  return null;
}

/**
 * Why `user` gets a mail about a review or close step of a language, or
 * null if not.
 * @param {object} user receiving user
 * @param {string} lang language id of the step
 * @returns {object|null} reason or null
 */
export function languageStatusMailReason(user, lang) {
  if (user.access === "guest") return null;
  if (!asList(user.mailBlogLanguageStatusChange).includes(lang)) return null;
  return reason("mailBlogLanguageStatusChange", lang);
}

/**
 * Why `user` gets a mail about a blog status change, or null if not.
 * @param {object} user receiving user
 * @returns {object|null} reason or null
 */
export function blogStatusMailReason(user) {
  if (user.access === "guest") return null;
  return (user.mailBlogStatusChange === "true") ? reason("mailBlogStatusChange") : null;
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" })[c]);
}

/**
 * The footer of a notification mail: why it came and how to stop it,
 * with a link to the reader's own profile. Empty without a reason (e.g. a
 * mail sent without UserConfigFilter).
 * @param {object|null} mailReason result of one of the *MailReason functions
 * @param {string} profileUrl absolute URL of the reader's own profile page
 * @returns {string} HTML to append to the mail
 */
export function mailFooterHtml(mailReason, profileUrl) {
  if (!mailReason) return "";
  const link = "<a href=\"" + escapeHtml(profileUrl) + "\">click here</a>";
  let text;
  if (mailReason.guestMention) {
    text = "You get this mail because you were mentioned in a comment. " +
      "To stop mails from OSMBC, " + link + " to open your OSMBC profile and delete your email address.";
  } else {
    const label = "\"" + escapeHtml(mailReason.label) + "\"";
    const detail = mailReason.detail ? " (" + escapeHtml(mailReason.detail) + ")" : "";
    text = "You get this mail because of your OSMBC setting " + label + detail + ". ";
    if (mailReason.inProfile) {
      text += "To stop these mails, " + link + " to open your OSMBC profile and change the setting " + label + ".";
    } else {
      text += "This setting is not shown in the profile; to stop these mails, ask an OSMBC admin.";
    }
  }
  return "<hr><p class=\"osmbc-mail-reason\">" + text + "</p>";
}
