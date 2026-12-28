// Type and length checks for values that come from a request. JSON bodies
// can hold any type and a form field sent twice arrives as a list, but the
// models work with texts: a stored number or object breaks later pages.

import { BAD_REQUEST } from "http-status-codes";

function badRequest(message) {
  return Object.assign(new Error(message), { status: BAD_REQUEST });
}

/**
 * Checks that every given value of a text field is a text.
 * @param {object} data field name to value
 * @param {function(string): boolean} isTextField tells for a field name
 *   whether it holds a text
 * @returns {Error|null} error with status 400 for the first wrong value
 */
export function checkTexts(data, isTextField) {
  for (const field of Object.keys(data)) {
    if (data[field] === undefined || !isTextField(field)) continue;
    if (typeof data[field] !== "string") return badRequest("The value of " + field + " must be a text");
  }
  return null;
}

/**
 * Checks that every given value of a list field is a list of texts.
 * @param {object} data field name to value
 * @param {string[]} listFields names of the list fields
 * @returns {Error|null} error with status 400 for the first wrong value
 */
export function checkTextLists(data, listFields) {
  for (const field of listFields) {
    const value = data[field];
    if (value === undefined) continue;
    if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string")) {
      return badRequest("The value of " + field + " must be a list of texts");
    }
  }
  return null;
}

/**
 * Checks the length of a text; line breaks count as one character.
 * @param {string} label name of the text for the message
 * @param {string} text the text
 * @param {number} maxLength highest number of characters
 * @returns {Error|null} error with status 400 if the text is too long
 */
export function checkLength(label, text, maxLength) {
  const length = text.replace(/\r\n/g, "\n").length;
  if (length <= maxLength) return null;
  return badRequest(label + " is too long: " + length + " characters, at most " + maxLength + " are possible");
}
