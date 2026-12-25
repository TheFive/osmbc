

import _debug from "debug";
import express from "express";
import userModule from "../model/user.js";
import async from "async";
import htmlTitle from "../model/htmltitle.js";
import util from "../util/util.js";
import articleModule from "../model/article.js";
import config from "../config.js";
import language from "../model/language.js";
import blogModule from "../model/blog.js";
import logModule from "../model/logModule.js";
import { ZipArchive } from "archiver";
import { CONFLICT } from "http-status-codes";
import blogSyncMerger from "../model/blogSync/blogSyncMerger.js";
import { withReopenedBlog } from "../model/blogSync/withReopenedBlog.js";
import { SYNTHETIC_MIGRATION_USER_NAME } from "../notification/migrationFilter.js";
import { NO_CATEGORY_YET, UNPUBLISHED } from "../model/specialCategories.js";

const debug = _debug("OSMBC:routes:api");
const publicApiRouter  = express.Router();



const apiKeys = config.getValue("apiKeys", { mustExist: true });

function notAuthorised() {
  const err = new Error("Not Authorised");
  err.status = 401;
  err.type = "API";
  return err;
}

// Shared by both ways to pass the key: sets req.apiKey to the `apiKeys`
// label for a shared key, or req.user for a personal (usert) key.
// A personal key is valid only while its owner has full access.
// Object.hasOwn: a plain lookup would accept inherited names like
// "constructor" as a valid key.
function verifyApiKey(apiKey, req, next) {
  if (typeof apiKey !== "string" || apiKey === "") return next(notAuthorised());

  if (Object.hasOwn(apiKeys, apiKey) && apiKeys[apiKey]) {
    req.apiKey = apiKeys[apiKey];
    return next();
  }

  // exact match only: find() would read "%", ">" … as an operator (#1188)
  userModule.findExact("apiKey", apiKey, function(err, users) {
    if (err || users.length !== 1 || !users[0].hasFullAccess()) return next(notAuthorised());
    req.user = users[0];
    return next();
  });
}

// Key as `:apiKey` path segment (old style, ends up in access logs).
function checkApiKey(req, res, next) {
  debug("checkApiKey");
  verifyApiKey(req.params.apiKey, req, next);
}

// Key as `Authorization: Bearer <key>` request header, so it stays out of
// the URL and therefore out of OSMBC's (morgan) and nginx's access logs.
function checkApiKeyHeader(req, res, next) {
  debug("checkApiKeyHeader");
  const match = /^Bearer\s+(\S+)\s*$/i.exec(req.get("Authorization") || "");
  verifyApiKey(match ? match[1] : undefined, req, next);
}

// If function is called just return OK
function isServerUp(req, res) {
  debug("isServerUp");
  res.end("OK");
}

// If function is called query a postgres user,
// and check, wether there is a postgres error
function isPostgresUp(req, res) {
  debug("isPostgresUp");
  userModule.find({ OSMUser: "test" }, function(err) {
    if (err) return res.end("Postgres Error");
    res.end("OK");
  });
}

function collectArticle(req, res, next) {
  debug("collectArticle");
  const changes = {};
  changes.categoryEN = NO_CATEGORY_YET;
  if (req.body.categoryEN) {
    changes.categoryEN = req.body.categoryEN;
  }
  changes.blog = "TBC";
  let user = "";

  for (const lang in language.getLanguages()) {
    if (req.body["markdown" + lang]) {
      changes["markdown" + lang] = req.body["markdown" + lang];
    }
  }

  async.series([
    function getTitle(cb) {
      if (req.body.title) {
        changes.title = req.body.title;
        return cb();
      } else {
        let url = [];
        if (typeof req.body.collection === "string") url = util.getAllURL(req.body.collection);
        if (url.length === 0) {
          changes.title = "NOT GIVEN";
          return cb();
        }
        htmlTitle.getTitle(url[0]).then(function(title) {
          changes.title = title;
          return cb();
        }).catch((err) => { return cb(err); });
      }
    },
    function getCollection(cb) {
      if (req.body.collection) {
        changes.collection = req.body.collection;
        return cb();
      } else {
        const error = new Error("Missing Collection");
        error.status = 422;
        error.type = "API";
        return cb(error);
      }
    },
    function getOSMuser(cb) {
      let field = "OSMUser";
      if (!req.body.OSMUser) {
        if (!req.body.email) {
          const err = new Error("No OSMUser && EMail given");
          err.type = "API";
          err.status = 422;
          return cb(err);
        }
        field = "email";
      }
      userModule.findExact(field, req.body[field], function(err, users) {
        if (err) {
          err.type = "API";
          return cb(err);
        }
        const userFound = users[0];
        if (!userFound) {
          const err = new Error("No OSMUser given, could not resolve email address");
          err.type = "API";
          err.status = 422;
          return cb(err);
        }
        user = userFound;
        changes.firstCollector = user.OSMUser;
        return cb();
      });
    }
  ], function(err) {
    if (err) return next(err);

    // check on existence of markdown in body

    if (req.body.markdown && typeof user === "object" && user.getMainLanguage()) {
      changes["markdown" + user.getMainLanguage()] = req.body.markdown;
    }
    articleModule.createNewArticle(function(err, result) {
      if (err) return next(err);
      changes.version = result.version;

      result.setAndSave(user, changes, function(err) {
        if (err) return next(err);
        res.send("Article Collected in TBC.");
      });
    });
  });
}

function collectArticleLink(req, res, next) {
  debug("collectArticleLink");
  const changes = {};
  changes.categoryEN = NO_CATEGORY_YET;
  changes.blog = "TBC";
  const collection = encodeURI(req.query.collection);
  if (!req.user) return next(new Error("for collect not defined"));
  changes.firstCollector = req.user.OSMUser;
  async.series([
    function getTitle(cb) {
      if (req.query.title) {
        changes.title = req.query.title;
        return cb();
      } else {
        let url = [];
        if (typeof collection === "string") url = util.getAllURL(collection);
        if (url.length === 0) {
          changes.title = "NOT GIVEN";
          return cb();
        }
        htmlTitle.getTitle(url[0]).then(function(title) {
          changes.title = title;
          return cb();
        }).catch(function(err) {
          return cb(err);
        });
      }
    },
    function getCollection(cb) {
      if (req.query.collection) {
        changes.collection = collection;
        return cb();
      } else {
        const error = new Error("Missing Collection");
        error.status = 422;
        error.type = "API";
        return cb(error);
      }
    }
  ], function(err) {
    if (err) return next(err);

    // check on existence of markdown in body
    articleModule.createNewArticle(function(err, result) {
      if (err) return next(err);
      changes.version = result.version;

      result.setAndSave(req.user, changes, function(err) {
        if (err) return next(err);
        res.set("Access-Control-Allow-Origin", "*");
        res.send(config.getValue("url") + config.htmlRoot() + "/article/" + result.id);
      });
    });
  });
}

