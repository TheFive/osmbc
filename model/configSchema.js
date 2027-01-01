import language from "../model/language.js";
import { countryCodesProblem } from "../util/countryCodes.js";

// Describes the admin configurations, used to check a config before it is
// saved and to build the edit form.
//
// kind is the YAML shape:
//   list        list of records, "fields" describe one record
//   map         map key -> record, "keyLabel" names the key
//   langMap     map key -> { <language>: text }, plus optional listKeys
//               holding a list of texts
//   langList    list of { <language>: text }
//   langText    map <language> -> text
//   keyValue    map key -> text
//   stringList  list of texts
//   menu        list of [text, address], [text, header] or "---"
//   yaml        no form, only the YAML editor
//   text        plain text, no YAML
//
// field types: string, text (several lines), boolean, number,
// languages (list of language codes or "all"), strings (list of texts),
// level (true, editor, guest or false: whose changes are reported),
// translationSide (active, a language or a list of languages),
// countries (two-letter country codes, comma separated)
//
// obsoleteFields: keys older versions used, accepted without a warning; the
// form drops them with the next save.
//
// Unknown keys and languages are warnings, not errors, so a config that
// OSMBC has collected over the years stays saveable.

const schemas = {
  votes: {
    title: "Votes For Articles",
    description: "Buttons editors use to vote on an article, e.g. pro / against publishing.",
    kind: "list",
    fields: [
      { name: "name", type: "string", required: true, label: "Name", help: "Internal name, stored with every vote. Do not rename a vote that is in use." },
      { name: "icon", type: "string", label: "Icon", help: "Font Awesome class, e.g. fa-thumbs-up" },
      { name: "color", type: "string", label: "Colour when voted", help: "CSS colour, e.g. green or #2a2" },
      { name: "displayAtTop", type: "boolean", label: "Show at top", help: "Show the vote in the article header" },
      { name: "displayInGuestList", type: "boolean", label: "In guest list", help: "Show the vote on the submissions in Guest Articles" },
      { name: "description", type: "string", label: "Description", help: "Tooltip for the editors" }
    ]
  },
  slacknotification: {
    title: "Configuration of IM Channel (Slack, MM)",
    description: "Which chat channel gets which notifications.",
    kind: "list",
    fields: [
      { name: "slack", type: "string", required: true, label: "Server", help: "Name of the chat server as configured in slacktool, e.g. osmde" },
      { name: "channel", type: "string", required: true, pattern: "^#", patternText: "must start with #", label: "Channel", help: "e.g. #osmbcarticle" },
      { name: "notifyNewCollection", type: "level", label: "New submissions", help: "An article gets its first collection" },
      { name: "notifyCollectionChange", type: "level", emptyText: "as New submissions", label: "Changed collections" },
      { name: "notifyGuestTextChange", type: "boolean", label: "Texts of guests", help: "A guest wrote or changed an article text" },
      { name: "notifyAllComment", type: "boolean", label: "All comments" },
      { name: "notifyComment", type: "strings", label: "Comments mentioning", help: "Comma separated users or languages the comment mentions" },
      { name: "notifyBlogStatusChange", type: "boolean", label: "Blog status change" },
      { name: "notifyBlogLanguageStatusChange", type: "languages", label: "Blog language status change", help: "Comma separated language codes, or all" },
      { name: "notifyBlogLanguageClosed", type: "languages", label: "Blog language closed", help: "Comma separated language codes, or all" }
    ]
  },
  eventsfilter: {
    title: "Filter for calendar",
    description: "Which events the calendar of a blog shows, per language.",
    kind: "map",
    keyLabel: "Language",
    keyIsLanguage: true,
    fields: [
      { name: "daysAfterBlogStart", type: "number", label: "Start (days after blog start)" },
      { name: "duration", type: "number", label: "Duration (days)" },
      { name: "big_duration", type: "number", label: "Duration big events (days)" },
      { name: "excludeCountries", type: "countries", label: "Exclude countries", help: "Two-letter codes, comma separated, e.g. us, gb" },
      { name: "includeCountries", type: "countries", label: "Include countries", help: "Two-letter codes, comma separated, e.g. us, gb" }
    ],
    obsoleteFields: ["enableCountryFlags"]
  },
  newArticles: {
    title: "Empty Articles To Create",
    description: "Articles every new blog gets automatically. #BlogName# is replaced by the blog name.",
    kind: "map",
    keyLabel: "Key",
    fields: [
      { name: "title", type: "string", label: "Title", help: "e.g. #BlogName# Picture" },
      { name: "categoryEN", type: "string", label: "Category (EN)" },
      { name: "collection", type: "text", label: "Collection" }
    ]
  },
  calendartranslation: {
    title: "Calendar Translation Texts",
    description: "Column headings and footer of the calendar, per language.",
    kind: "langMap",
    keys: ["town", "title", "date", "country", "venue", "online", "footer"],
    // keys holding a list of texts instead of language texts
    listKeys: [
      { name: "locationNoTranslation", label: "Online venues", help: "Venue names that mark an event as online, comma separated" },
      { name: "table", label: "Columns", help: "Columns of the calendar table, comma separated: venue, town, title, online, date, country" }
    ]
  },
  categorytranslation: {
    title: "Category Translation",
    description: "The categories of a blog and their names in every language. EN is the internal name.",
    kind: "langList",
    requiredLanguage: "EN"
  },
  automatictranslatetext: {
    title: "Text for Translate Links",
    description: "Text added to an automatic translation, ##link## is replaced by the link.",
    kind: "langText"
  },
  blogtranslation: {
    title: "Languages for \"Translate Blog\"",
    description: "Which translations the dialog \"Translate Blog\" offers, a list of from and to.",
    kind: "list",
    fields: [
      { name: "from", type: "translationSide", label: "From", help: "active, a language, or several: DE, FR. The first entry is chosen when the dialog opens" },
      { name: "to", type: "translationSide", label: "To", help: "active, a language, or several: DE, FR" }
    ]
  },
  editorstrings: {
    title: "Author Documentation",
    description: "Text at the end of every blog, ##Team## is replaced by the editors.",
    kind: "langText",
    multiline: true
  },
  guestcollecthint: {
    title: "Hint for Guests Submitting a Link",
    description: "Text below the field \"Submission\", per language. A language without text shows the English one, without any text there is no hint.",
    kind: "langText",
    multiline: true
  },
  categorydescription: {
    title: "Descriptions for Categories",
    description: "Hint for editors which category to choose, by English category name.",
    kind: "keyValue",
    keyLabel: "Category (EN)",
    valueLabel: "Description"
  },
  ignoreforsearch: {
    title: "Not a Duplicate Link",
    description: "General links that say nothing about a duplicate.",
    kind: "stringList",
    valueLabel: "URL"
  },
  helpmenu: {
    title: "Configure Help Menu",
    description: "Links, headings and dividers of the help menu.",
    kind: "menu"
  },
  languageflags: {
    title: "Language Indicator Icons",
    description: "Flag per language name, plus emoji and their shortcuts.",
    kind: "yaml"
  },
  formulation_tipDE: { title: "Wording Tips for DE", description: "Placeholder text in the German markdown editor.", kind: "text" },
  formulation_tipEN: { title: "Wording Tips for EN", description: "Placeholder text in the markdown editors of all other languages.", kind: "text" },
  firstdraftprompt: { title: "First Draft Prompt (Claude)", description: "Prompt to create the first draft of an article.", kind: "text" }
};

