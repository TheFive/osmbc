// Checks of the blog details (name, period) before they are saved. The
// name becomes part of URLs, queries and page scripts, so only harmless
// characters are allowed. Only changed values are checked: old blogs keep
// a name or date that would be refused today.

import { BAD_REQUEST } from "http-status-codes";
import { checkTexts } from "./fieldTypes.js";

const NAME_MAX_LENGTH = 100;
const DATE_FIELDS = ["startDate", "endDate"];
const isoDate = /^\d{4}-\d\d-\d\d(T\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)?)?$/;

function badRequest(message) {
  return Object.assign(new Error(message), { status: BAD_REQUEST });
}

function checkName(name) {
  const allowed = typeof name === "string" && name.length <= NAME_MAX_LENGTH && name.trim() === name &&
    /^[\p{L}\p{N} _.()-]+$/u.test(name) && /[\p{L}\p{N}]/u.test(name);
  if (!allowed) {
    return badRequest("The blog name may contain letters, digits, spaces and - _ . ( ) only (at most " + NAME_MAX_LENGTH + " characters)");
  }
  // find() reads a value that starts with IN as a list (model/pgMap.js)
  if (name.startsWith("IN")) return badRequest("The blog name can not start with IN");
  return null;
}

function checkDate(field, value) {
  if (typeof value === "string" && isoDate.test(value) && !Number.isNaN(Date.parse(value))) return null;
  return badRequest("The " + field + " of a blog must be a date like 2026-01-31 or 2026-01-31T00:00:00.000Z");
}

// name and dates have their own checks below
function isTextField(field) {
  return field === "markdownImage" || field.startsWith("teamString");
}

/**
 * Checks a changed name, startDate and endDate of a blog, and that the
 * team lines and the picture text are texts.
 * @param {object} blog the blog before the change
 * @param {object} data the changes passed to setAndSave
 * @returns {Error|null} error with status 400, null if all values are fine
 */
export function checkBlogFields(blog, data) {
  const typeError = checkTexts(data, isTextField);
  if (typeError) return typeError;
  // an empty value for a field the blog never had is no change
  const changed = (field) => typeof data[field] !== "undefined" && data[field] !== blog[field] &&
    !(data[field] === "" && typeof blog[field] === "undefined");
  if (changed("name")) {
    const nameError = checkName(data.name);
    if (nameError) return nameError;
  }
  for (const field of DATE_FIELDS) {
    if (!changed(field)) continue;
    const dateError = checkDate(field, data[field]);
    if (dateError) return dateError;
  }
  return null;
}
