/**
 * Blog names that are no issue but a place for articles. They are stored
 * in `article.blog`, so the values must never change. No blog record
 * exists for them (articles found there get `_blog: null`).
 */

/** Articles kept for a later issue. */
export const FUTURE = "Future";

/** Personal action list (only shown in the TheFiveBC app). */
export const TBC = "TBC";

/** Unpublished articles moved out of their blog. */
export const TRASH = "Trash";

/** Submissions of guests, waiting for an editor to accept or deny them. */
export const GUEST = "Guest";

const SPECIAL_BLOGS = new Set([FUTURE, TBC, TRASH, GUEST]);

/**
 * Whether `name` is one of the special blogs above (not an issue).
 * @param {string} name blog name of an article
 * @returns {boolean} true for Future, TBC, Trash and Guest
 */
export function isSpecialBlog(name) {
  return SPECIAL_BLOGS.has(name);
}
