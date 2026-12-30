// Review comments of a language, kept in the blog field `reviewComment<XX>`:
//   [{ user, text, timestamp, editstamp? }]
// Two texts are no comments but markers in the same list: the review was
// started, a personal review is running. Pure checks on the blog's data;
// Blog (model/blog.js) writes them.

import { FORBIDDEN, CONFLICT, BAD_REQUEST } from "http-status-codes";
import { parseCommentIndex } from "../util/commentIndex.js";

export const REVIEW_STARTED = "startreview";
export const REVIEW_RUNNING = "reviewing...";

/** how far back the own review comments are counted for the suggestions */
export const FREQUENT_COMMENT_MONTHS = 12;
const FREQUENT_COMMENT_MIN_USES = 2;
const FREQUENT_COMMENT_MAX_ENTRIES = 10;

function errorWithStatus(status, message) {
  return Object.assign(new Error(message), { status: status });
}

function isMarker(text) {
  return text === REVIEW_STARTED || text === REVIEW_RUNNING;
}

// a browser sends the line breaks of a textarea as CRLF
function sameText(a, b) {
  const normalise = (text) => String(text ?? "").replace(/\r\n/g, "\n").trim();
  return normalise(a) === normalise(b);
}

/**
 * Tells whether a review comment text is empty; editing a comment to an
 * empty text deletes it.
 * @param {string} text the text
 * @returns {boolean} true for an empty text or only white space
 */
export function isEmptyReviewComment(text) {
  return text.trim() === "";
}

/**
 * The rules for writing a review comment, new or changed: the language is
 * not closed, and the text is none of the markers (the views would take
 * it for one).
 * @param {object} blog blog data
 * @param {string} lang language id
 * @param {string} text the comment
 * @returns {Error|null} error with `status` (400, 409), or null
 */
export function checkReviewComment(blog, lang, text) {
  if (typeof text !== "string") return errorWithStatus(BAD_REQUEST, "Review comment must be a text");
  if (blog["close" + lang]) return errorWithStatus(CONFLICT, "Language " + lang + " is closed, its review comments can not be changed.");
  if (isMarker(text)) return errorWithStatus(BAD_REQUEST, "Review comment >" + text + "< is reserved");
  return null;
}

/**
 * Checks that `user` may change the review comment number `index`: it
 * exists, is a comment and no marker, is their own, and still has the text
 * the user saw (numbers move when an entry before it is deleted).
 * @param {object[]|undefined} reviews review list of the language
 * @param {object} user acting user (OSMUser)
 * @param {number|string} index index in the list
 * @param {string} [oldText] text the user saw; undefined = not checked (page
 *   loaded before the form sent it)
 * @returns {Error|null} error with `status` (400, 403, 409), or null
 */
export function checkOwnReviewComment(reviews, user, index, oldText) {
  const review = (reviews ?? [])[parseCommentIndex(index)];
  if (!review || isMarker(review.text)) return errorWithStatus(BAD_REQUEST, "There is no review comment with this number.");
  if (review.user !== user.OSMUser) return errorWithStatus(FORBIDDEN, ">" + user.OSMUser + "< is not allowed to change review");
  if (oldText !== undefined && !sameText(oldText, review.text)) {
    return errorWithStatus(CONFLICT, "The review comments were changed in the meantime. Please reload the page.");
  }
  return null;
}

// "Done.", "done" and " Done! " are the same comment
function comparableText(text) {
  const lower = text.replace(/\r\n/g, "\n").trim().toLowerCase();
  let end = lower.length;
  while (end > 0 && ".! \n".includes(lower[end - 1])) end--;
  return end > 0 ? lower.slice(0, end) : lower;
}

/**
 * The texts somebody writes again and again, as suggestions for the next
 * review comment. Upper/lower case and a final "." or "!" make no
 * difference; the spelling used last is the one returned.
 * @param {string[]} texts review comments of one user, oldest first; markers
 *   and empty texts are skipped
 * @returns {string[]} texts used at least twice, most frequent first (the
 *   one used last first, if equal), at most 10
 */
export function frequentComments(texts) {
  const uses = new Map();
  texts.forEach((text, position) => {
    if (isMarker(text) || isEmptyReviewComment(text)) return;
    const key = comparableText(text);
    const count = (uses.get(key)?.count ?? 0) + 1;
    uses.set(key, { text: text.trim(), count: count, last: position });
  });
  return [...uses.values()]
    .filter((use) => use.count >= FREQUENT_COMMENT_MIN_USES)
    .sort((a, b) => b.count - a.count || b.last - a.last)
    .slice(0, FREQUENT_COMMENT_MAX_ENTRIES)
    .map((use) => use.text);
}
