// What a mail about an article says: subject and list of changes.

// labels of the article page (views/article/article.pug)
const FIELD_LABELS = {
  blog: "Blog",
  collection: "Collection",
  title: "Title",
  categoryEN: "Category",
  predecessorId: "Predecessor",
  unpublishReason: "Unpublish reason",
  unpublishReference: "Unpublish reference",
  firstCollector: "Collected by"
};

// Finds the language in the name of a text field: "PT-PT" in "markdownPT-PT"
const TEXT_FIELD = /^markdown(.+)$/;

function fieldLabel(field) {
  if (Object.hasOwn(FIELD_LABELS, field)) return FIELD_LABELS[field];
  const text = TEXT_FIELD.exec(field);
  return text ? "Text (" + text[1] + ")" : field;
}

function actionOf(before, now) {
  if (!before) return "added";
  return now ? "changed" : "deleted";
}

/**
 * The title as a mail shows it.
 * @param {object} article the article
 * @returns {string} its title or "NO TITLE"
 */
export function titleForMail(article) {
  return article.title || "NO TITLE";
}

/**
 * The changes of an article in words, one entry per changed field.
 * @param {object} article the article before the change
 * @param {object} change the changed fields with their new values
 * @returns {{label: string, action: string, before: *, now: *}[]} label as on
 *   the article page; action "added", "changed" or "deleted"
 */
export function articleMailChanges(article, change) {
  return Object.keys(change)
    .filter((field) => field !== "version" && (change[field] || "") !== (article[field] || ""))
    .map((field) => ({
      label: fieldLabel(field),
      action: actionOf(article[field], change[field]),
      before: article[field],
      now: change[field]
    }));
}

function whatHappened(kind) {
  const texts = kind.textLangs.length > 0 ? "text (" + kind.textLangs.join(", ") + ")" : "";
  if (kind.newSubmission) return texts ? "added with " + texts : "added";
  if (!texts) return "changed";
  return (kind.collectionChange ? "collection and " : "") + texts + " changed";
}

/**
 * The subject of a mail about a changed article, e.g.
 * "WN800 collection and text (DE) changed: Title (guest Name)".
 * @param {object} user who made the change
 * @param {object} newArticle the article after the change
 * @param {object} kind classifyArticleChange result
 * @returns {string} subject without the name of the app
 */
export function articleMailSubject(user, newArticle, kind) {
  const subject = newArticle.blog + " " + whatHappened(kind) + ": " + titleForMail(newArticle);
  return kind.byGuest ? subject + " (guest " + user.OSMUser + ")" : subject;
}
