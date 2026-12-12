/**
 * Category names with a special meaning in the workflow. They are stored
 * in `article.categoryEN` and listed in the category translations, so the
 * values must never change.
 */

/** Articles that stay with the blog but are never published (reason in `unpublishReason`). */
export const UNPUBLISHED = "--unpublished--";

/** Placeholder of a new article until an editor picks a real category. */
export const NO_CATEGORY_YET = "-- no category yet --";

/** Reasons an editor can give for UNPUBLISHED (stored in `unpublishReason`). */
export const UNPUBLISH_REASONS = ["old", "doublette", "not relevant", "merged into", "reported earlier"];

/** The reasons above in words, for guests (start page). */
export const UNPUBLISH_REASON_TEXTS = {
  old: "outdated",
  doublette: "already submitted (duplicate)",
  "not relevant": "not relevant for the news",
  "merged into": "merged into another article",
  "reported earlier": "reported in an earlier issue"
};
