import _debug from "debug";
import { strict as assert } from "assert";
import moment from "moment";
import language from "../model/language.js";
import iconv from "iconv-lite";

import config from "../config.js";


const debug = _debug("OSMBC:util:util");


function isTrue(expr) {
  return (expr === true || expr === "true");
};

function shorten(string, maxlength) {
  debug("maxString");
  if (typeof (string) === "number") return string;
  if (typeof (maxlength) === "undefined") maxlength = 30;
  if (typeof (string) === "undefined") return "";
  if (!string) return "";
  let newstring = string;
  if (typeof (string) === "object") newstring = JSON.stringify(string);
  if (typeof (string) === "boolean") newstring = string.toString();

  if (newstring.length < maxlength) return newstring;
  return newstring.substring(0, maxlength) + "...";
};

/**
 * The part of an address that is no secret: a webhook address holds its key
 * in the path, others in the query or the login.
 * @param {string} url any address
 * @returns {string|undefined} protocol and server, undefined if it is no address
 */
function originOf(url) {
  return URL.canParse(url) ? new URL(url).origin : undefined;
}

function summarizeError(error, extraFields = {}) {
  if (!error) {
    return Object.assign({ message: "Unknown error" }, extraFields);
  }

  if (typeof error === "string") {
    return Object.assign({ message: error }, extraFields);
  }

  return Object.assign({
    name: error.name,
    message: error.message || String(error),
    code: error.code,
    status: error.status || error.response?.status,
    statusText: error.response?.statusText,
    method: error.config?.method,
    url: originOf(error.config?.url)
  }, extraFields);
};

function toPGString(string, count) {
  if (typeof string !== "string") return "";
  let result = "";
  if (!count) count = 1;
  for (let i = 0; i < string.length; i++) {
    let c = string.substring(i, i + 1);
    if ((c === "'") && (count === 1)) c = "''";
    if ((c === "'") && (count === 2)) c = "''''";
    // if (c= "\\") c= "\\\\";
    result += c;
  }
  return result;
};

function linkify(string) {
  debug("linkify");
  if (string === undefined) string = "undefined";
  let result = string.toLowerCase();
  while (result.indexOf(" ") >= 0) {
    result = result.replace(" ", "_");
  }
  return result;
};



