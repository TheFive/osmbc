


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


const languageNames = new Intl.DisplayNames(["en"], { type: "language", fallback: "none" });

/**
 * Whether a code is a language code Node's ICU knows (cs, ja, pt-PT), so
 * that "cz" or "jp" are found at start.
 * @param {string} code language code
 * @returns {boolean} true for a known language code
 */
function isKnownIsoCode(code) {
  try {
    return languageNames.of(code) !== undefined;
  } catch (err) {
    return false;
  }
}

/**
 * The codes of one `languages` entry. ISO is the standard: `isoCode`
 * (default: the lid in lower case), DeepL codes derived from it unless
 * set, as DeepL uses ISO codes in upper case (source without region).
 * Without `isoCode` DeepL gets the lid as before.
 * @param {object} entry entry of the `languages` config
 * @returns {{isoCode: string, deeplProSource: string, deeplProTarget: string}} the codes
 */
function resolveCodes(entry) {
  const iso = (entry.isoCode || entry.lid).toLowerCase();
  const fromIso = entry.isoCode ? iso.toUpperCase() : entry.lid.toUpperCase();
  const sourceFromIso = entry.isoCode ? iso.split("-")[0].toUpperCase() : entry.lid.toUpperCase();
  return {
    isoCode: iso,
    deeplProSource: entry.deeplProSource || sourceFromIso,
    deeplProTarget: entry.deeplProTarget || fromIso
  };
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
    const codes = resolveCodes(lang);
    if (!isKnownIsoCode(codes.isoCode)) {
      config.logger.warn(`Language ${lang.lid}: '${codes.isoCode}' is no ISO language code, set isoCode in the languages config (e.g. cs, ja)`);
    }
    langMap[lang.lid.toUpperCase()] = new Language(lang.lid, dls, dll, ml, codes.deeplProSource, codes.deeplProTarget, lang.deeplProFormality, lang.wpExportName, codes.isoCode);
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
 * `isoCode` from the `languages` config, else the id (CZ and JP are no ISO
 * codes: they need `isoCode`, a warning at start says so).
 * @param {string} lang language id, e.g. "CZ"
 * @returns {string} lower case code, e.g. "cs", "pt-pt"
 */
function isoCode(lang) {
  if (langMap === null) initialise();
  const l = langMap[lang.toUpperCase()];
  return (l) ? l.isoCode : lang.toLowerCase();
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
  isoCode: isoCode,
  forTestOnly: { resolveCodes, isKnownIsoCode }

};

export default language;
