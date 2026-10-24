import language from "../model/language.js";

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
//   yaml        no form, only the YAML editor
//   text        plain text, no YAML
//
// field types: string, text (several lines), boolean, number,
// languages (list of language codes or "all"), strings (list of texts)
//
// Unknown keys and languages are warnings, not errors, so a config that
// OSMBC has collected over the years stays saveable.

const schemas = {
  votes: {
    title: "Votes for articles",
    description: "Buttons editors use to vote on an article, e.g. pro / against publishing.",
    kind: "list",
    fields: [
      { name: "name", type: "string", required: true, label: "Name", help: "Internal name, stored with every vote. Do not rename a vote that is in use." },
      { name: "icon", type: "string", label: "Icon", help: "Font Awesome class, e.g. fa-thumbs-up" },
      { name: "color", type: "string", label: "Colour when voted", help: "CSS colour, e.g. green or #2a2" },
      { name: "displayAtTop", type: "boolean", label: "Show at top", help: "Show the vote in the article header" },
      { name: "description", type: "string", label: "Description", help: "Tooltip for the editors" }
    ]
  },
  slacknotification: {
    title: "IM channels (Slack, Mattermost)",
    description: "Which chat channel gets which notifications.",
    kind: "list",
    fields: [
      { name: "slack", type: "string", required: true, label: "Server", help: "Name of the chat server as configured in slacktool, e.g. osmde" },
      { name: "channel", type: "string", required: true, pattern: "^#", patternText: "must start with #", label: "Channel", help: "e.g. #osmbcarticle" },
      { name: "notifyNewCollection", type: "boolean", label: "New collections" },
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
      { name: "excludeCountries", type: "string", label: "Exclude countries", help: "Comma separated" },
      { name: "includeCountries", type: "string", label: "Include countries", help: "Comma separated" }
    ]
  },
  newArticles: {
    title: "Empty articles to create",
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
    title: "Calendar translation texts",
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
    title: "Category translation",
    description: "The categories of a blog and their names in every language. EN is the internal name.",
    kind: "langList",
    requiredLanguage: "EN"
  },
  licenses: {
    title: "Picture licensing",
    description: "License texts for pictures, ##author## is replaced by the author.",
    kind: "langMap"
  },
  automatictranslatetext: {
    title: "Text for translate links",
    description: "Text added to an automatic translation, ##link## is replaced by the link.",
    kind: "langText"
  },
  editorstrings: {
    title: "Author documentation",
    description: "Text at the end of every blog, ##Team## is replaced by the editors.",
    kind: "langText",
    multiline: true
  },
  categorydescription: {
    title: "Descriptions for categories",
    description: "Hint for editors which category to choose, by English category name.",
    kind: "keyValue",
    keyLabel: "Category (EN)",
    valueLabel: "Description"
  },
  calendarflags: {
    title: "Flags for calendar",
    description: "Flag picture per country name, as used in the calendar.",
    kind: "keyValue",
    keyLabel: "Country",
    valueLabel: "Picture URL"
  },
  ignoreforsearch: {
    title: "Not a doublette link",
    description: "Links that are not reported as doublette when found in several articles.",
    kind: "stringList",
    valueLabel: "URL"
  },
  helpmenu: {
    title: "Help menu",
    description: "Entries of the help menu: [Label, URL], [Label, header] or \"---\" for a separator.",
    kind: "yaml"
  },
  languageflags: {
    title: "Language indicator icons",
    description: "Flag per language name, plus emoji and their shortcuts.",
    kind: "yaml"
  },
  formulation_tipDE: { title: "Formulation hint for DE", description: "Placeholder text in the German markdown editor.", kind: "text" },
  formulation_tipEN: { title: "Formulation hint for EN", description: "Placeholder text in the markdown editors of all other languages.", kind: "text" },
  firstdraftprompt: { title: "First Draft prompt (Claude)", description: "Prompt to create the first draft of an article.", kind: "text" }
};