function checkBlogId(req, res, next, id) {
  debug("checkBlogId");
  blogModule.findBlogByRouteId(id, function(err, blog) {
    if (err) return next(err);
    if (!blog) {
      const notFound = new Error("Blog not found");
      notFound.status = 404;
      notFound.type = "API";
      return next(notFound);
    }
    req.blog = blog;
    return next();
  });
}

function checkArticleId(req, res, next, id) {
  debug("checkArticleId");
  articleModule.findById(id, function(err, article) {
    if (err) return next(err);
    if (!article) {
      const notFound = new Error("Article not found");
      notFound.status = 404;
      notFound.type = "API";
      return next(notFound);
    }
    req.article = article;
    return next();
  });
}

// Exclusive-per-profile guard so two concurrent outstanding-export requests
// for the SAME exportProfile cannot pick up and re-deliver the same blogs
// before either has had a chance to mark them as exported.
// NOTE: this is an in-process guard only (a Set kept in memory). It does not
// protect a multi-instance/cluster deployment - that would need a Postgres
// advisory lock or similar. Requests for different exportProfiles, or plain
// dry-run requests, are never blocked by it.
const outstandingExportLocks = new Set();

// Resolves the identity to attribute the exportedBy change-log entry to.
// checkApiKey sets req.user for a per-user apiKey, or req.apiKey to the
// label configured under `apiKeys` for a shared key.
function getOutstandingExportUser(req) {
  if (req.user && req.user.OSMUser) return { OSMUser: req.user.OSMUser };
  return { OSMUser: "apikey:" + (req.apiKey || "unknown") };
}

// Resolves the identity to attribute a Blog-Sync-Merger write to (see
// applyBlogSync). KISS: a key's own `apiKeys` value IS its Blog-Sync-Merger
// name - no second config map to keep in sync. The existing migration flow
// (syncBlog.js/DevelopmentApiKey) keeps attributing to the synthetic
// SYNTHETIC_MIGRATION_USER_NAME simply because that key's own `apiKeys`
// value in config.development.yaml IS "wp-backport" - not because of any
// special-casing here. A new data admin gets their own name in the log the
// same way any other apiKeys entry gets a value: give their key a name-
// shaped one. Deliberately its own function (not reused from
// getOutstandingExportUser above, which prefixes with "apikey:" for a
// different, unrelated purpose - see notification/migrationFilter.js for
// why that distinction matters). Falls back to SYNTHETIC_MIGRATION_USER_NAME
// only for a key checkApiKey accepted via the per-user OSMBC-login path
// (not present in `apiKeys` at all) - never attributes a migration-style
// write to a real editor's own name.
function getBlogSyncUser(req) {
  return { OSMUser: req.apiKey || SYNTHETIC_MIGRATION_USER_NAME };
}

// Parses an optional minBlogNumber/maxBlogNumber query param into a
// non-negative integer. Returns { value: undefined } when the param wasn't
// given at all, or { error } (a ready-to-use API error) when it was given
// but isn't a valid non-negative integer.
function parseBlogNumberBound(raw, fieldName) {
  if (typeof raw === "undefined") return { value: undefined };
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 0) {
    const error = new Error(`Invalid ${fieldName}: must be a non-negative integer`);
    error.status = 422;
    error.type = "API";
    return { error };
  }
  return { value: parsed };
}

/**
 * Download a combined ZIP of all blogs with outstanding (not yet delivered) export,
 * or (with `dryRun=true`) just list what that download would currently contain.
 *
 * Route params:
 * - apiKey {string} API key used by middleware `checkApiKey`
 *
 * Query params:
 * - exportProfile {string} required profile name from config key `ExportProfiles`
 * - lang {string} optional language code or `ALL` (defaults to all configured languages)
 * - minBlogNumber {number} optional, inclusive lower bound on the WN number (e.g. 256 for "WN256")
 * - maxBlogNumber {number} optional, inclusive upper bound on the WN number
 * - dryRun {string} optional, "true" returns a JSON preview instead of building/marking anything
 *
 * Behavior:
 * - Finds all WeeklyNote blogs that are closed for the requested lang(s) and not yet exported,
 *   optionally narrowed to [minBlogNumber, maxBlogNumber] to page through a large backlog
 * - Response headers are sent and the ZIP starts streaming as soon as there is at least one
 *   eligible blog - BEFORE any blog/lang has actually been rendered - so a large batch keeps
 *   sending bytes throughout rendering instead of going silent until everything is done (which
 *   is long enough for nginx's upstream read-timeout to kill the connection)
 * - Returns a combined ZIP with one file per blog+lang
 * - A rendering failure for one blog/lang is skipped, not aborting the whole batch; if there are
 *   any, they are listed in a "_export-warnings.txt" entry inside the zip (a response header is
 *   no longer possible once streaming has already started)
 * - Sets exportedBy markers (with a change-log entry) only after the response has been
 *   completely and successfully sent (`res` "finish"); a client/connection that goes away first
 *   leaves the affected blogs "outstanding" so they are re-offered next time
 * - If no eligible blogs: respects `noContentBehavior` in the ExportProfile config
 *   ("404" = default, "emptyZip" = return empty ZIP with HTTP 200)
 * - Rejects with 409 if another outstanding export for the same exportProfile is in flight
 */
