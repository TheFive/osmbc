/**
 * Rules for the category list of a blog (`blog.categories`): an array of
 * `{ EN: "Mapping", DE: "Kartierung", ... }`, one entry per category, in
 * the order of the issue. `EN` is the key articles store in `categoryEN`.
 * Used by Blog.changeCategories (model/blog.js).
 */
import { BAD_REQUEST, CONFLICT } from "http-status-codes";
import language from "./language.js";
import { UNPUBLISHED, NO_CATEGORY_YET } from "./specialCategories.js";

function error(message, status) {
  const result = new Error(message);
  result.status = status;
  return result;
}

function checkEntry(entry, index, lids) {
  const position = "Category " + (index + 1);
  if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
    return position + " is not a list of names per language";
  }
  if (typeof entry.EN !== "string" || entry.EN.trim() === "") return position + " has no EN name";
  for (const key of Object.keys(entry)) {
    if (!lids.includes(key)) return position + " (" + entry.EN + ") has the unknown language >" + key + "<";
    if (typeof entry[key] !== "string") return position + " (" + entry.EN + ") has no text for " + key;
  }
  return null;
}

/**
 * Checks the form of a new category list: an array of entries with a
 * non-empty `EN` name, only configured language ids as keys, text values,
 * no `EN` name twice, and the workflow categories (`-- no category yet --`,
 * `--unpublished--`) kept if the current list has them. A language id that is no longer configured
 * stays allowed if the current list already has it (old blogs).
 * @param {*} categories the list as it came from the form
 * @param {Array} oldCategories current list of the blog
 * @returns {Error|null} error with status 400, null if the list is fine
 */
export function checkCategoryList(categories, oldCategories) {
  if (!Array.isArray(categories) || categories.length === 0) {
    return error("Categories must be a list of categories", BAD_REQUEST);
  }
  const lids = [...language.getLid()];
  for (const entry of oldCategories || []) {
    if (entry && typeof entry === "object") lids.push(...Object.keys(entry));
  }
  const seen = new Set();
  for (let i = 0; i < categories.length; i++) {
    const problem = checkEntry(categories[i], i, lids);
    if (problem) return error(problem, BAD_REQUEST);
    if (seen.has(categories[i].EN)) return error("Category " + categories[i].EN + " is listed twice", BAD_REQUEST);
    seen.add(categories[i].EN);
  }
  const hadBefore = new Set((oldCategories || []).map((c) => (c && typeof c === "object") ? c.EN : c));
  for (const needed of [NO_CATEGORY_YET, UNPUBLISHED]) {
    if (hadBefore.has(needed) && !seen.has(needed)) return error("Category " + needed + " is needed by the workflow and can't be removed", BAD_REQUEST);
  }
  return null;
}

/**
 * Checks that no category in use goes away. Renaming the EN name counts as
 * removing it, because articles store the EN name.
 * @param {Array} oldCategories current list of the blog
 * @param {Array} newCategories checked new list
 * @param {Array<string>} usedCategories `categoryEN` of the blog's articles
 * @returns {Error|null} error with status 409, null if nothing in use is removed
 */
export function checkRemovedCategories(oldCategories, newCategories, usedCategories) {
  const kept = new Set(newCategories.map((c) => c.EN));
  const removed = (oldCategories || [])
    .map((c) => (typeof c === "string") ? c : c.EN)
    .filter((name) => !kept.has(name) && usedCategories.includes(name));
  if (removed.length === 0) return null;
  return error("Category in use by articles of this blog, can't be removed or renamed: " + removed.join(", "), CONFLICT);
}
