import { findTextStates, fillTranslationAuthors } from "./articleListQueries.js";
import logModule from "./logModule.js";

// the rows with the same row.blog, as { name: [rows] }
function groupByBlog(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row.blog)) groups.set(row.blog, []);
    groups.get(row.blog).push(row);
  }
  return groups;
}

/**
 * The numbers of the blog list for one page of blogs: texts per language
 * (getExpected, getUnEdited, getAutoTranslate …) and `_timeToClose`. Same
 * results as calculateDerived and calculateTimeToClose of each blog, but
 * with a few queries for all of them, and no article stays in memory. The
 * blogs have no mentions afterwards (Blog.mentionsFor).
 * @param {Blog[]} blogs the blogs of the page
 */
export async function calculateListCounts(blogs) {
  if (blogs.length === 0) return;
  const names = blogs.map((blog) => blog.name);
  const [articles, closeTimes] = await Promise.all([
    findTextStates({ sql: "where data->>'blog' = any($1)", params: [names] }),
    logModule.findCloseTimes(names)
  ]);
  await fillTranslationAuthors(articles);
  const articlesOf = groupByBlog(articles);
  const closeTimesOf = groupByBlog(closeTimes);
  for (const blog of blogs) {
    blog.setListCounts(articlesOf.get(blog.name) ?? [], closeTimesOf.get(blog.name) ?? []);
  }
}
