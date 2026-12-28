import db from "./db.js";
import blogModule from "./blog.js";
import { isSpecialBlog } from "./specialBlogs.js";

// Only the fields the order depends on: the texts of all articles of an
// issue would be read for nothing on every article page.
const ORDER_FIELDS_SQL = `SELECT id,
    data->>'title' AS title,
    data->>'categoryEN' AS "categoryEN",
    data->>'predecessorId' AS "predecessorId"
  FROM article WHERE data->>'blog' = $1 ORDER BY data->>'title', id`;

// Category by category in the order of the blog; articles in a category
// the blog does not have come last, as in the blog overview.
function inBlogOrder(articles, categories) {
  const byCategory = new Map(categories.map((category) => [category.EN, []]));
  for (const article of articles) {
    if (!byCategory.has(article.categoryEN)) byCategory.set(article.categoryEN, []);
    byCategory.get(article.categoryEN).push(article);
  }
  return [...byCategory.values()].flatMap((list) => blogModule.sortArticles(list));
}

/**
 * Where an article stands in its issue, to step to the articles next to it
 * in the order of the blog overview.
 * @param {object} article the article shown
 * @param {object|null} blog its blog; special blogs (TBC, Trash …) have no
 *   record and no order worth stepping through
 * @param {function(Error|null, object|null=)} callback
 *   `{ previous, next, position, count }`, previous / next as
 *   `{ id, title }` or null at the ends; null without an issue
 */
export function findArticleNavigation(article, blog, callback) {
  if (!blog || isSpecialBlog(article.blog)) return callback(null, null);
  db.query(ORDER_FIELDS_SQL, [article.blog], function(err, result) {
    if (err) return callback(err);
    const ordered = inBlogOrder(result.rows, blog.getCategories());
    const index = ordered.findIndex((a) => String(a.id) === String(article.id));
    // moved to another blog since the page request read it
    if (index < 0) return callback(null, null);
    const neighbour = (a) => (a) ? { id: a.id, title: a.title || "No Title" } : null;
    return callback(null, {
      previous: neighbour(ordered[index - 1]),
      next: neighbour(ordered[index + 1]),
      position: index + 1,
      count: ordered.length
    });
  });
}
