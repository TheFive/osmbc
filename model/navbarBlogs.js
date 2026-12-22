// Cache of the blogs every page shows in the menu bar (routes/layout.js):
// the TBC blog, the open blogs and the blogs in edit, each with the part of
// its derived data that is the same for every user (Blog.calculateStatus).
// Without it every request loaded all their articles and authors.
//
// The cache is dropped after every write to article, blog or changes in
// this process (model/tableWrites.js) and after MAX_AGE_MS at the latest,
// for writes from outside (a second instance on the same database, import
// scripts). Blogs and articles in the cache are shared between requests:
// never change or save them; take per-user data from Blog.mentionsFor.
// Automated translation counts are added only on request
// (calculateAutoTranslate), as they need the authors from changes.

import { each } from "async";
import { getTBC, getGuestSubmissionBlog, find, findClosedInCorrection } from "./blog.js";
import articleModule from "./article.js";
import { onTableWrite } from "./tableWrites.js";
import language from "./language.js";
import _debug from "debug";

const debug = _debug("OSMBC:model:navbarBlogs");

const MAX_AGE_MS = 60 * 1000;
const WATCHED_TABLES = new Set(["article", "blog", "changes"]);

let generation = 0;
let entry = null; // { generation, loadedAt, promise }

onTableWrite(function(table) {
  if (WATCHED_TABLES.has(table)) invalidate();
});

function findBlogs(status) {
  return new Promise((resolve, reject) => find({ status: status }, (err, list) => err ? reject(err) : resolve(list)));
}

function countGuestSubmissions() {
  return new Promise((resolve, reject) => articleModule.findOpenGuestSubmissions((err, list) => err ? reject(err) : resolve(list.length)));
}

function findCorrectionBlogs() {
  return new Promise((resolve, reject) => findClosedInCorrection((err, list) => err ? reject(err) : resolve(list)));
}

async function load() {
  debug("load");
  const [open, edit, correction, guestSubmissions] = await Promise.all([findBlogs("open"), findBlogs("edit"), findCorrectionBlogs(), countGuestSubmissions()]);
  const tbc = getTBC();
  const guest = getGuestSubmissionBlog();
  await new Promise((resolve, reject) => {
    each([tbc, guest, ...open, ...edit, ...correction], (blog, cb) => blog.calculateStatus(cb), err => err ? reject(err) : resolve());
  });
  return { tbc, guest, open, edit, correction, guestSubmissions };
}

/**
 * The menu bar blogs with their status data: `{ tbc, open, edit,
 * correction }` (open and edit as found by blog.find, i.e. ordered by id;
 * correction: closed blogs with an open correction, for the start page;
 * guest: pseudo blog of the guest submissions, for inbox mentions;
 * guestSubmissions: number of guest submissions waiting for an editor). Requests arriving
 * while the data is loaded share that load. The objects are shared: read
 * only.
 * @param {Function} callback (err, { tbc, open, edit })
 */
export function getNavbarBlogs(callback) {
  const now = Date.now();
  if (!entry || entry.generation !== generation || now - entry.loadedAt > MAX_AGE_MS) {
    const current = { generation: generation, loadedAt: now, promise: load() };
    entry = current;
    // a failed load is not kept, the next request tries again
    current.promise.catch(() => { if (entry === current) entry = null; });
  }
  // callback outside the promise chain: an exception in it must not turn
  // into an unhandled rejection or a second callback call
  entry.promise.then(
    result => process.nextTick(callback, null, result),
    err => process.nextTick(callback, err)
  );
}

/**
 * Add the automated translation counts (Blog.getAutoTranslate) to menu bar
 * blogs, for pages that show them (start page status table). Each blog
 * reads its authors once; later calls on the same cached blog are free.
 * @param {Array} blogs blogs from getNavbarBlogs
 * @param {Function} callback (err)
 */
export function calculateAutoTranslate(blogs, callback) {
  each(blogs, (blog, cb) => blog.calculateAutoTranslate(cb), callback);
}

/**
 * The active languages: those with a written text in an open blog or a
 * blog in edit, in the order of the language configuration (the same
 * blogs the menu bar shows). Used by the language set "All active
 * languages".
 * @param {Function} callback (err, languages)
 */
export function getActiveLanguages(callback) {
  getNavbarBlogs(function (err, blogs) {
    if (err) return callback(err);
    const used = new Set();
    for (const blog of [...blogs.open, ...blogs.edit]) {
      for (const l in blog._usedLanguages) used.add(l);
    }
    callback(null, Object.keys(language.getLanguages()).filter((l) => used.has(l)));
  });
}

/**
 * Drop the cached blogs; the next getNavbarBlogs loads them again. Called
 * automatically after writes to article, blog and changes.
 */
export function invalidate() {
  generation += 1;
}

export default { getNavbarBlogs, calculateAutoTranslate, getActiveLanguages, invalidate };
