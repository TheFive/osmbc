// Queries for lists and counts over many articles that must not load the
// complete texts of all of them (a list of closed issues has ten thousands).

import { promisify } from "util";

import db from "./db.js";
import pgMap from "./pgMap.js";
import articleModule from "./article.js";
import language from "./language.js";
import logModule from "./logModule.js";
import translator from "./translator.js";

const query = promisify(db.query);
const countRows = promisify(pgMap.count);

// One character more than "no translation" has, so a longer text that begins
// with it stays a different text. Article.textStatus needs no more.
const TEXT_START = "no translation".length + 1;

// a column name in SQL, also for a language like "PT-BR"
function quoted(name) {
  return '"' + name.replaceAll('"', '""') + '"';
}

/**
 * Number of articles `articleModule.find` would return, without loading them.
 * @param {object} search field conditions as for find, blog as name
 * @returns {Promise<number>} the number
 */
export function countArticles(search) {
  return countRows({ table: "article" }, search);
}

/**
 * The articles of a search with just enough data for `Article.textStatus`:
 * id, blog, category and the first characters of every text. Never save or
 * show one of them.
 * @param {object} search field conditions as for articleModule.find, blog as name
 * @param {object} [order] order as for find
 * @returns {Promise<Article[]>} incomplete articles
 */
export async function findTextStates(search, order) {
  const texts = Object.keys(language.getLanguages()).map((lang) => quoted("markdown" + lang));
  const { where, params } = pgMap.whereFor(search);
  const parameters = [...params];
  const orderBy = pgMap.orderFor(order, parameters);
  // jsonb_to_record unpacks an article once; data->>'…' would do it again
  // for every language
  const sql = "select id, fields.* from article cross join lateral (" +
    `select blog, "categoryEN"${texts.map((t) => `, left(${t}, ${TEXT_START}) as ${t}`).join("")} ` +
    `from jsonb_to_record(data) as x(blog text, "categoryEN" text${texts.map((t) => `, ${t} text`).join("")})) fields` +
    where + orderBy;
  const result = await query(sql, parameters);
  // id is a bigint, which the driver returns as text
  return result.rows.map((row) => articleModule.create(row));
}

/**
 * Complete articles by id, in the order of the ids.
 * @param {Array<string|number>} ids article ids
 * @returns {Promise<Article[]>} the articles that exist
 */
export async function findArticlesByIds(ids) {
  if (ids.length === 0) return [];
  const articles = await articleModule.find({ sql: "where id = any($1::bigint[])", params: [ids] });
  const byId = new Map(articles.map((article) => [String(article.id), article]));
  return ids.map((id) => byId.get(String(id))).filter(Boolean);
}

/**
 * Fills the authors of those articles a translation service ever wrote a
 * change for, so that `Article.isTranslatedAutomated` answers right for all
 * given articles. Reading the authors of every article is the expensive part
 * of a list; the others can't be translated automatically anyway.
 * @param {Article[]} articles articles, may be incomplete (findTextStates)
 */
export async function fillTranslationAuthors(articles) {
  const services = Object.values(translator).map((service) => service.user).filter(Boolean);
  const ids = new Set(await logModule.findArticlesChangedBy(articles.map((a) => a.id), services));
  const candidates = articles.filter((article) => ids.has(String(article.id)));
  await promisify(articleModule.calculateDerivedFromChangesForList)(candidates);
}