function isMap(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function knownLanguages() {
  return Object.keys(language.getLanguages());
}

// collected and reported once at the end of checkSchema
function checkLanguageKey(lang, check) {
  if (!knownLanguages().includes(lang)) check.unknownLanguages.add(lang);
}

function checkField(field, value, where, check) {
  if (value === null || typeof value === "undefined" || value === "") {
    if (field.required) check.errors.push(`${where}: ${field.name} is missing`);
    return;
  }
  const at = `${where}, ${field.name}`;
  switch (field.type) {
    case "boolean":
      if (typeof value !== "boolean") check.errors.push(`${at}: must be true or false`);
      return;
    case "number":
      if (typeof value !== "number") check.errors.push(`${at}: must be a number`);
      return;
    case "languages":
      if (typeof value === "string" && value.toLowerCase() === "all") return;
      if (!Array.isArray(value)) {
        // ConfigFilter treats false or an empty string as "no language"
        if (value !== false && value !== "") check.errors.push(`${at}: must be a list of languages or all`);
        return;
      }
      for (const lang of value) checkLanguageKey(lang, check);
      return;
    case "strings":
      if (!Array.isArray(value) && value !== false) check.errors.push(`${at}: must be a list`);
      return;
    default:
      if (typeof value !== "string") {
        check.errors.push(`${at}: must be a text`);
        return;
      }
      if (field.pattern && !new RegExp(field.pattern).test(value)) check.errors.push(`${at}: ${field.patternText}`);
  }
}

function checkRecord(schema, record, where, check) {
  if (!isMap(record)) {
    check.errors.push(`${where}: must be a map of ${schema.fields.map(f => f.name).join(", ")}`);
    return;
  }
  const known = schema.fields.map(f => f.name);
  for (const field of schema.fields) checkField(field, record[field.name], where, check);
  for (const key of Object.keys(record)) {
    if (!known.includes(key)) check.warnings.push(`${where}: "${key}" is not used by OSMBC`);
  }
}

function checkTexts(map, where, check, checkLanguages) {
  if (!isMap(map)) {
    check.errors.push(`${where}: must be a map language: text`);
    return;
  }
  for (const [lang, text] of Object.entries(map)) {
    if (checkLanguages) checkLanguageKey(lang, check);
    if (text !== null && typeof text !== "string") check.errors.push(`${where}, ${lang}: must be a text`);
  }
}

// check the parsed YAML of config <name>, adds to check.errors and
// check.warnings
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

function checkKind(schema, json, check) {
  switch (schema.kind) {
    case "list":
      if (!Array.isArray(json)) return check.errors.push("Must be a YAML list");
      json.forEach((record, i) => { if (record !== null) checkRecord(schema, record, `Entry ${i + 1}`, check); });
      return;
    case "map":
      if (!isMap(json)) return check.errors.push("Must be a YAML map");
      for (const [key, record] of Object.entries(json)) {
        if (schema.keyIsLanguage) checkLanguageKey(key, check);
        if (record !== null) checkRecord(schema, record, key, check);
      }
      return;
    case "langMap":
      if (!isMap(json)) return check.errors.push("Must be a YAML map");
      for (const [key, texts] of Object.entries(json)) {
        if ((schema.listKeys || []).some(k => k.name === key)) {
          if (texts !== null && !Array.isArray(texts)) check.errors.push(`${key}: must be a list`);
          continue;
        }
        if (schema.keys && !schema.keys.includes(key)) check.warnings.push(`"${key}" is not used by OSMBC`);
        if (texts !== null) checkTexts(texts, key, check, true);
      }
      return;
    case "langList":
      if (!Array.isArray(json)) return check.errors.push("Must be a YAML list");
      json.forEach((texts, i) => {
        const where = `Entry ${i + 1}`;
        if (texts === null) return;
        checkTexts(texts, where, check, true);
        if (isMap(texts) && schema.requiredLanguage && !texts[schema.requiredLanguage]) {
          check.errors.push(`${where}: ${schema.requiredLanguage} is missing`);
        }
      });
      return;
    case "langText":
      checkTexts(json, "Texts", check, true);
      return;
    case "keyValue":
      if (!isMap(json)) return check.errors.push("Must be a YAML map");
      for (const [key, value] of Object.entries(json)) {
        if (value !== null && typeof value !== "string") check.errors.push(`${key}: must be a text`);
      }
      return;
    case "stringList":
      // lines without "- " are read as one text, which article search
      // then compares by substring
      if (typeof json === "string") return check.warnings.push("Is one text, not a list: start every entry with \"- \"");
      if (!Array.isArray(json)) return check.errors.push("Must be a YAML list");
      json.forEach((value, i) => {
        if (typeof value !== "string") check.errors.push(`Entry ${i + 1}: must be a text`);
      });
  }
}

function getSchema(name) {
  return schemas[name];
}

function getNames() {
  return Object.keys(schemas);
}

export default { checkSchema, getSchema, getNames, knownLanguages };
