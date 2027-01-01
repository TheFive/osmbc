import db from "./db.js";

// One-time data changes that a release needs in the stored data. Each
// migration is idempotent: running it again changes nothing. Called by
// import/migrate-data.js after a deploy (see docs/install.md "Updating").
// Rules for adding one: docs/development.md "Data migrations".

/**
 * Renames the unpublish reason "doublette" (German) to "duplicate" in all
 * articles. Raises the article version, so a page opened before the
 * migration gets a version conflict instead of writing the old value back.
 * Writes no change log entries: the reason is informative only, and a
 * migration user would show up in the credits of old issues.
 * @param {function(Error|null, number=)} callback number of changed articles
 */
function renameUnpublishReasonDuplicate(callback) {
  const sql = "update article set data = jsonb_set(jsonb_set(data::jsonb, '{unpublishReason}', '\"duplicate\"'), " +
    "'{version}', to_jsonb(coalesce((data->>'version')::int, 0) + 1)) " +
    "where data->>'unpublishReason' = 'doublette'";
  db.query(sql, function (err, result) {
    if (err) return callback(err);
    return callback(null, result.rowCount);
  });
}

/**
 * Moves the old language fields of a user (mainLang, secondLang, lang3,
 * lang4) into the language list langArray, which the language menus write
 * since 2021, and removes them. A user who already has a list keeps it;
 * the old fields are removed anyway (they were stale). Without mainLang the
 * profile language ("language") is the first entry, as the old
 * getMainLang() read it. The profile field "language" itself stays.
 * @param {function(Error|null, number=)} callback number of changed users
 */
function moveUserLanguageFields(callback) {
  const oldList = "array[coalesce(nullif(data->>'mainLang', ''), nullif(data->>'language', '')), " +
    "nullif(data->>'secondLang', ''), nullif(data->>'lang3', ''), nullif(data->>'lang4', '')]";
  const newList = "coalesce((select jsonb_agg(l order by pos) from (select distinct on (l) l, pos " +
    "from unnest(" + oldList + ") with ordinality as t(l, pos) where l is not null order by l, pos) s), '[]'::jsonb)";
  const sql = "update usert set data = (data::jsonb - 'mainLang' - 'secondLang' - 'lang3' - 'lang4') " +
    "|| case when jsonb_typeof(data::jsonb->'langArray') = 'array' then '{}'::jsonb " +
    "else jsonb_build_object('langArray', " + newList + ") end " +
    "|| jsonb_build_object('version', coalesce((data->>'version')::int, 0) + 1) " +
    "where data::jsonb ?| array['mainLang', 'secondLang', 'lang3', 'lang4']";
  db.query(sql, function (err, result) {
    if (err) return callback(err);
    return callback(null, result.rowCount);
  });
}

// the languages of a stored set; very old sets were a plain array
function storedSetLanguages(set) {
  if (Array.isArray(set)) return set.filter((l) => l);
  if (set && Array.isArray(set.languages)) return set.languages.filter((l) => l);
  return [];
}

// one user: sets cleaned, an active set applied to langArray; returns the
// new data, or null when nothing changes
function languageSetTemplates(data) {
  const sets = {};
  for (const [name, set] of Object.entries(data.languageSets ?? {})) {
    const languages = storedSetLanguages(set);
    if (name.trim() === "" || languages.length === 0) continue;
    sets[name] = Array.isArray(set) ? { languages } : set;
  }
  const result = Object.assign({}, data);
  const active = sets[data.languageSet];
  if (active) {
    result.langArray = storedSetLanguages(active);
    if (Array.isArray(active.translationServices)) result.translationServices = active.translationServices;
    if (Array.isArray(active.translationServicesMany)) result.translationServicesMany = active.translationServicesMany;
  }
  delete result.languageSet;
  if (Object.keys(sets).length > 0) result.languageSets = sets; else delete result.languageSets;
  if (JSON.stringify(result) === JSON.stringify(data)) return null;
  result.version = (parseInt(data.version) || 0) + 1;
  return result;
}

