import { NO_CATEGORY_YET, UNPUBLISHED } from "../model/specialCategories.js";
import { TRASH } from "../model/specialBlogs.js";

const PLACEMENT_FIELDS = ["blog", "categoryEN", "predecessorId", "unpublishReason"];

// "(Edit)" / "(Review DE)" as in the blog select (mixins.pug blogSelector);
// there a blog in both lists ends up as "Review", too
function blogStatus(blogName, layout) {
  const isIn = (list) => (list || []).some((blog) => blog.name === blogName);
  if (isIn(layout.listOfReviewBlog)) return "Review " + layout.workingLanguages[0];
  if (isIn(layout.listOfEditBlog)) return "Edit";
  return null;
}

// null: the predecessor is no longer in the category (or unpublished with it)
function predecessorText(predecessorId, articles) {
  if (!predecessorId) return "None";
  if (predecessorId === "0") return "First";
  const predecessor = articles.find((other) => String(other.id) === String(predecessorId));
  return predecessor ? predecessor.title || "#" + predecessor.id : null;
}

/**
 * Blog, category and predecessor of an article as text, for the short view
 * on phones in place of the three fields.
 * @param {object} article the article shown, its blog loaded
 * @param {object} page what the page shows it with
 * @param {object[]} page.categories the categories of its blog
 * @param {object[]} page.articles the articles of its category
 * @param {object} page.layout the layout of the user
 * @returns {object|null} null when one of the fields needs the editor (no
 *   category yet, reason for unpublishing or predecessor missing): the page
 *   shows the fields then
 */
export function describePlacement(article, { categories, articles, layout }) {
  const category = categories.find((entry) => entry.EN === article.categoryEN);
  if (!category || category.EN === NO_CATEGORY_YET) return null;
  const unpublished = article.categoryEN === UNPUBLISHED || article.blog === TRASH;
  if (unpublished && !article.unpublishReason) return null;
  const predecessor = predecessorText(article.predecessorId, articles);
  if (predecessor === null) return null;
  return {
    blog: article.blog,
    blogStatus: blogStatus(article.blog, layout),
    category: category[layout.workingLanguages[0]] || category.EN,
    reason: unpublished ? [article.unpublishReason, article.unpublishReference].filter(Boolean).join(", ") : null,
    predecessor,
    changeable: PLACEMENT_FIELDS.some((field) => article.isChangeAllowed(field))
  };
}
