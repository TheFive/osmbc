// Types and lengths of the article values, checked before a save.

import { checkTexts, checkLength } from "./fieldTypes.js";

const TEXT_FIELDS = new Set(["title", "collection", "blog", "categoryEN", "predecessorId", "unpublishReason", "unpublishReference",
  "commentStatus", "firstCollector", "addComment"]);
const MARKDOWN = "markdown";

/** Highest number of characters; longer texts are refused, never cut. */
export const MAX_LENGTH = Object.freeze({ title: 500, collection: 10000, markdown: 100000, comment: 20000 });

function isTextField(field) {
  return TEXT_FIELDS.has(field) || field.startsWith(MARKDOWN);
}

/**
 * Checks that the texts of an article are texts, also the old values a
 * page sends along.
 * @param {object} data the changes passed to setAndSave, optional `old`
 * @returns {Error|null} error with status 400, null if all is fine
 */
export function checkArticleTypes(data) {
  return checkTexts(data, isTextField) || checkTexts(data.old ?? {}, isTextField);
}

/**
 * Checks the length of the changed texts. Old texts that are longer stay
 * valid while nobody changes them.
 * @param {object} article the article before the change
 * @param {object} data the changes passed to setAndSave
 * @returns {Error|null} error with status 400, null if all is fine
 */
export function checkArticleLengths(article, data) {
  for (const field of Object.keys(data)) {
    const maxLength = MAX_LENGTH[field.startsWith(MARKDOWN) ? MARKDOWN : field];
    if (!maxLength || typeof data[field] !== "string" || data[field] === article[field]) continue;
    const error = checkLength("The " + field, data[field], maxLength);
    if (error) return error;
  }
  return null;
}

/**
 * Checks the text of a new or edited comment.
 * @param {string} text comment text from the request
 * @returns {Error|null} error with status 400 if it is no text or too long
 */
export function checkCommentText(text) {
  return checkTexts({ comment: text ?? null }, () => true) || checkLength("The comment", text, MAX_LENGTH.comment);
}
