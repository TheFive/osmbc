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

/**
 * All migrations, oldest first. `version` is the release that brought the
 * migration: a database restored from a dump older than that release
 * needs it. Append new ones at the end; never reorder or reuse a name.
 */
export const MIGRATIONS = [
  { version: "4.15.0", name: "unpublish reason doublette → duplicate", run: renameUnpublishReasonDuplicate },
  { version: "4.15.0", name: "user language fields → langArray", run: moveUserLanguageFields }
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

export default { MIGRATIONS, runAllMigrations, renameUnpublishReasonDuplicate, moveUserLanguageFields };
