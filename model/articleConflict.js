// What the conflict page (views/article/conflict.pug) says when an article was
// changed by someone between opening the page and saving.

import { promisify } from "util";

import articleModule from "./article.js";
import logModule from "./logModule.js";
import translator from "./translator.js";

// as in a sentence: "The category was changed in the meantime"
const FIELD_NAMES = {
  blog: "blog",
  collection: "collection",
  title: "title",
  categoryEN: "category",
  predecessorId: "predecessor",
  unpublishReason: "unpublish reason",
  unpublishReference: "unpublish reference"
};

// Finds the language in the name of a text field: "PT-PT" in "markdownPT-PT"
const TEXT_FIELD = /^markdown(.+)$/;

function fieldName(field) {
  const text = TEXT_FIELD.exec(field);
  if (text) return text[1] + " text";
  return Object.hasOwn(FIELD_NAMES, field) ? FIELD_NAMES[field] : field;
}

function joinNames(names) {
  if (names.length < 2) return names.join("");
  return names.slice(0, -1).join(", ") + " and " + names.at(-1);
}

// line breaks and outer white space are no difference, setAndSave drops them
function isSameText(a, b) {
  const normalise = (text) => String(text ?? "").replace(/\r\n/g, "\n").trim();
  return normalise(a) === normalise(b);
}

async function shownValue(field, value) {
  if (field !== "predecessorId" || !value) return value || "";
  if (value === "0") return "First";
  const predecessor = /^\d+$/.test(value) ? await articleModule.findById(value) : null;
  return predecessor ? predecessor.displayTitle(100) : "#" + value;
}

async function describeField(article, conflict, user) {
  const { field, databaseValue, newValue } = conflict;
  const lastChange = await logModule.findLastValueChange(article.id, field);
  return {
    name: fieldName(field),
    saved: await shownValue(field, databaseValue),
    own: await shownValue(field, newValue),
    isSame: isSameText(databaseValue, newValue),
    changedBy: lastChange ? lastChange.user : null,
    changedAt: lastChange ? lastChange.timestamp : null,
    byUser: Boolean(lastChange) && lastChange.user === user.OSMUser,
    byTranslator: Boolean(lastChange) && Object.values(translator).some((service) => service.user === lastChange.user)
  };
}

/**
 * What to do now, one of the texts of the conflict page:
 * "retranslated" / "checked": "Mark Auto Translation OK" on a text that was
 * translated again / that a person has edited or confirmed;
 * "same": the saved values are the ones the user wanted to save;
 * "self": the user changed it, in another tab or the inline editor;
 * "merge": somebody else changed it, or more than the conflict is not saved.
 * @param {object} article the article with its authors loaded
 * @param {object} conflict `error.conflict` of the model
 * @param {object[]} fields the described fields
 * @returns {string} the situation
 */
function situationOf(article, conflict, fields) {
  if (conflict.isReview) {
    const lang = TEXT_FIELD.exec(conflict.fields[0].field)[1];
    return article.isTranslatedAutomated(lang) ? "retranslated" : "checked";
  }
  if (Object.keys(conflict.unsaved).length > 0) return "merge";
  const different = fields.filter((field) => !field.isSame);
  if (different.length === 0) return "same";
  return different.every((field) => field.byUser) ? "self" : "merge";
}

/**
 * Describes a refused save for the user: what was changed by whom and when,
 * the saved and the own values, what else was not saved and what to do now.
 * Only for users who may open the article: it holds the saved texts.
 * @param {object} article the article as stored
 * @param {object} conflict `error.conflict` of setAndSave or reviewChanges
 * @param {object} user the user who wanted to save
 * @returns {Promise<object>} `{ names, fields, situation, unsaved, comment }`
 */
export async function describeConflict(article, conflict, user) {
  const fields = [];
  for (const entry of conflict.fields) fields.push(await describeField(article, entry, user));
  const unsaved = [];
  for (const [field, value] of Object.entries(conflict.unsaved)) {
    unsaved.push({ name: fieldName(field), own: await shownValue(field, value) });
  }
  if (conflict.isReview) await promisify(article.calculateDerivedFromChanges.bind(article))();
  return {
    names: joinNames(fields.map((field) => field.name)),
    fields,
    situation: situationOf(article, conflict, fields),
    unsaved,
    comment: conflict.comment
  };
}
