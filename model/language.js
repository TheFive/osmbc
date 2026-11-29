


import config from "../config.js";
import { strict as assert } from "assert";
import _debug from "debug";
import { BAD_REQUEST } from "http-status-codes";
const debug = _debug("OSMBC:model:language");



let langMap = null;
let lid = null;

class Language {
  constructor(lid, displayShort, displayLong, localeString, deeplProSource, deeplProTarget, deepProFormality, wpExportName, isoCode) {
    this.lid = lid;
    this.displayShort = displayShort;
    this.displayLong = displayLong;
    this.localeString = localeString;
    this.deeplProSource = deeplProSource;
    this.deeplProTarget = deeplProTarget;
    this.deeplProFormality = deepProFormality;
    this.wpExportName = wpExportName;
    this.isoCode = isoCode;
  }
  // get displayShort() {return displayShort};
  // get displayLong() {return displayLong};
  // get localeString() {return localeString};
}


function initialise() {
  debug("initialise");
  assert(langMap === null);
  assert(lid === null);
  langMap = {};

  lid = [];
  const l = config.getValue("languages");
  if (!l.find(function(o) { if (o.lid === "EN") { return true; } return false; })) l.push({ lid: "EN" });
  l.forEach(function(lang) {
    assert(lang.lid);
    let ml = lang.momentLocale;
    if (!ml) ml = lang.lid;
    let dll = lang.displayLong;
    if (!dll) dll = lang.id;
    let dls = lang.displayShort;
    if (!dls) dls = lang.id;
    langMap[lang.lid.toUpperCase()] = new Language(lang.lid, dls, dll, ml, lang.deeplProSource, lang.deeplProTarget, lang.deeplProFormality, lang.wpExportName, lang.isoCode);
    lid.push(lang.lid);
  });
}

function getLanguages() {
  if (langMap === null) initialise();
  return langMap;
}

function getLid() {
  if (lid === null) initialise();
  return lid;
}


function momentLocale(lang) {
  if (lang === null) return null;
  if (langMap === null) initialise();
  return (langMap[lang]) ? langMap[lang].localeString : "";
}


function deeplProSourceLang(lang) {
  if (lang === null) return null;
  if (langMap === null) initialise();
  let result = lang.toUpperCase();
  if (langMap[lang.toUpperCase()] && langMap[lang.toUpperCase()].deeplProSource) result = langMap[lang.toUpperCase()].deeplProSource;
  return result;
}

function deeplProTargetLang(lang) {
  if (lang === null) return null;
  if (langMap === null) initialise();
  let result = lang.toUpperCase();
  if (langMap[lang.toUpperCase()] && langMap[lang.toUpperCase()].deeplProTarget) result = langMap[lang.toUpperCase()].deeplProTarget;
  return result;
}
function deeplProFormality(lang) {
  if (lang === null) return null;
  if (langMap === null) initialise();
  let result = null;
  if (langMap[lang.toUpperCase()] && langMap[lang.toUpperCase()].deeplProFormality) result = langMap[lang.toUpperCase()].deeplProFormality;
  return result;
}
function wpExportName(lang) {
  if (lang === null) return null;
  if (langMap === null) initialise();
  let result = lang.toUpperCase();
  if (langMap[lang.toUpperCase()] && langMap[lang.toUpperCase()].wpExportName) result = langMap[lang.toUpperCase()].wpExportName;
  return result;
}

/**
 * The ISO language code of a language, e.g. for OSM names (`name:<code>`).
 * The language ids are no ISO codes (CZ, JP). Order: `isoCode` from the
 * `languages` config, else the DeepL target code (ISO based, already
 * checked by working translations), else the id itself.
 * @param {string} lang language id, e.g. "CZ"
 * @returns {string} lower case code, e.g. "cs", "pt-pt"
 */
function isoCode(lang) {
  if (langMap === null) initialise();
  const l = langMap[lang.toUpperCase()];
  if (l && l.isoCode) return l.isoCode.toLowerCase();
  if (l && l.deeplProTarget) return l.deeplProTarget.toLowerCase();
  return lang.toLowerCase();
}

/**
 * Check a language id before it becomes part of a field name
 * (`reviewComment<lang>`, `close<lang>`, `markdown<lang>` …).
 * @param {string} lang language id from the caller, e.g. "DE"
 * @returns {Error|null} error with status 400 (BAD_REQUEST) for a language
 *   that is not configured, null if the language is known
 */
function checkLanguage(lang) {
  if (typeof lang === "string" && Object.hasOwn(getLanguages(), lang)) return null;
  const error = new Error("Unknown language >" + lang + "<");
  error.status = BAD_REQUEST;
  return error;
}


const language = {
  getLanguages: getLanguages,
  checkLanguage: checkLanguage,
  getLid: getLid,
  momentLocale: momentLocale,
  deeplProSourceLang: deeplProSourceLang,
  deeplProTargetLang: deeplProTargetLang,
  deeplProFormality: deeplProFormality,
  wpExportName: wpExportName,
  isoCode: isoCode

};

export default language;
