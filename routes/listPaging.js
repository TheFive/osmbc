import config from "../config.js";

const htmlroot = config.htmlRoot();

// more pages than any list has; keeps the row offset a number the database takes
const MAX_PAGE = 1000000;

// page number from the query, 1 for anything that is not a positive number
function requestedPage(req) {
  const page = Number.parseInt(req.query.page, 10);
  return (Number.isInteger(page) && page > 0) ? Math.min(page, MAX_PAGE) : 1;
}

/**
 * The query parameters of a list page without the ones named in `drop`.
 * @param {object} req express request
 * @param {string[]} drop parameter names to leave out, e.g. ["page"]
 * @returns {URLSearchParams} the text parameters that stay
 */
export function listParams(req, drop) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(req.query)) {
    if (drop.includes(k)) continue;
    for (const value of [v].flat()) {
      if (typeof value === "string") params.append(k, value);
    }
  }
  return params;
}

// URL of another page of the list, keeping filters, search and sort order
function listPageUrl(req, path, page) {
  const params = listParams(req, ["page"]);
  params.set("page", String(page));
  return htmlroot + path + "?" + params.toString();
}

/**
 * URL of the list sorted by another column, keeping filters and search;
 * sorting starts again at page 1.
 * @param {object} req express request
 * @param {string} path path of the list below htmlroot, e.g. "/usert/list"
 * @param {string} column column to sort by
 * @param {boolean} [desc] sort descending
 * @returns {string} the URL
 */
export function listSortUrl(req, path, column, desc) {
  const params = listParams(req, ["page", "sort", "desc"]);
  params.set("sort", column);
  if (desc) params.set("desc", "true");
  return htmlroot + path + "?" + params.toString();
}

/**
 * The page of a list the request asks for (`?page=2`), for the mixin
 * `listPaging` and for loading its rows (`limit`, `offset`). A page number
 * that is too high means the last page, anything else but a positive number
 * the first one.
 * @param {object} req express request
 * @param {object} list the list
 * @param {string} list.path path of the list below htmlroot
 * @param {number} list.total number of entries on all pages
 * @param {number} list.perPage entries per page
 * @returns {{page: number, pages: number, total: number, limit: number, offset: number, previousUrl: (string|null), nextUrl: (string|null)}} the page
 */
export function pagingFor(req, { path, total, perPage }) {
  const pages = Math.max(1, Math.ceil(total / perPage));
  const page = Math.min(requestedPage(req), pages);
  return {
    page: page,
    pages: pages,
    total: total,
    limit: perPage,
    offset: (page - 1) * perPage,
    previousUrl: (page > 1) ? listPageUrl(req, path, page - 1) : null,
    nextUrl: (page < pages) ? listPageUrl(req, path, page + 1) : null
  };
}

/**
 * Like pagingFor for a list that is too long to be counted. Load one row
 * more than `perPage` (`limit`); `pageOf` then cuts the page out of the rows
 * and knows whether there is a next one.
 * @param {object} req express request
 * @param {object} list the list
 * @param {string} list.path path of the list below htmlroot
 * @param {number} list.perPage entries per page
 * @returns {{limit: number, offset: number, pageOf: Function}} pageOf(rows)
 *   returns { rows, paging } with paging for the mixin `listPaging`
 */
export function pagingWithoutTotal(req, { path, perPage }) {
  const page = requestedPage(req);
  return {
    limit: perPage + 1,
    offset: (page - 1) * perPage,
    pageOf: (rows) => ({
      rows: rows.slice(0, perPage),
      paging: {
        page: page,
        previousUrl: (page > 1) ? listPageUrl(req, path, page - 1) : null,
        nextUrl: (rows.length > perPage) ? listPageUrl(req, path, page + 1) : null
      }
    })
  };
}
