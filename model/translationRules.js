// Which translations the dialog "Translate Blog" offers: the admin
// configuration `blogtranslation` (docs/admin-config.md), a list of
// { from, to }. A side is a language id, a list of ids, or `active` - all
// languages in use in the open issues, and the user's own.

import language from "./language.js";

const ACTIVE = "active";
const asList = (side) => Array.isArray(side) ? side : [side];

function isSide(side) {
  if (side === ACTIVE) return true;
  const langs = asList(side);
  return langs.length > 0 && langs.every((lang) => !language.checkLanguage(lang));
}

/**
 * Check the content of the configuration.
 * @param {*} rules the parsed YAML
 * @returns {string|null} what is wrong, for the admin; null if valid
 */
export function translationRulesProblem(rules) {
  if (!Array.isArray(rules)) return "blogtranslation should be a list of entries with from and to";
  const wrong = rules.findIndex((rule) => !rule || !isSide(rule.from) || !isSide(rule.to));
  if (wrong < 0) return null;
  return "blogtranslation, entry " + (wrong + 1) + ": from and to must be active, a language or a list of languages";
}

/**
 * The target languages per source language. The sources keep the order of
 * the rules, so the first rule decides what the dialog shows first.
 * @param {{from: string|string[], to: string|string[]}[]} rules the configuration
 * @param {string[]} active languages in use
 * @returns {Map<string, string[]>} source language to its targets, in the order of the configured languages
 */
export function targetsBySource(rules, active) {
  const inOrder = (langs) => language.getLid().filter((lang) => langs.includes(lang));
  const resolve = (side) => side === ACTIVE ? inOrder(active) : asList(side);
  const result = new Map();
  for (const rule of rules) {
    for (const from of resolve(rule.from)) {
      const targets = [...(result.get(from) ?? []), ...resolve(rule.to)].filter((lang) => lang !== from);
      if (targets.length > 0) result.set(from, inOrder(targets));
    }
  }
  return result;
}