/**
 * Language sets become templates: applying a set copies its languages into
 * langArray, there is no "active set" any more. An active set (field
 * languageSet) is applied once to langArray and the translation services,
 * then the field goes. Sets with an empty name (saved without a name) or
 * without a language are removed, very old sets stored as a plain array
 * get the object form. No change log entries (as for the other user
 * migrations).
 * @param {function(Error|null, number=)} callback number of changed users
 */
function languageSetsToTemplates(callback) {
  db.query("select id, data from usert where data::jsonb ? 'languageSet' or data::jsonb ? 'languageSets'", function (err, result) {
    if (err) return callback(err);
    const updates = result.rows.map((row) => ({ id: row.id, data: languageSetTemplates(row.data) })).filter((u) => u.data);
    function next(i) {
      if (i >= updates.length) return callback(null, updates.length);
      db.query("update usert set data = $2 where id = $1", [updates[i].id, updates[i].data], function (err) {
        if (err) return callback(err);
        return next(i + 1);
      });
    }
    next(0);
  });
}

/**
 * Removes the profile field "Num Languages" (languageCount): nothing read
 * it any more, the language menus set how many languages are displayed.
 * No change log entries.
 * @param {function(Error|null, number=)} callback number of changed users
 */
function removeUserLanguageCount(callback) {
  const sql = "update usert set data = (data::jsonb - 'languageCount') " +
    "|| jsonb_build_object('version', coalesce((data->>'version')::int, 0) + 1) " +
    "where data::jsonb ? 'languageCount'";
  db.query(sql, function (err, result) {
    if (err) return callback(err);
    return callback(null, result.rowCount);
  });
}

/**
 * Removes the sessions nobody logged in with. Up to 4.15 every request
 * without login to a protected page stored one for the full cookieMaxAge
 * (up to a year). Who is logging in at this moment has to start again.
 * @param {function(Error|null, number=)} callback number of removed sessions
 */
function removeAnonymousSessions(callback) {
  db.query("delete from session where sess::jsonb->'passport'->>'user' is null", function (err, result) {
    if (err) return callback(err);
    return callback(null, result.rowCount);
  });
}

/**
 * Removes the stored configuration "calendarflags": the calendar builds the
 * flags from the country code (util/countryFlag.js). Its last content stays
 * readable in the change log.
 * @param {function(Error|null, number=)} callback number of removed configurations
 */
function removeCalendarFlagsConfig(callback) {
  db.query("delete from config where data->>'name' = 'calendarflags'", function (err, result) {
    if (err) return callback(err);
    return callback(null, result.rowCount);
  });
}

/**
 * All migrations, oldest first. `version` is the release that brought the
 * migration: a database restored from a dump older than that release
 * needs it. Append new ones at the end; never reorder or reuse a name.
 */
export const MIGRATIONS = [
  { version: "4.15.0", name: "unpublish reason doublette → duplicate", run: renameUnpublishReasonDuplicate },
  { version: "4.15.0", name: "user language fields → langArray", run: moveUserLanguageFields },
  { version: "4.15.0", name: "language sets → templates", run: languageSetsToTemplates },
  { version: "4.16.0", name: "user field languageCount removed", run: removeUserLanguageCount },
  { version: "4.16.0", name: "sessions without login removed", run: removeAnonymousSessions },
  { version: "4.18.0", name: "configuration calendarflags removed", run: removeCalendarFlagsConfig }
];

/**
 * Runs every migration in MIGRATIONS one after the other and stops at the
 * first error.
 * @param {function(Error|null, Array<{version: string, name: string, changed: number}>=)} callback
 */
export function runAllMigrations(callback) {
  const results = [];
  function next(i) {
    if (i >= MIGRATIONS.length) return callback(null, results);
    MIGRATIONS[i].run(function (err, changed) {
      if (err) return callback(err);
      results.push({ version: MIGRATIONS[i].version, name: MIGRATIONS[i].name, changed: changed });
      return next(i + 1);
    });
  }
  next(0);
}

export default { MIGRATIONS, runAllMigrations, renameUnpublishReasonDuplicate, moveUserLanguageFields, languageSetsToTemplates };