// values of a level field, see normaliseLevel in notification/articleChangeFilter.js
const levels = [true, "true", "all", "editor", "guest", false, "off"];

function isMap(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * The languages a configuration can use.
 * @returns {string[]} language ids
 */
function knownLanguages() {
  return Object.keys(language.getLanguages());
}

// collected and reported once at the end of checkSchema
function checkLanguageKey(lang, check) {
  if (!knownLanguages().includes(lang)) check.unknownLanguages.add(lang);
}

function checkLanguages(value, check) {
  if (typeof value === "string" && value.toLowerCase() === "all") return null;
  // ConfigFilter treats false as "no language"
  if (value === false) return null;
  if (!Array.isArray(value)) return "must be a list of languages or all";
  for (const lang of value) checkLanguageKey(lang, check);
  return null;
}

// one check per field type, returns what is wrong or null
const fieldChecks = {
  boolean: (value) => typeof value === "boolean" ? null : "must be true or false",
  level: (value) => levels.includes(value) ? null : "must be true, editor, guest or false",
  number: (value) => typeof value === "number" ? null : "must be a number",
  languages: checkLanguages,
  // checked by translationRulesProblem (model/translationRules.js)
  translationSide: () => null,
  countries: countryCodesProblem,
  strings: (value) => Array.isArray(value) || value === false ? null : "must be a list"
};

function checkText(field, value) {
  if (typeof value !== "string") return "must be a text";
  if (field.pattern && !new RegExp(field.pattern).test(value)) return field.patternText;
  return null;
}

function checkField(field, value, where, check) {
  if (value === null || typeof value === "undefined" || value === "") {
    if (field.required) check.errors.push(`${where}: ${field.name} is missing`);
    return;
  }
  const checkValue = fieldChecks[field.type];
  const problem = checkValue ? checkValue(value, check) : checkText(field, value);
  if (problem) check.errors.push(`${where}, ${field.name}: ${problem}`);
}

function checkRecord(schema, record, where, check) {
  if (!isMap(record)) {
    check.errors.push(`${where}: must be a map of ${schema.fields.map(f => f.name).join(", ")}`);
    return;
  }
  // obsolete fields: stored by older versions, the form drops them
  const known = schema.fields.map(f => f.name).concat(schema.obsoleteFields || []);
  for (const field of schema.fields) checkField(field, record[field.name], where, check);
  for (const key of Object.keys(record)) {
    if (!known.includes(key)) check.warnings.push(`${where}: "${key}" is not used by OSMBC`);
  }
}

function checkTexts(map, where, check, checkLanguages) {
  if (!isMap(map)) {
    check.errors.push(`${where}: must be one text per language, e.g. EN: Hello`);
    return;
  }
  for (const [lang, text] of Object.entries(map)) {
    if (checkLanguages) checkLanguageKey(lang, check);
    if (text !== null && typeof text !== "string") check.errors.push(`${where}, ${lang}: must be a text`);
  }
}

/**
 * Checks the parsed YAML of a config against its schema.
 * @param {string} name name of the config, without schema nothing is checked
 * @param {*} json the parsed YAML
 * @param {{errors: string[], warnings: string[]}} check gets the messages added
 */
function checkSchema(name, json, check) {
  const schema = schemas[name];
  if (!schema || json === null || typeof json === "undefined") return;
  check.unknownLanguages = new Set();
  checkKind(schema, json, check);
  if (check.unknownLanguages.size > 0) {
    check.warnings.push(`Not a language of this OSMBC, kept but not used: ${[...check.unknownLanguages].join(", ")}`);
  }
  delete check.unknownLanguages;
}

function checkLangMapEntry(schema, key, texts, check) {
  if ((schema.listKeys || []).some(k => k.name === key)) {
    if (texts !== null && !Array.isArray(texts)) check.errors.push(`${key}: must be a list`);
    return;
  }
  if (schema.keys && !schema.keys.includes(key)) check.warnings.push(`"${key}" is not used by OSMBC`);
  if (texts !== null) checkTexts(texts, key, check, true);
}

function checkLangListEntry(schema, texts, where, check) {
  if (texts === null) return;
  checkTexts(texts, where, check, true);
  if (isMap(texts) && schema.requiredLanguage && !texts[schema.requiredLanguage]) {
    check.errors.push(`${where}: ${schema.requiredLanguage} is missing`);
  }
}

function checkMenuEntry(schema, entry, where, check) {
  if (entry === null || entry === "---") return;
  const isPair = Array.isArray(entry) && entry.length === 2 && entry.every((text) => typeof text === "string" && text !== "");
  if (!isPair) check.errors.push(`${where}: must be a link (text and address), a heading (text) or a divider`);
}

// kinds that are a YAML list: check of one entry
const listKinds = {
  list: (schema, record, where, check) => { if (record !== null) checkRecord(schema, record, where, check); },
  langList: checkLangListEntry,
  menu: checkMenuEntry,
  stringList: (schema, value, where, check) => { if (typeof value !== "string") check.errors.push(`${where}: must be a text`); }
};

// kinds that are a YAML map: check of one key with its value
const mapKinds = {
  map: (schema, key, record, check) => {
    if (schema.keyIsLanguage) checkLanguageKey(key, check);
    if (record !== null) checkRecord(schema, record, key, check);
  },
  langMap: checkLangMapEntry,
  keyValue: (schema, key, value, check) => {
    if (value !== null && typeof value !== "string") check.errors.push(`${key}: must be a text`);
  }
};

function checkKind(schema, json, check) {
  if (schema.kind === "langText") {
    checkTexts(json, "Texts", check, true);
  } else if (schema.kind === "stringList" && typeof json === "string") {
    // lines without "- " are read as one text, split by its readers
    // (model/generalLinks.js) and by the form
    return;
  } else if (listKinds[schema.kind]) {
    if (!Array.isArray(json)) check.errors.push("Must be a YAML list");
    else json.forEach((entry, i) => listKinds[schema.kind](schema, entry, `Entry ${i + 1}`, check));
  } else if (mapKinds[schema.kind]) {
    if (!isMap(json)) check.errors.push("Must be a YAML map");
    else for (const [key, value] of Object.entries(json)) mapKinds[schema.kind](schema, key, value, check);
  }
}

/**
 * The description of a config, for the form and the admin page.
 * @param {string} name name of the config
 * @returns {object|undefined} see the top of this file
 */
function getSchema(name) {
  return schemas[name];
}

/**
 * Names of all configs with a schema.
 * @returns {string[]} the names
 */
function getNames() {
  return Object.keys(schemas);
}

export default { checkSchema, getSchema, getNames, knownLanguages };
