/**
 * Summary of the latest editorial changes for the start page: per issue,
 * how many changes were made in each language (texts, reviews, close,
 * correction) and in the fields all languages share (title, collection,
 * category, ...).
 */
import db from "./db.js";
import language from "./language.js";
import _debug from "debug";

const debug = _debug("OSMBC:model:recentChanges");

// fields that belong to one language: article text, and the blog's
// review, close, export and correction entries of that language
const LANGUAGE_FIELDS = ["markdown", "reviewComment", "close", "exported", "correction"];
const LANGUAGE_PROPERTY = new RegExp("^(" + LANGUAGE_FIELDS.join("|") + ")([A-Za-z-]+)$");

/**
 * Language of a changed property: `markdownDE`, `reviewCommentDE`,
 * `closeDE` ... → `DE`; fields all languages share (title, collection,
 * categoryEN, comment, status ...) → null.
 * @param {string} property changed field
 * @returns {string|null}
 */
export function languageOfProperty(property) {
  const match = LANGUAGE_PROPERTY.exec(property || "");
  if (!match || !language.getLid().includes(match[2])) return null;
  return match[2];
}

/**
 * History log filter for all fields of one language (pgMap `IN(...)`).
 * @param {string} lang language id
 * @returns {string} value for the `property` parameter of /changes/log
 */
export function languagePropertyFilter(lang) {
  return "IN(" + LANGUAGE_FIELDS.map((f) => f + lang).join(",") + ")";
}

/**
 * Groups counted rows `{blog, property, count}` by issue.
 * @param {Array<{blog: string, property: string, count: (number|string)}>} rows
 * @returns {Array<{blog: string, total: number, general: number,
 *   languages: Array<{lang: string, count: number, property: string}>}>}
 *   newest issue name first, languages in the configured order; `property`
 *   is the history log filter of the language
 */
export function groupChanges(rows) {
  const byBlog = new Map();
  for (const row of rows) {
    if (!byBlog.has(row.blog)) byBlog.set(row.blog, { blog: row.blog, total: 0, general: 0, perLang: {} });
    const entry = byBlog.get(row.blog);
    const count = Number(row.count);
    entry.total += count;
    const lang = languageOfProperty(row.property);
    if (lang) entry.perLang[lang] = (entry.perLang[lang] || 0) + count;
    else entry.general += count;
  }
  const lids = language.getLid();
  const result = [...byBlog.values()].map((entry) => ({
    blog: entry.blog,
    total: entry.total,
    general: entry.general,
    languages: lids.filter((l) => entry.perLang[l]).map((l) => ({ lang: l, count: entry.perLang[l], property: languagePropertyFilter(l) }))
  }));
  result.sort((a, b) => b.blog.localeCompare(a.blog, undefined, { numeric: true }));
  return result;
}

/**
 * Changes to issues and articles since `since`, grouped by issue and language.
 * @param {Date} since start of the period
 * @param {function(Error|null, Array=)} callback result of groupChanges
 */
export function summariseChangesSince(since, callback) {
  debug("summariseChangesSince");
  const sql = "select data->>'blog' as blog, data->>'property' as property, count(*) as count from changes " +
    "where data->>'timestamp' >= $1 and data->>'table' in ('blog', 'article') and data->>'blog' is not null " +
    "group by 1, 2";
  db.query(sql, [since.toISOString()], function(err, result) {
    if (err) return callback(err);
    return callback(null, groupChanges(result.rows));
  });
}
