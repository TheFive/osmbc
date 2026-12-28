// Mentions of users in comments (`@name`).
//
// OSM names may contain spaces, dots and hyphens, so `@Foo-Bar` could mean
// the user `Foo-Bar` or the user `Foo`. A mention can open an article to a
// guest (Article.isOpenForGuest), so it must count for one user only: the
// one with the longest name that fits. The names of all users are kept in
// memory: loaded at start, added when a user is created or renamed.

import util from "../util/util.js";
import language from "./language.js";

const ALL_MENTION = "all";

// lower case name of every known user
const knownNames = new Set();

/**
 * Adds a user name to the known names (user created or renamed).
 * @param {string} [name] OSMBC user name; a user may have none yet
 */
export function addKnownUserName(name) {
  if (typeof name === "string" && name !== "") knownNames.add(name.toLowerCase());
}

/**
 * Loads the names of all users (at start), whatever their access.
 * @param {Array<object>} users users with OSMUser
 */
export function loadKnownUserNames(users) {
  for (const user of users || []) addKnownUserName(user.OSMUser);
}

// `@all` and `@DE` address everybody or a language team, never the user
// who happens to have that name
function isGroupName(name) {
  const lower = name.toLowerCase();
  return lower === ALL_MENTION || language.getLid().some((lang) => lang.toLowerCase() === lower);
}

/**
 * Tells whether a comment mentions `@name`, where a longer user name wins:
 * `@Foo-Bar` is no mention of `Foo` if there is a user `Foo-Bar`.
 * @param {string} comment comment text
 * @param {string} name user name, language id or "all"
 * @returns {boolean} true if the comment mentions the name
 */
export function mentionsName(comment, name) {
  if (!util.mentions(comment, name)) return false;
  const lower = name.toLowerCase();
  const longerNames = [...knownNames].filter((known) => known.length > lower.length && known.startsWith(lower));
  if (longerNames.length === 0) return true;
  // every part starts right behind an "@"
  return comment.split("@").slice(1).some((part, index, parts) => {
    // a name may contain an "@" itself, so look at the rest of the comment
    const rest = "@" + parts.slice(index).join("@");
    return util.startsWithMention(rest, name) && !longerNames.some((longer) => util.startsWithMention(rest, longer));
  });
}

/**
 * Tells whether a comment mentions the user `name`. Like mentionsName, but
 * a user named like a language or "all" is never mentioned.
 * @param {string} comment comment text
 * @param {string} name OSMBC user name
 * @returns {boolean} true if the comment mentions this user
 */
export function mentionsUser(comment, name) {
  if (typeof name !== "string" || isGroupName(name)) return false;
  return mentionsName(comment, name);
}

/** Test helper: forgets all known names. */
export function flushKnownUserNames() {
  knownNames.clear();
}
