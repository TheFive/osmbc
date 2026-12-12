// Corrections: a closed language that is reopened to fix something after
// the issue was finished. Kept in the blog field `corrections`:
//   [{ lang, reasons: [{ text, user, timestamp }], openedBy, openedAt,
//      closedBy?, closedAt? }]
// A correction is open until its language is closed again; at most one per
// language is open. Closed entries stay as the issue's correction history.
// Pure functions on the blog's data; Blog (model/blog.js) writes them.

function correctionsOf(blog) {
  return Array.isArray(blog.corrections) ? blog.corrections : [];
}

/**
 * The open correction of a language.
 * @param {object} blog blog data
 * @param {string} lang language id
 * @returns {object|null} entry without `closedAt`, or null
 */
export function openCorrectionOf(blog, lang) {
  return correctionsOf(blog).find((entry) => entry.lang === lang && !entry.closedAt) || null;
}

/**
 * Languages with an open correction, in the order they were opened.
 * @param {object} blog blog data
 * @returns {string[]}
 */
export function languagesInCorrection(blog) {
  return correctionsOf(blog).filter((entry) => !entry.closedAt).map((entry) => entry.lang);
}

/**
 * All corrections of a language, oldest first (open and closed).
 * @param {object} blog blog data
 * @param {string} lang language id
 * @returns {object[]}
 */
export function correctionsForLanguage(blog, lang) {
  return correctionsOf(blog).filter((entry) => entry.lang === lang);
}

/**
 * Start a correction of `lang` (the language is reopened).
 * @param {object} blog blog data, `corrections` is changed in place
 * @param {string} lang language id
 * @param {string} user OSM user name
 * @param {string} reason checked reason (model/blogStatus.js checkReason)
 * @param {string} timestamp ISO time
 */
export function openCorrection(blog, lang, user, reason, timestamp) {
  if (!Array.isArray(blog.corrections)) blog.corrections = [];
  blog.corrections.push({
    lang: lang,
    reasons: [{ text: reason, user: user, timestamp: timestamp }],
    openedBy: user,
    openedAt: timestamp
  });
}

/**
 * Add a further reason to the open correction of `lang`.
 * @param {object} blog blog data
 * @param {string} lang language id
 * @param {string} user OSM user name
 * @param {string} reason checked reason
 * @param {string} timestamp ISO time
 * @returns {boolean} false if `lang` has no open correction
 */
export function addReason(blog, lang, user, reason, timestamp) {
  const entry = openCorrectionOf(blog, lang);
  if (!entry) return false;
  entry.reasons.push({ text: reason, user: user, timestamp: timestamp });
  return true;
}

/**
 * End the open correction of `lang` (the language is closed again); does
 * nothing if there is none.
 * @param {object} blog blog data
 * @param {string} lang language id
 * @param {string} user OSM user name
 * @param {string} timestamp ISO time
 */
export function closeCorrection(blog, lang, user, timestamp) {
  const entry = openCorrectionOf(blog, lang);
  if (!entry) return;
  entry.closedBy = user;
  entry.closedAt = timestamp;
}
