/**
 * Editor activity for the start page: per issue, how many article changes
 * editors (persons, no service users or automatic steps) made in each
 * language and in the fields all languages share (title, collection,
 * category, comments), plus the languages in an open correction.
 */
import db from "./db.js";
import language from "./language.js";
import { nonPersonUserNames } from "./serviceUsers.js";
import _debug from "debug";

const debug = _debug("OSMBC:model:recentChanges");

const TEXT_PROPERTY = /^markdown([A-Za-z-]+)$/;

/**
 * Language of a changed article field: `markdownDE` → `DE`; shared
 * fields (title, collection, categoryEN, comment ...) → null.
 * @param {string} property changed field
 * @returns {string|null}
 */
export function languageOfProperty(property) {
  const match = TEXT_PROPERTY.exec(property || "");
  if (!match || !language.getLid().includes(match[1])) return null;
  return match[1];
}

function emptyRow(blog) {
  return { blog: blog, total: 0, general: 0, cells: {} };
}

function cell(row, lang) {
  if (!row.cells[lang]) row.cells[lang] = { count: 0, correction: false };
  return row.cells[lang];
}

/**
 * Builds the activity table from counted change rows and the open
 * corrections. An issue with an open correction gets a row even without
 * changes.
 * @param {Array<{blog: string, property: string, count: (number|string)}>} rows
 * @param {Array<{blog: string, correction: object}>} corrections as
 *   findRecentCorrections returns them (closed ones are ignored)
 * @returns {{languages: string[], rows: Array<{blog: string, total: number,
 *   general: number, cells: Object<string, {count: number, correction: boolean}>}>}}
 *   languages with a change or correction in configured order, rows with
 *   the newest issue name first
 */
export function activityTable(rows, corrections) {
  const byBlog = new Map();
  const rowOf = (blog) => {
    if (!byBlog.has(blog)) byBlog.set(blog, emptyRow(blog));
    return byBlog.get(blog);
  };
  for (const r of rows) {
    const row = rowOf(r.blog);
    const count = Number(r.count);
    row.total += count;
    const lang = languageOfProperty(r.property);
    if (lang) cell(row, lang).count += count;
    else row.general += count;
  }
  for (const { blog, correction } of corrections || []) {
    if (correction.closedAt) continue;
    cell(rowOf(blog), correction.lang).correction = true;
  }
  const result = [...byBlog.values()];
  result.sort((a, b) => b.blog.localeCompare(a.blog, undefined, { numeric: true }));
  const used = new Set(result.flatMap((row) => Object.keys(row.cells)));
  return { languages: language.getLid().filter((l) => used.has(l)), rows: result };
}

/**
 * Article changes by editors since `since`, counted per issue and field.
 * @param {Date} since start of the period
 * @param {function(Error|null, Array<{blog: string, property: string, count: string}>=)} callback
 */
export function countEditorChangesSince(since, callback) {
  debug("countEditorChangesSince");
  const sql = "select data->>'blog' as blog, data->>'property' as property, count(*) as count from changes " +
    "where data->>'timestamp' >= $1 and data->>'table' = 'article' and data->>'blog' is not null " +
    "and not (coalesce(data->>'user', '') = any($2)) group by 1, 2";
  db.query(sql, [since.toISOString(), nonPersonUserNames()], function(err, result) {
    if (err) return callback(err);
    return callback(null, result.rows);
  });
}
