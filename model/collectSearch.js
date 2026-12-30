import { BAD_REQUEST } from "http-status-codes";

import articleModule from "./article.js";
import configModule from "./config.js";
import util from "../util/util.js";

const NEWEST_BLOG_FIRST = { column: "blog", desc: true };

// http and https, with and without the slash at the end are the same link
// for the full text search, so they are the same here too.
function comparable(link) {
  const address = link.replace(/^https?:\/\//, "");
  // no /\/+$/ here: its time grows with the square of the number of slashes
  let end = address.length;
  while (end > 0 && address[end - 1] === "/") end--;
  return address.slice(0, end);
}

// The lines of the text joined by one space, without empty lines.
function joinLines(text) {
  return text.split(/[\r\n]/).map((line) => line.trim()).filter(Boolean).join(" ");
}

// The links of the config "ignoreforsearch". Without "- " in front of the
// lines (as in data/ignoreforsearch.yaml) YAML reads all of them as one
// text, so entries are split at white space.
function generalLinks() {
  const entries = [configModule.getConfig("ignoreforsearch")].flat().filter((entry) => typeof entry === "string");
  return new Set(entries.flatMap((entry) => entry.split(/\s+/)).filter(Boolean).map(comparable));
}

// The links of the text in their order, each one once.
function uniqueLinks(text) {
  const links = new Map();
  for (const link of util.getAllURL(text)) {
    if (!links.has(comparable(link))) links.set(comparable(link), link);
  }
  return [...links.values()];
}

// All found articles, each one once, in the order of a single search.
function mergeArticles(links) {
  const byId = new Map(links.flatMap((entry) => entry.articles).map((article) => [article.id, article]));
  const blogOf = (article) => article.blog ?? "";
  return [...byId.values()].sort((a, b) => (blogOf(a) < blogOf(b)) ? 1 : (blogOf(a) > blogOf(b)) ? -1 : 0);
}

async function searchLinks(links) {
  const general = generalLinks();
  const result = [];
  // one after the other: a long list must not take all database connections
  for (const link of links) {
    const checked = !general.has(comparable(link));
    const articles = (checked) ? await articleModule.fullTextSearch(link, NEWEST_BLOG_FIRST) : [];
    result.push({ link: link, checked: checked, articles: articles });
  }
  return result;
}

// Several links, or one with notes in further lines. A single line with one
// link stays one search, also with words next to it.
function isLinkList(text) {
  const count = util.getAllURL(text).length;
  return count > 1 || (count === 1 && /[\r\n]/.test(text.trim()));
}

function checkText(text) {
  if (typeof text === "string") return;
  throw Object.assign(new Error("The search needs a text"), { status: BAD_REQUEST });
}

/**
 * The duplicate check of the collect page and the article search. A text
 * with several links is searched link by link; links of the config
 * "ignoreforsearch" are not searched. Everything else (words, one link in one
 * line) is one search for the whole text.
 * @param {string} text what the user typed or pasted, may have several lines
 * @returns {Promise<{links: Array<{link: string, checked: boolean, articles: object[]}>, articles: object[], url: (string|null)}>}
 *   links: the result per link, empty if the text was searched as a whole;
 *   articles: all found articles, each one once; url: the link that stands
 *   for the text (page title, First Draft), null for words
 */
export async function searchForCollect(text) {
  checkText(text);
  if (isLinkList(text)) {
    const links = await searchLinks(uniqueLinks(text));
    return { links: links, articles: mergeArticles(links), url: links[0].link };
  }
  const oneLine = joinLines(text);
  const articles = await articleModule.fullTextSearch(oneLine, NEWEST_BLOG_FIRST);
  return { links: [], articles: articles, url: util.isURL(oneLine) ? oneLine : null };
}

/**
 * One page of the article search. Same rules as searchForCollect, but of a
 * search for words only the articles of the page are loaded: a common word
 * finds thousands.
 * @param {string} text what the user typed or pasted, may have several lines
 * @param {Function} pagingFor gets the number of found articles, returns the
 *   page as { limit, offset, … }
 * @returns {Promise<{links: Array<object>, articles: object[], paging: object}>}
 *   links as in searchForCollect; articles: those of the page; paging: what
 *   pagingFor returned
 */
export async function searchArticlePage(text, pagingFor) {
  checkText(text);
  if (isLinkList(text)) {
    const found = await searchForCollect(text);
    const paging = pagingFor(found.articles.length);
    const articles = found.articles.slice(paging.offset, paging.offset + paging.limit);
    return { links: found.links, articles: articles, paging: paging };
  }
  const oneLine = joinLines(text);
  const paging = pagingFor(await articleModule.fullTextCount(oneLine));
  const order = { ...NEWEST_BLOG_FIRST, limit: paging.limit, offset: paging.offset };
  return { links: [], articles: await articleModule.fullTextSearch(oneLine, order), paging: paging };
}