const isUrlRegex =      /^(http|ftp|https):\/\/[\w-]+(\.[\w-]+)+([\w.,@?^=%&amp;:\/~+#-]*[\w@?^=%&amp;\/~+#-])?/;

// this regex is simplified for plain text (collection box) usage
// for Markdown Link Extraction use the markdown link extractor
const getAllUrlRegex = /\b(https?:\/\/[^\[\] \n\r]*)\b/g;

// const getAllUrlRegex  = /(http|ftp|https):\/\/([\w\-_]+(?:(?:\.[\w\-_]+)+))([\w\-\.,@?^=%&amp;:/~\+#]*[\w\-\@?^=%&amp;/~\+#])?/g;

// var getAllUrlRegex  = /(http|ftp|https):\/\/([\w\-_]+(?:(?:\.[\w\-_]+)+))([\w\-\.,@?^=%&amp;:/~\+#]*[\w\-\@?^=%&amp;/~\+#])?/g;
// var isUrlRegex = /^(https?:\/\/)?([\da-z\.-]+)\.([a-z\.]{2,6})([\/\w \.-]*)*\/?$/

function isURL(t) {
  if (t) return isUrlRegex.test(t);
  return isUrlRegex;
};

function getAllURL(t) {
  const r = t.match(getAllUrlRegex);
  if (r === null) return [];
  return r;
};


function requireTypes(vars, types) {
  assert(Array.isArray(vars));
  assert(Array.isArray(types));
  for (let i = 0; i < vars.length; i++) {
    assert.equal(typeof (vars[i]), types[i]);
  }
};

function dateFormat(date, lang) {
  return moment(date).tz("Europe/Berlin").locale(language.momentLocale(lang)).format("L");
};




function sleep(time) {
  return new Promise((resolve, reject) => { setTimeout(resolve, time); });
}




function osmbcLink(link) {
  // warning this seems to be only implemented for tests
  const baseLink = "http://localhost:" + config.getServerPort() + config.htmlRoot();
  return baseLink + link;
};

// the charset stands at the start of a page; searching all of a long page
// for it can block the server for seconds
const CHARSET_SEARCH_BYTES = 16 * 1024;

function charsetDecoder(response) {
  let fromcharset = response.headers["content-encoding"];
  if (!fromcharset) {
    const ct = response.headers["content-type"];
    if (ct) {
      const r = ct.match(/.*?charset=([^"']+)/);
      if (r)fromcharset = r[1];
    }
  }
  if (!fromcharset) {
    const r = response.data.toString("utf-8", 0, CHARSET_SEARCH_BYTES).match((/<meta.*?charset=([^"']+)/i));
    if (r) fromcharset = r[1];
  }

  if (!iconv.encodingExists(fromcharset)) fromcharset = "UTF-8";



  response.data = iconv.decode(response.data, fromcharset);

  return response;
};


/**
 * Replaces all ##key## placeholders in a template string with values from a variables object.
 * The key lookup is case-insensitive. The case of the placeholder determines value conversion:
 * - ##KEY## (UPPERCASE) converts value to UPPERCASE
 * - ##key## (lowercase) converts value to lowercase
 * - ##Key## (Mixed case) keeps value as-is
 * Integers and other non-strings are converted to string automatically.
 * @param {string} template - The template string containing ##key## placeholders
 * @param {object} variables - Object with key-value pairs to replace
 * @returns {string} - The template string with all placeholders replaced
 */
function replaceTemplateVariables(template, variables = {}) {
  if (typeof template !== "string") {
    debug(`replaceTemplateVariables: template is not a string, got ${typeof template}`);
    return String(template);
  }

  // Build a case-insensitive lookup map: lowercase key -> original value
  const lookup = {};
  for (const [key, value] of Object.entries(variables)) {
    lookup[key.toLowerCase()] = value;
  }

  return template.replace(/##([^#]+)##/g, (match, placeholderKey) => {
    const normalizedKey = placeholderKey.toLowerCase();
    if (!(normalizedKey in lookup)) return match;

    const stringValue = String(lookup[normalizedKey]);

    if (placeholderKey === placeholderKey.toUpperCase() && placeholderKey !== placeholderKey.toLowerCase()) {
      // Placeholder key is UPPERCASE -> convert value to UPPERCASE
      return stringValue.toUpperCase();
    } else if (placeholderKey === placeholderKey.toLowerCase()) {
      // Placeholder key is lowercase -> convert value to lowercase
      return stringValue.toLowerCase();
    }
    // Mixed case -> keep value as-is
    return stringValue;
  });
};


/**
 * Escapes all regex syntax characters, so the text matches literally.
 * @param {string} text any text, e.g. a user name
 * @returns {string} text usable inside a RegExp source
 */
function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

// regex source of a mention: the name, not followed by more of a word
function mentionSource(name) {
  return "@" + escapeRegExp(name) + "(?![\\p{L}\\p{N}_])";
}

/**
 * Tells whether a comment mentions `@name` (user, language or "all").
 * The name is matched literally and must end there: `@derFred` is no
 * mention of the language `DE`, `@aXb` none of the user `a.b` (#986).
 * For users take mentionsUser (model/mentions.js): there the longest known
 * user name wins.
 * @param {string} comment comment text
 * @param {string} name user name or language id
 * @returns {boolean} true if the comment mentions the name
 */
function mentions(comment, name) {
  if (typeof comment !== "string" || typeof name !== "string" || name === "") return false;
  return new RegExp(mentionSource(name), "iu").test(comment);
}

/**
 * Like mentions, but the text must start with the mention.
 * @param {string} text text that starts with an "@"
 * @param {string} name user name or language id
 * @returns {boolean} true if the text starts with `@name`
 */
function startsWithMention(text, name) {
  return new RegExp("^" + mentionSource(name), "iu").test(text);
}

// JSON.stringify with the keys of every object sorted (arrays keep their order)
function sortedKeysReplacer(key, value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map((k) => [k, value[k]]));
}

/**
 * Tells whether two stored values are the same, like comparing their
 * JSON.stringify output, but without regard to the order of object keys:
 * jsonb hands back keys in its own order, so a value read from the
 * database and the same value from a form differ in key order only.
 * Array order still counts.
 * @param {*} a first value
 * @param {*} b second value
 * @returns {boolean} true if both give the same JSON with sorted keys
 */
function sameJson(a, b) {
  return JSON.stringify(a, sortedKeysReplacer) === JSON.stringify(b, sortedKeysReplacer);
}

const util = {
  isTrue: isTrue,
  shorten: shorten,
  summarizeError: summarizeError,
  originOf: originOf,
  toPGString: toPGString,
  linkify: linkify,
  isURL: isURL,
  getAllURL: getAllURL,
  requireTypes: requireTypes,
  dateFormat: dateFormat,
  charsetDecoder: charsetDecoder,
  sleep: sleep,
  osmbcLink: osmbcLink,
  replaceTemplateVariables: replaceTemplateVariables,
  escapeRegExp: escapeRegExp,
  startsWithMention: startsWithMention,
  mentions: mentions,
  sameJson: sameJson
};

export default util;
