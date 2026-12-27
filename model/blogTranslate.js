// Rules for translating all texts of a blog in one go
// (Blog.translateAllArticles, use case BLOG-11). No database access here.

import { BAD_REQUEST, CONFLICT } from "http-status-codes";

import language from "./language.js";
import translator from "./translator.js";
import { UNPUBLISHED } from "./specialCategories.js";

function refusal(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function hasText(text) {
  return typeof text === "string" && text.length > 0;
}

/**
 * Can this service translate on the server? False for services that work
 * in the browser only (`deepl`) or have no key configured.
 * @param {string} service key of model/translator.js
 * @returns {boolean} true if a blog can be translated with it
 */
export function isBlogTranslationService(service) {
  return ["deeplPro", "copy"].includes(service) && translator[service].active();
}

/**
 * The articles a translation of the blog would write: a text in the source
 * language, none in the target language. Existing texts are never replaced.
 * Used for the run and for the number shown before it, so both agree.
 * @param {object[]} articles all articles of the blog
 * @param {string} fromLang source language id
 * @param {string} toLang target language id
 * @returns {object[]} the articles to translate, in the given order
 */
export function articlesToTranslate(articles, fromLang, toLang) {
  return articles.filter((article) => {
    if (article.categoryEN === "Upcoming Events" || article.categoryEN === UNPUBLISHED) return false;
    const source = article["markdown" + fromLang];
    return hasText(source) && source !== "no translation" && !hasText(article["markdown" + toLang]);
  });
}

/**
 * Check the input of a blog translation.
 * @param {object} blog the blog, asked for the lock of the target language
 * @param {string} fromLang source language id
 * @param {string} toLang target language id
 * @param {string} service key of model/translator.js
 * @returns {Error|null} error with status 400 or 409, null if it may start
 */
export function checkBlogTranslation(blog, fromLang, toLang, service) {
  const unknown = language.checkLanguage(fromLang) || language.checkLanguage(toLang);
  if (unknown) return unknown;
  if (fromLang === toLang) return refusal(BAD_REQUEST, "Source and target language are the same");
  if (!isBlogTranslationService(service)) return refusal(BAD_REQUEST, "Translation service >" + service + "< is not available");
  if (!blog.isEditable(toLang)) return refusal(CONFLICT, toLang + " can not be edited");
  return null;
}

/**
 * The language pairs the dialog "Translate Blog" offers. EN is the hub:
 * the user's languages into EN, EN into every language in use, and the
 * pair of the user if it is without EN. Languages that can not be edited
 * are no target, they are listed in `locked`. Needs blog.calculateStatus.
 * @param {object} blog the blog to translate
 * @param {string[]} workingLanguages the user's languages (phone: one)
 * @param {string[]} activeLanguages languages in use in the open issues
 * @returns {{groups: {title: string, pairs: {from: string, to: string, count: number}[]}[], locked: string[]}}
 *   groups without a pair are left out
 */
export function blogTranslationOffer(blog, workingLanguages, activeLanguages) {
  const HUB = "EN";
  const own = workingLanguages.filter((lang) => lang !== HUB);
  const targets = language.getLid().filter((lang) => lang !== HUB && (own.includes(lang) || activeLanguages.includes(lang)));
  const groups = [
    { title: "Into EN", pairs: own.map((lang) => [lang, HUB]) },
    { title: "From EN", pairs: targets.map((lang) => [HUB, lang]) },
    { title: "Between your languages", pairs: own.length === 2 ? [own, own.toReversed()] : [] }
  ];
  const wanted = own.length > 0 ? [HUB, ...targets] : targets;
  return {
    groups: groups.map((group) => ({
      title: group.title,
      pairs: group.pairs
        .filter(([, to]) => blog.isEditable(to))
        .map(([from, to]) => ({ from, to, count: blog.countToTranslate(from, to) }))
    })).filter((group) => group.pairs.length > 0),
    locked: wanted.filter((lang) => !blog.isEditable(lang))
  };
}