function getBlogPreviewDownloadOutstanding(req, res, next) {
  debug("getBlogPreviewDownloadOutstanding");

  const exportProfile = (typeof req.query.exportProfile === "string") ? req.query.exportProfile.trim() : "";
  if (!exportProfile) {
    const error = new Error("Missing exportProfile");
    error.status = 422;
    error.type = "API";
    return next(error);
  }

  const profileConfig = config.getValue("ExportProfiles", exportProfile);
  if (!profileConfig) {
    const error = new Error("Unknown export profile: " + exportProfile);
    error.status = 422;
    error.type = "API";
    return next(error);
  }

  if (!profileConfig.pathTemplate) {
    const error = new Error(`Export profile '${exportProfile}' has no pathTemplate and cannot be used for outstanding bundle export`);
    error.status = 422;
    error.type = "API";
    return next(error);
  }

  let langs = req.query.lang;
  if (!langs || langs === "ALL") {
    langs = language.getLid();
  } else if (typeof langs === "string") {
    langs = [langs];
  } else if (!Array.isArray(langs)) {
    langs = language.getLid();
  }

  // Optional WN-number range, so a consumer can page through a large
  // backlog (e.g. an initial catch-up run) instead of getting everything
  // outstanding in one response.
  const minBound = parseBlogNumberBound(req.query.minBlogNumber, "minBlogNumber");
  if (minBound.error) return next(minBound.error);
  const maxBound = parseBlogNumberBound(req.query.maxBlogNumber, "maxBlogNumber");
  if (maxBound.error) return next(maxBound.error);
  if (typeof minBound.value === "number" && typeof maxBound.value === "number" && minBound.value > maxBound.value) {
    const error = new Error("minBlogNumber must not be greater than maxBlogNumber");
    error.status = 422;
    error.type = "API";
    return next(error);
  }
  const blogNumberOptions = {};
  if (typeof minBound.value === "number") blogNumberOptions.minBlogNumber = minBound.value;
  if (typeof maxBound.value === "number") blogNumberOptions.maxBlogNumber = maxBound.value;

  const dryRun = req.query.dryRun === "true";

  if (dryRun) {
    return blogModule.findBlogsForOutstandingExport(exportProfile, langs, blogNumberOptions, function(err, blogs) {
      if (err) return next(err);
      const preview = blogs.map(function(blog) {
        return { name: blog.name, langs: blogModule.getOutstandingLangsForBlog(blog, exportProfile, langs) };
      });
      res.set("content-type", "application/json");
      res.end(JSON.stringify({
        exportProfile: exportProfile,
        minBlogNumber: blogNumberOptions.minBlogNumber ?? null,
        maxBlogNumber: blogNumberOptions.maxBlogNumber ?? null,
        count: preview.length,
        blogs: preview
      }));
    });
  }

  if (outstandingExportLocks.has(exportProfile)) {
    const conflict = new Error(`Outstanding export for profile '${exportProfile}' is already in progress, please retry shortly`);
    conflict.status = 409;
    conflict.type = "API";
    return next(conflict);
  }
  outstandingExportLocks.add(exportProfile);
  let markingStarted = false;
  // Set as soon as the client connection goes away - whether that happens
  // mid-render (now that streaming starts before rendering is done, see
  // onArchiveReady below) or during the final flush. Either way, nothing can
  // be marked as exported and the lock must not stay held.
  let clientGone = false;
  function releaseLock() { outstandingExportLocks.delete(exportProfile); }

  let streamingStarted = false;

  // Called as soon as the ZipArchive exists, i.e. BEFORE any blog/lang has
  // actually been rendered. Attaching headers and piping here - instead of
  // waiting for the whole (potentially slow) render loop to finish first -
  // means nginx sees the first response bytes almost immediately and then a
  // steady trickle while rendering continues, instead of total silence for
  // the whole batch followed by one burst. That silence is what previously
  // let nginx's upstream read-timeout kill large outstanding exports.
  function onArchiveReady(archive) {
    if (!archive) return; // nothing to export - the completion callback below handles 404/emptyZip
    streamingStarted = true;

    let zipFileName = "outstanding.zip";
    if (profileConfig.fileNameTemplate) {
      const templated = profileConfig.fileNameTemplate.replace(/##[^#]+##/g, "outstanding");
      if (templated && templated.trim()) {
        zipFileName = templated.toLowerCase().endsWith(".zip") ? templated : `${templated}.zip`;
      }
    }

    res.set("content-type", "application/zip");
    res.attachment(zipFileName);

    archive.on("error", function(archiveErr) {
      debug("Archive error during outstanding export of %s: %s", exportProfile, archiveErr.message);
      res.destroy(archiveErr);
    });

    // Safety net: release the lock the moment the connection goes away,
    // however early that happens - even well before the completion callback
    // below ever runs. Without this, a client that vanishes mid-render would
    // leak the lock forever: "finish" never fires for a dead connection, and
    // a "close" listener attached only later (after the render loop
    // finishes) would never see a "close" that already happened.
    res.on("close", function() {
      if (!markingStarted) {
        clientGone = true;
        releaseLock();
      }
    });

    archive.pipe(res);
  }

  blogModule.buildOutstandingExportZip(exportProfile, langs, blogNumberOptions, onArchiveReady, function(err, result) {
    if (err) {
      if (streamingStarted) return res.destroy(err);
      releaseLock();
      return next(err);
    }

    const { archive, toMark, failures } = result;

    if (failures && failures.length > 0) {
      // No response header any more - headers went out as soon as streaming
      // started, long before failures were known. The list travels inside
      // the zip itself instead, as "_export-warnings.txt" (see
      // buildExportZipForBlogLangs).
      debug("Skipped %d blog/lang exports due to render errors: %s", failures.length,
        failures.map((f) => `${f.blog.name}:${f.lang}`).join(","));
    }

    if (!archive) {
      releaseLock();
      const noContentBehavior = profileConfig.noContentBehavior || "404";
      if (noContentBehavior === "emptyZip") {
        const emptyArchive = new ZipArchive("zip", { zlib: { level: 9 } });
        res.set("content-type", "application/zip");
        res.attachment("outstanding.zip");
        emptyArchive.pipe(res);
        emptyArchive.finalize();
        return;
      }
      const notFound = new Error("No blogs available for outstanding export");
      notFound.status = 404;
      notFound.type = "API";
      return next(notFound);
    }

    if (clientGone) return; // already released above, nothing left to mark

    const user = getOutstandingExportUser(req);

    res.on("finish", function() {
      markingStarted = true;
      const markingFailures = [];
      async.eachSeries(toMark, function(item, cb) {
        item.blog.markAsExported(user, exportProfile, item.lang, function(err) {
          // A single blog's marker failing to save must not stop the rest
          // from being marked - the content for ALL of them was already
          // delivered in the response that just finished.
          if (err) markingFailures.push({ blog: item.blog.name, lang: item.lang, error: err.message });
          cb();
        });
      }, function() {
        if (markingFailures.length > 0) {
          debug("Some exportedBy markers could not be set (blog stays 'outstanding' and will be re-offered next time): %j", markingFailures);
        }
        releaseLock();
      });
    });
  });
}

// Parses the required `since` query param into a string usable with the
// changes-log "GE:" query operator. Returns { value } or { error }.
function parseSinceParam(raw) {
  if (typeof raw !== "string" || raw.trim() === "") {
    const error = new Error("Missing since");
    error.status = 422;
    error.type = "API";
    return { error };
  }
  const trimmed = raw.trim();
  if (Number.isNaN(Date.parse(trimmed))) {
    const error = new Error("Invalid since: must be a parseable date (e.g. 2026-01-01)");
    error.status = 422;
    error.type = "API";
    return { error };
  }
  return { value: trimmed };
}

/**
 * Download a combined ZIP of all blogs closed for a language on or after a
 * given date, or (with `dryRun=true`) just list what that download would
 * currently contain.
 *
 * Route params:
 * - apiKey {string} API key used by middleware `checkApiKey`
 *
 * Query params:
 * - exportProfile {string} required profile name from config key `ExportProfiles`
 * - since {string} required date (e.g. "2026-01-01"); looks at the changes log for
 *   close{LANG} transitions on or after this date
 * - lang {string} optional language code or `ALL` (defaults to all configured languages)
 * - minBlogNumber {number} optional, inclusive lower bound on the WN number (e.g. 256 for "WN256")
 * - maxBlogNumber {number} optional, inclusive upper bound on the WN number
 * - dryRun {string} optional, "true" returns a JSON preview instead of building anything
 *
 * Behavior:
 * - Finds all WeeklyNote blogs that were closed for the requested lang(s) on/after
 *   `since` AND are still closed now (a later reopen excludes them again)
 * - Response headers are sent and the ZIP starts streaming as soon as there is at least one
 *   eligible blog - BEFORE any blog/lang has actually been rendered - so a large batch keeps
 *   sending bytes throughout rendering instead of going silent until everything is done (which
 *   is long enough for nginx's upstream read-timeout to kill the connection)
 * - Returns a combined ZIP with one file per blog+lang, same shape as `outstanding`
 * - A rendering failure for one blog/lang is skipped, not aborting the whole batch; if there are
 *   any, they are listed in a "_export-warnings.txt" entry inside the zip (a response header is
 *   no longer possible once streaming has already started)
 * - Read-only: unlike `outstanding`, it never sets exportedBy markers, so re-running it
 *   for the same (or an overlapping) date range is safe and does not affect `outstanding`
 * - If no eligible blogs: respects `noContentBehavior` in the ExportProfile config
 *   ("404" = default, "emptyZip" = return empty ZIP with HTTP 200)
 */
function getBlogPreviewDownloadClosedSince(req, res, next) {
  debug("getBlogPreviewDownloadClosedSince");

  const exportProfile = (typeof req.query.exportProfile === "string") ? req.query.exportProfile.trim() : "";
  if (!exportProfile) {
    const error = new Error("Missing exportProfile");
    error.status = 422;
    error.type = "API";
    return next(error);
  }

  const profileConfig = config.getValue("ExportProfiles", exportProfile);
  if (!profileConfig) {
    const error = new Error("Unknown export profile: " + exportProfile);
    error.status = 422;
    error.type = "API";
    return next(error);
  }

  if (!profileConfig.pathTemplate) {
    const error = new Error(`Export profile '${exportProfile}' has no pathTemplate and cannot be used for closedSince bundle export`);
    error.status = 422;
    error.type = "API";
    return next(error);
  }

  const since = parseSinceParam(req.query.since);
  if (since.error) return next(since.error);

  let langs = req.query.lang;
  if (!langs || langs === "ALL") {
    langs = language.getLid();
  } else if (typeof langs === "string") {
    langs = [langs];
  } else if (!Array.isArray(langs)) {
    langs = language.getLid();
  }

  const minBound = parseBlogNumberBound(req.query.minBlogNumber, "minBlogNumber");
  if (minBound.error) return next(minBound.error);
  const maxBound = parseBlogNumberBound(req.query.maxBlogNumber, "maxBlogNumber");
  if (maxBound.error) return next(maxBound.error);
  if (typeof minBound.value === "number" && typeof maxBound.value === "number" && minBound.value > maxBound.value) {
    const error = new Error("minBlogNumber must not be greater than maxBlogNumber");
    error.status = 422;
    error.type = "API";
    return next(error);
  }
  const blogNumberOptions = {};
  if (typeof minBound.value === "number") blogNumberOptions.minBlogNumber = minBound.value;
  if (typeof maxBound.value === "number") blogNumberOptions.maxBlogNumber = maxBound.value;

  const dryRun = req.query.dryRun === "true";

  if (dryRun) {
    return blogModule.findBlogsClosedSince(since.value, langs, blogNumberOptions, function(err, blogsWithLangs) {
      if (err) return next(err);
      const preview = blogsWithLangs.map(function(entry) {
        return { name: entry.blog.name, langs: entry.langs };
      });
      res.set("content-type", "application/json");
      res.end(JSON.stringify({
        exportProfile: exportProfile,
        since: since.value,
        minBlogNumber: blogNumberOptions.minBlogNumber ?? null,
        maxBlogNumber: blogNumberOptions.maxBlogNumber ?? null,
        count: preview.length,
        blogs: preview
      }));
    });
  }

  let streamingStarted = false;

  // See getBlogPreviewDownloadOutstanding's onArchiveReady for why this
  // fires before rendering (not after): it lets nginx see bytes right away
  // instead of sitting silent for the whole (potentially slow) batch.
  function onArchiveReady(archive) {
    if (!archive) return; // nothing to export - the completion callback below handles 404/emptyZip
    streamingStarted = true;

    let zipFileName = "closedSince.zip";
    if (profileConfig.fileNameTemplate) {
      const templated = profileConfig.fileNameTemplate.replace(/##[^#]+##/g, "closedsince");
      if (templated && templated.trim()) {
        zipFileName = templated.toLowerCase().endsWith(".zip") ? templated : `${templated}.zip`;
      }
    }

    res.set("content-type", "application/zip");
    res.attachment(zipFileName);

    archive.on("error", function(archiveErr) {
      debug("Archive error during closedSince export of %s: %s", exportProfile, archiveErr.message);
      res.destroy(archiveErr);
    });

    archive.pipe(res);
  }

  blogModule.buildClosedSinceExportZip(exportProfile, since.value, langs, blogNumberOptions, onArchiveReady, function(err, result) {
    if (err) {
      if (streamingStarted) return res.destroy(err);
      return next(err);
    }

    const { archive, failures } = result;

    if (failures && failures.length > 0) {
      // No response header any more - see onArchiveReady above. The list
      // travels inside the zip itself instead, as "_export-warnings.txt"
      // (see buildExportZipForBlogLangs).
      debug("Skipped %d blog/lang exports due to render errors: %s", failures.length,
        failures.map((f) => `${f.blog.name}:${f.lang}`).join(","));
    }

    if (!archive) {
      const noContentBehavior = profileConfig.noContentBehavior || "404";
      if (noContentBehavior === "emptyZip") {
        const emptyArchive = new ZipArchive("zip", { zlib: { level: 9 } });
        res.set("content-type", "application/zip");
        res.attachment("closedSince.zip");
        emptyArchive.pipe(res);
        emptyArchive.finalize();
        return;
      }
      const notFound = new Error("No blogs available for closedSince export");
      notFound.status = 404;
      notFound.type = "API";
      return next(notFound);
    }
    // archive is already piping to res (started in onArchiveReady above).
  });
}

/**
 * Download a rendered blog preview using a configured export profile.
 *
 * Route params:
 * - apiKey {string} API key used by middleware `checkApiKey`
 * - blog_id {string} blog identifier (internal id or name), resolved by `checkBlogId`
 *
 * Query params:
 * - exportProfile {string} required profile name from config key `ExportProfiles`
 * - lang {string} optional language code or `ALL` (defaults are handled in model layer)
 *
 * Behavior:
 * - Always forces download semantics (`forceDownload: true`)
 * - Returns stream or string payload from `buildPreviewExport`
 * - Sets `content-type` according to renderer result
 * - On missing `exportProfile` returns API error 422
 */
function getBlogPreviewDownload(req, res, next) {
  debug("getBlogPreviewDownload");

  const exportProfile = (typeof req.query.exportProfile === "string") ? req.query.exportProfile.trim() : "";
  if (!exportProfile) {
    const error = new Error("Missing exportProfile");
    error.status = 422;
    error.type = "API";
    return next(error);
  }

  req.blog.buildPreviewExport({
    lang: req.query.lang,
    exportProfile: exportProfile,
    forceDownload: true
  }, function(err, result) {
    if (err) return next(err);
    res.set("content-type", result.mimeType);
    if (result.bodyType === "string") {
      return res.attachment(result.fileName).end(result.body);
    }
    res.attachment(result.fileName);
    result.body.pipe(res);
  });
}

function getSyncTrackedFields() {
  const fields = [...blogSyncMerger.BASE_TRACKED_FIELDS];
  for (const lang in language.getLanguages()) fields.push("markdown" + lang);
  return fields;
}

// Blog-level fields the Blog-Sync-Merger also diffs/patches, in addition
// to categories/status (handled separately via eligibility/
// missingCategories) and close<LANG> (getSyncTrackedCloseFields).
// All found via the WN008/WN009 canary Hugo-export byte-diffs, 2026-09-06.
//
// - startDate/endDate: the old-era prod blog rows have neither, so the
//   Hugo renderer falls back to "now" + Hugo.DateAdjust (every old issue
//   dated today). `osmbc_prod_copie` has correct ISO values for all 271
//   (from wp-oldimport's WP rebuild).
// - teamString<LANG>: model/blog.js createTeamString auto-generates a
//   "produced by <editors>" credit from the changes-log when this is
//   unset - garbage ("erstellt von .") for a rebuilt old-era blog whose
//   only editors are synthetic. planReplace BLANKS it to "" for every
//   language (planMerge never touches it) - "" is what the original 2010
//   issues rendered (nothing; the grey "Wochennotizteam" box on the live
//   pages is the WP author widget, not content) and what prod_copie's own
//   246 cleared old-era blogs have. Listed here so the read endpoint
//   serializes the current values (planReplace needs them as the `old`
//   claim). The 2010 bylines wp-oldimport captured for the 25 earliest are
//   NOT used - the WN009 canary showed they're unreliable.
function getSyncTrackedBlogFields() {
  const fields = ["startDate", "endDate"];
  for (const lang in language.getLanguages()) fields.push("teamString" + lang);
  return fields;
}

// close<LANG> flags - kept separate from getSyncTrackedBlogFields, see
// blogSyncMerger.planMerge and withReopenedBlog.js for why these are
// applied differently (as a withReopenedBlog restoreOverride, at the very
// end of a write batch) rather than like a normal blog-field patch.
function getSyncTrackedCloseFields() {
  const fields = [];
  for (const lang in language.getLanguages()) fields.push("close" + lang);
  return fields;
}

/**
 * Blog-Sync-Merger read endpoint: returns one blog and all of its articles
 * as raw JSON (not rendered through any export profile) - the input the
 * merger's planning logic (merger/blogSyncMerger.js) needs to compute a
 * diff against a local copy.
 *
 * Route params:
 * - apiKey {string} API key used by middleware `checkApiKey`
 * - blog_id {string} blog identifier (internal id or name), resolved by `checkBlogId`
 */
function getBlogSync(req, res, next) {
  debug("getBlogSync");
  const blog = req.blog;
  const trackedFields = getSyncTrackedFields();
  const trackedBlogFields = getSyncTrackedBlogFields();
  const trackedCloseFields = getSyncTrackedCloseFields();

  articleModule.find({ blog: blog.name }, function(err, articles) {
    if (err) return next(err);
    const blogData = {
      id: blog.id,
      name: blog.name,
      status: blog.status,
      categories: blog.categories,
      ...blogSyncMerger.serializeFieldsForSync(blog, trackedBlogFields),
      ...blogSyncMerger.serializeFieldsForSync(blog, trackedCloseFields)
    };
    res.set("content-type", "application/json");
    res.end(JSON.stringify({
      blog: blogData,
      trackedFields: trackedFields,
      trackedBlogFields: trackedBlogFields,
      trackedCloseFields: trackedCloseFields,
      articles: articles.map((a) => blogSyncMerger.serializeArticleForSync(a, trackedFields))
    }));
  });
}

/**
 * Blog-Sync-Merger write endpoint: applies a merge plan (as produced by
 * merger/blogSyncMerger.js against a client-side download of getBlogSync)
 * against this blog. Every write is attributed to a migration-style user
 * (see getBlogSyncUser: the calling key's own `apiKeys` value) so it stays
 * out of editor mail/Slack notifications (notification/migrationFilter.js
 * recognizes every configured `apiKeys` value) while remaining fully
 * visible in the changes-log audit trail.
 *
 * Route params: apiKey, blog_id - as getBlogSync.
 *
 * Body:
 * - maxBlogNumber {number} required - safety net (a): re-checked here
 *   server-side, never trusted from a client-computed plan alone.
 * - dryRun {boolean} optional - if true, only re-validates eligibility and
 *   reports counts, no write of any kind happens.
 * - creates {Array<{localId, fields}>} optional - articles to create.
 *   `fields.predecessorId`, if present, may reference another entry's
 *   `localId` in this same batch - resolved in a second pass once real ids
 *   are known (see merger/blogSyncMerger.js remapPredecessorIds).
 * - patches {Array<{id, changes, old}>} optional - existing articles to
 *   patch; `old` is passed straight through to setAndSave for its
 *   optimistic-concurrency check.
 * - blogPatch {{changes, old}} optional - arbitrary blog-level fields to
 *   patch (whatever keys are in `changes`; not validated against a tracked
 *   list here - getSyncTrackedBlogFields only drives what planMerge/
 *   planReplace *produce* on their own: startDate/endDate for both,
 *   teamString<LANG> for planReplace only).
 *   `old` is passed straight through to
 *   Blog.prototype.setAndSave (model/blog.js), same
 *   as an article patch's `old` - its optimistic-concurrency check is
 *   opt-in per key there specifically so this works without touching the
 *   many other Blog callers that never set `old`.
 * - categories {Array} optional - the local side's full `categories`
 *   array. Unlike blogPatch, the decision of what to actually do about it
 *   is never trusted from the client: this endpoint always recomputes
 *   `blogSyncMerger.planCategoriesMerge(body.categories, blog.categories)`
 *   against the blog's *current* live state, and only ever applies it when
 *   that still comes back "replace" (remote's existing categories are an
 *   ordered subsequence of local's - i.e. local only added to them, never
 *   removed/reordered one). Anything else is left untouched and reported
 *   for manual review, never auto-applied - see CLAUDE.md on why
 *   `categories` order is sensitive (heading order + lead-picture caption
 *   position).
 * - closeFlags {{ closeDE, closeEN, ... }} optional - the local side's
 *   close<LANG> values (see getSyncTrackedCloseFields); like `categories`,
 *   always recomputed against live state (`blogSyncMerger.diffFields`),
 *   never trusted precomputed. Applied as a `withReopenedBlog`
 *   restoreOverride - i.e. only takes effect *after* every article
 *   create/patch in this same request has already run - never at the
 *   start like blogPatch, since setting e.g. closeCZ true before that
 *   would lock this very batch's own markdownCZ patches (see
 *   withReopenedBlog.js).
 * - mode {"replace"} optional - old-era wholesale replace instead of a
 *   merge (see merger/blogSyncMerger.js planReplace): every current live
 *   article of this blog is moved to Trash first, then `creates` is applied
 *   as the full replacement set, and `categories` is replaced
 *   unconditionally (no subsequence check). Only valid for a blog at or
 *   below the `blogSyncReplaceMaxBlogNumber` config value (default 271,
 *   i.e. the old era `wp-oldimport` rebuilt from scratch with fresh ids) -
 *   rejected with 409 otherwise, never trusted from the client's own mode
 *   choice. `patches` is expected empty in this mode.
 *
 * Response: { trashed, created, patched, conflicts, errors, blogPatched,
 * blogConflicts, categoriesAction, categoriesConflict, closeFlagsPatched }
 * - a conflict (409 from setAndSave, for an article or a blog/categories
 * patch) or a per-item error never aborts the rest of the batch.
 */
function applyBlogSync(req, res, next) {
  debug("applyBlogSync");
  const blog = req.blog;
  const body = req.body || {};

  const eligibility = blogSyncMerger.checkBlogEligibility(blog, { maxBlogNumber: body.maxBlogNumber });
  if (!eligibility.eligible) {
    const error = new Error(eligibility.reason);
    error.status = 409;
    error.type = "API";
    return next(error);
  }

  // Old-era wholesale replace (body.mode === "replace", see
  // blogSyncMerger.planReplace): trash every current article of this blog,
  // then apply `creates` as the full replacement set, and replace
  // `categories` unconditionally. Only ever valid for the from-scratch-
  // rebuilt old era - refuse it above a configured WN ceiling (default
  // 271), the same "re-check server-side, never trust the client" stance as
  // maxBlogNumber. The CLI decides replace-vs-merge by the 0-shared-ids
  // test; this is the backstop.
  const replaceMode = body.mode === "replace";
  if (replaceMode) {
    const ceiling = config.getValue("blogSyncReplaceMaxBlogNumber", { default: 271 });
    const number = blogSyncMerger.extractBlogNumber(blog.name);
    if (number === null || number > ceiling) {
      const error = new Error(`replace mode is only allowed for old-era blogs (WN number <= ${ceiling}); ${blog.name} is out of range`);
      error.status = 409;
      error.type = "API";
      return next(error);
    }
  }

  const creates = Array.isArray(body.creates) ? body.creates : [];
  const patches = Array.isArray(body.patches) ? body.patches : [];
  const blogPatch = (body.blogPatch && typeof body.blogPatch.changes === "object") ? body.blogPatch : null;
  const migrationUser = getBlogSyncUser(req);
  const REPLACE_UNPUBLISH_REASON = "Blog-Sync-Merger old-era replace: superseded by the from-scratch rebuild (see CLAUDE.local.md)";

  // Always recomputed against the blog's current live categories - never
  // trust a client-precomputed "replace" decision for this, since it's the
  // one write here with no per-field optimistic-concurrency check to fall
  // back on (a whole-array replace either happens or it doesn't). In
  // replace mode the old era's remote categories are junk and never a
  // subsequence of local's, so planCategoriesMerge would say "review" -
  // force an unconditional wholesale replace instead.
  const categoriesPlan = replaceMode
    ? { action: "replace", categories: Array.isArray(body.categories) ? body.categories : blog.categories, old: blog.categories }
    : (Array.isArray(body.categories)
      ? blogSyncMerger.planCategoriesMerge(body.categories, blog.categories)
      : { action: "none" });

  // Same "never trust the client" principle as categories - diffed fresh
  // against the blog's live close<LANG> values.
  const closeFlagsDiff = (body.closeFlags && typeof body.closeFlags === "object")
    ? blogSyncMerger.diffFields(body.closeFlags, blog, getSyncTrackedCloseFields())
    : null;

  if (body.dryRun === true) {
    const respondDryRun = (wouldTrash) => {
      res.set("content-type", "application/json");
      res.end(JSON.stringify({
        blog: blog.name,
        mode: replaceMode ? "replace" : "merge",
        wouldTrash,
        wouldCreate: creates.length,
        wouldPatch: patches.length,
        wouldPatchBlogFields: blogPatch ? Object.keys(blogPatch.changes) : [],
        wouldPatchCategories: categoriesPlan.action,
        wouldPatchCloseFlags: closeFlagsDiff ? Object.keys(closeFlagsDiff.changes) : []
      }));
    };
    if (!replaceMode) return respondDryRun(0);
    return articleModule.find({ blog: blog.name }, function(err, articles) {
      if (err) return next(err);
      respondDryRun(articles.length);
    });
  }

  const createdIdMap = new Map(); // localId -> id actually assigned remotely
  const result = {
    trashed: [],
    created: [], patched: [], conflicts: [], errors: [],
    blogPatched: [], blogConflicts: {},
    categoriesAction: categoriesPlan.action, categoriesConflict: null,
    closeFlagsPatched: closeFlagsDiff ? Object.keys(closeFlagsDiff.changes) : []
  };

  // One single reopen/restore cycle around the whole batch (blog-level
  // patch included, even though Blog.setAndSave itself has no
  // isChangeAllowed-style lock to work around) - simpler than a separate
  // open/close per concern, and keeps the changes-log audit trail to one
  // status edit->closed pair per migration run instead of one per step.
  // close<LANG> changes are passed as a restoreOverride so they only take
  // effect once every article patch below has already completed.
  withReopenedBlog(blog, migrationUser, function runBatch(done) {
    async.series([
      doTrashExisting,
      doBlogPatch,
      doCategoriesPatch,
      doCreates,
      doPredecessorPatchForCreated,
      doPatches
    ], done);
  }, function(err) {
    if (err) return next(err);
    res.set("content-type", "application/json");
    res.end(JSON.stringify(result));
  }, closeFlagsDiff ? closeFlagsDiff.changes : {});

  // Replace mode only: moves every current live article of this blog to
  // the Trash (see model/article.js setAndSave - a two-step transition,
  // categoryEN -> "--unpublished--" THEN blog -> "Trash", each requiring an
  // unpublishReason). Mirrors exactly what the original old-era rebuild did
  // (see CLAUDE.local.md) - reversible (rollback.js rollbackReplace can
  // replay the logged `from` values), never a hard delete. A per-article
  // error here is recorded and does not stop the rest of the batch, same
  // tolerance as doCreates/doPatches.
  function doTrashExisting(cb) {
    if (!replaceMode) return cb();
    articleModule.find({ blog: blog.name }, function(err, articles) {
      if (err) return cb(err);
      async.eachSeries(articles, function(article, cbEach) {
        article.setAndSaveFromSync(migrationUser, { categoryEN: UNPUBLISHED, unpublishReason: REPLACE_UNPUBLISH_REASON, version: article.version }, function(err) {
          if (err) {
            result.errors.push({ id: article.id, error: "trash(unpublish): " + err.message });
            return cbEach();
          }
          articleModule.findById(article.id, function(err, reloaded) {
            if (err) {
              result.errors.push({ id: article.id, error: "trash(reload): " + err.message });
              return cbEach();
            }
            reloaded.setAndSaveFromSync(migrationUser, { blog: "Trash", unpublishReason: REPLACE_UNPUBLISH_REASON, version: reloaded.version }, function(err) {
              if (err) {
                result.errors.push({ id: article.id, error: "trash(move): " + err.message });
              } else {
                result.trashed.push({ id: article.id });
              }
              cbEach();
            });
          });
        });
      }, cb);
    });
  }

  function doCategoriesPatch(cb) {
    if (categoriesPlan.action !== "replace") return cb();
    blog.setAndSave(migrationUser, { categories: categoriesPlan.categories, old: { categories: categoriesPlan.old } }, function(err) {
      if (err) {
        if (err.status === CONFLICT) {
          result.categoriesConflict = { error: err.message, detail: err.detail };
        } else {
          result.errors.push({ blog: blog.name, error: err.message });
        }
        return cb();
      }
      cb();
    });
  }

  function doBlogPatch(cb) {
    if (!blogPatch || Object.keys(blogPatch.changes).length === 0) return cb();
    blog.setAndSave(migrationUser, { ...blogPatch.changes, old: blogPatch.old }, function(err) {
      if (err) {
        if (err.status === CONFLICT) {
          // setAndSave reports the first conflicting key it finds, not
          // every one - same behavior as Article.prototype.setAndSave.
          result.blogConflicts = { error: err.message, detail: err.detail };
        } else {
          result.errors.push({ blog: blog.name, error: err.message });
        }
        return cb();
      }
      result.blogPatched = Object.keys(blogPatch.changes);
      cb();
    });
  }

  function doCreates(cb) {
    async.eachSeries(creates, function(item, cbEach) {
      const fields = { ...item.fields };
      delete fields.predecessorId; // set in the pass below, once real ids are known
      fields.blog = blog.name;
      articleModule.createNewArticle(function(err, article) {
        if (err) return cbEach(err);
        fields.version = article.version;
        fields.firstCollector = SYNTHETIC_MIGRATION_USER_NAME;
        article.setAndSaveFromSync(migrationUser, fields, function(err) {
          if (err) {
            result.errors.push({ localId: item.localId, error: err.message });
            return cbEach();
          }
          createdIdMap.set(item.localId, article.id);
          result.created.push({ localId: item.localId, id: article.id });
          cbEach();
        });
      });
    }, cb);
  }

  function doPredecessorPatchForCreated(cb) {
    async.eachSeries(creates, function(item, cbEach) {
      const wantedPredecessorId = item.fields && item.fields.predecessorId;
      if (!wantedPredecessorId) return cbEach();
      const createdId = createdIdMap.get(item.localId);
      if (typeof createdId === "undefined") return cbEach(); // creation itself failed, already recorded above
      const remotePredecessorId = createdIdMap.has(wantedPredecessorId)
        ? createdIdMap.get(wantedPredecessorId)
        : wantedPredecessorId; // already a shared/pre-existing id, no remap needed
      articleModule.findById(createdId, function(err, article) {
        if (err) return cbEach(err);
        article.setAndSaveFromSync(migrationUser, { predecessorId: remotePredecessorId, old: { predecessorId: article.predecessorId || "" } }, function(err) {
          if (err) result.errors.push({ localId: item.localId, error: err.message });
          cbEach();
        });
      });
    }, cb);
  }

  function doPatches(cb) {
    async.eachSeries(patches, function(item, cbEach) {
      // An existing article's predecessorId can legitimately need to
      // point at a brand-new sibling created earlier in this very batch
      // (e.g. a new article inserted between two already-migrated ones) -
      // that reference is still a local id at plan time, only resolvable
      // once doCreates has actually run and populated createdIdMap.
      if (item.changes && item.changes.predecessorId && createdIdMap.has(item.changes.predecessorId)) {
        item.changes.predecessorId = createdIdMap.get(item.changes.predecessorId);
      }
      articleModule.findById(item.id, function(err, article) {
        if (err) return cbEach(err);
        if (!article) {
          result.errors.push({ id: item.id, error: "Article not found" });
          return cbEach();
        }
        article.setAndSaveFromSync(migrationUser, { ...item.changes, old: item.old }, function(err) {
          if (err) {
            if (err.status === CONFLICT) {
              result.conflicts.push({ id: item.id, error: err.message, detail: err.detail });
            } else {
              result.errors.push({ id: item.id, error: err.message });
            }
            return cbEach();
          }
          result.patched.push({ id: item.id });
          cbEach();
        });
      });
    }, cb);
  }
}

/**
 * Blog-Sync-Merger changelog endpoint: the full changes-log history for one
 * tracked field of one article, plus its current live value - what a
 * client-side correction/rollback script (e.g. dataAdminTemplate.py) needs
 * to pick its own revert point (by timestamp/user/problem at hand) and
 * build a POST /apply patch, without a second call to getBlogSync just to
 * learn the current value for that patch's `old` claim.
 *
 * Route params:
 * - apiKey {string} API key used by middleware `checkApiKey`
 * - articleId {string} numeric article id, resolved by `checkArticleId`
 * - property {string} one of getSyncTrackedFields()'s tracked fields
 *   (categoryEN, predecessorId, title, unpublishReason, markdown<LANG>) -
 *   422 for anything else.
 *
 * Response: `{ articleId, property, current, log: [{timestamp,user,from,to}] }`.
 * `log` is deliberately unfiltered (every user who ever touched this
 * property, not just the caller's own) and ascending by time - the whole
 * point is letting the caller see the full sequence and decide where to
 * revert to, the same judgement call rollback.js's own earliest-from/
 * latest-to heuristic makes internally today, just exposed instead of
 * baked in. `current` is a fresh read of the live value, safe to pass
 * straight through as the `old` half of a later /apply patch - if it's
 * gone stale by write time, that patch's own optimistic-concurrency check
 * (setAndSave) catches it, same protection rollback.js relies on.
 */
function getArticleChangelog(req, res, next) {
  debug("getArticleChangelog");
  const article = req.article;
  const property = req.params.property;
  const trackedFields = getSyncTrackedFields();
  if (!trackedFields.includes(property)) {
    const error = new Error("Unknown property for changelog: " + property);
    error.status = 422;
    error.type = "API";
    return next(error);
  }
  logModule.find(
    { oid: String(article.id), table: "article", property: property },
    { column: "id", desc: false },
    function(err, rows) {
      if (err) return next(err);
      res.set("content-type", "application/json");
      res.end(JSON.stringify({
        articleId: article.id,
        property: property,
        current: blogSyncMerger.serializeFieldsForSync(article, [property])[property],
        log: rows.map((r) => ({
          timestamp: r.timestamp,
          user: r.user,
          from: (typeof r.from === "undefined") ? "" : r.from,
          to: (typeof r.to === "undefined") ? "" : r.to
        }))
      }));
    }
  );
}

publicApiRouter.param("apiKey", checkApiKey);
publicApiRouter.param("blog_id", checkBlogId);
publicApiRouter.param("articleId", checkArticleId);

publicApiRouter.get("/monitor/:apiKey", isServerUp);
publicApiRouter.get("/monitorPostgres/:apiKey", isPostgresUp);

publicApiRouter.post("/collectArticle/:apiKey", collectArticle);
publicApiRouter.get("/collect/:apiKey", collectArticleLink);
publicApiRouter.get("/blogPreviewDownload/:apiKey/outstanding", getBlogPreviewDownloadOutstanding);
publicApiRouter.get("/blogPreviewDownload/:apiKey/closedSince", getBlogPreviewDownloadClosedSince);
publicApiRouter.get("/blogPreviewDownload/:apiKey/:blog_id", getBlogPreviewDownload);
publicApiRouter.get("/blogSync/:apiKey/:blog_id", getBlogSync);
publicApiRouter.post("/blogSync/:apiKey/:blog_id/apply", applyBlogSync);
publicApiRouter.get("/blogSync/:apiKey/:articleId/:property/changelog", getArticleChangelog);

// Same blogSync endpoints with the key in the `Authorization: Bearer <key>`
// header instead of the path. Migration: both variants are served until the
// last client has switched, then the `:apiKey` routes above go.
// Own router mounted after the old routes, so the key check runs before the
// blog_id/articleId lookups (as the apiKey param does for the old routes)
// and an unauthenticated caller can't probe which blogs exist. No path
// overlaps with the old routes (they always have one segment more), so
// every old-style request is answered above and never reaches this.
const blogSyncHeaderRouter = express.Router();
blogSyncHeaderRouter.param("blog_id", checkBlogId);
blogSyncHeaderRouter.param("articleId", checkArticleId);
blogSyncHeaderRouter.get("/:blog_id", getBlogSync);
blogSyncHeaderRouter.post("/:blog_id/apply", applyBlogSync);
blogSyncHeaderRouter.get("/:articleId/:property/changelog", getArticleChangelog);
publicApiRouter.use("/blogSync", checkApiKeyHeader, blogSyncHeaderRouter);

export default publicApiRouter;
