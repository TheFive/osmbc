import should from "should";
import { promisify } from "util";

import testutil from "./testutil.js";
import db from "../model/db.js";
import dataMigration from "../model/dataMigration.js";

const runAllMigrations = promisify(dataMigration.runAllMigrations);

function query(sql, params) {
  return new Promise((resolve, reject) => db.query(sql, params, (err, r) => err ? reject(err) : resolve(r)));
}
async function storeArticle(data) {
  const r = await query("INSERT INTO article (data) VALUES ($1) RETURNING id", [data]);
  return r.rows[0].id;
}
async function storeUser(data) {
  const r = await query("INSERT INTO usert (data) VALUES ($1) RETURNING id", [data]);
  return r.rows[0].id;
}
async function readUser(id) {
  const r = await query("SELECT data FROM usert WHERE id = $1", [id]);
  return r.rows[0].data;
}
async function readArticle(id) {
  const r = await query("SELECT data FROM article WHERE id = $1", [id]);
  return r.rows[0].data;
}

describe("model/dataMigration", function() {
  beforeEach(async function() {
    await testutil.clearDB();
  });

  it("[tech] should rename the unpublish reason doublette to duplicate and raise the version", async function() {
    const renamed = await storeArticle({ title: "a", unpublishReason: "doublette", version: 3 });
    const other = await storeArticle({ title: "b", unpublishReason: "old", version: 2 });
    const none = await storeArticle({ title: "c", version: 1 });

    const results = await runAllMigrations();

    should(results[0]).eql({ version: "4.15.0", name: "unpublish reason doublette → duplicate", changed: 1 });
    should(await readArticle(renamed)).eql({ title: "a", unpublishReason: "duplicate", version: 4 });
    should(await readArticle(other)).eql({ title: "b", unpublishReason: "old", version: 2 });
    should(await readArticle(none)).eql({ title: "c", version: 1 });
  });

  it("[tech] should change nothing when run a second time", async function() {
    const id = await storeArticle({ title: "a", unpublishReason: "doublette", version: 1 });
    await runAllMigrations();
    const results = await runAllMigrations();

    should(results[0].changed).eql(0);
    should(await readArticle(id)).eql({ title: "a", unpublishReason: "duplicate", version: 2 });
  });

  it("[USR-01] should move the old language fields of a user into the language list", async function() {
    const old = await storeUser({ OSMUser: "a", mainLang: "ES", secondLang: "EN", lang3: null, lang4: null, version: 3 });
    const twice = await storeUser({ OSMUser: "b", mainLang: "FR", secondLang: "FR", lang3: "DE", version: 1 });
    const stale = await storeUser({ OSMUser: "c", langArray: ["IT", "EN"], mainLang: "DE", version: 2 });
    const profileOnly = await storeUser({ OSMUser: "d", language: "CZ", mainLang: null, version: 1 });
    const untouched = await storeUser({ OSMUser: "e", language: "DE", langArray: ["DE"], version: 5 });

    const results = await runAllMigrations();

    should(results[1]).eql({ version: "4.15.0", name: "user language fields → langArray", changed: 4 });
    should(await readUser(old)).eql({ OSMUser: "a", langArray: ["ES", "EN"], version: 4 });
    should(await readUser(twice)).eql({ OSMUser: "b", langArray: ["FR", "DE"], version: 2 });
    should(await readUser(stale)).eql({ OSMUser: "c", langArray: ["IT", "EN"], version: 3 });
    should(await readUser(profileOnly)).eql({ OSMUser: "d", language: "CZ", langArray: ["CZ"], version: 2 });
    should(await readUser(untouched)).eql({ OSMUser: "e", language: "DE", langArray: ["DE"], version: 5 });

    const again = await runAllMigrations();
    should(again[1].changed).eql(0);
  });

  it("[USR-01] should turn language sets into templates", async function() {
    const active = await storeUser({
      OSMUser: "a",
      langArray: ["DE"],
      translationServices: ["copy"],
      languageSet: "Romance",
      languageSets: { "": { languages: ["DE"] }, Romance: { languages: ["ES", "FR"], translationServices: ["deepl"] } },
      version: 2
    });
    const broken = await storeUser({
      OSMUser: "b",
      langArray: ["EN"],
      languageSet: "da",
      languageSets: { da: {}, HI: { translationServices: [] }, old: ["DE", "EN"] },
      version: 1
    });
    const inactive = await storeUser({ OSMUser: "c", langArray: ["EN"], languageSet: "", version: 1 });
    const fine = await storeUser({ OSMUser: "d", langArray: ["EN"], languageSets: { x: { languages: ["EN"] } }, version: 7 });

    const results = await runAllMigrations();

    should(results[2]).eql({ version: "4.15.0", name: "language sets → templates", changed: 3 });
    should(await readUser(active)).eql({
      OSMUser: "a",
      langArray: ["ES", "FR"],
      translationServices: ["deepl"],
      languageSets: { Romance: { languages: ["ES", "FR"], translationServices: ["deepl"] } },
      version: 3
    });
    should(await readUser(broken)).eql({ OSMUser: "b", langArray: ["EN"], languageSets: { old: { languages: ["DE", "EN"] } }, version: 2 });
    should(await readUser(inactive)).eql({ OSMUser: "c", langArray: ["EN"], version: 2 });
    should(await readUser(fine)).eql({ OSMUser: "d", langArray: ["EN"], languageSets: { x: { languages: ["EN"] } }, version: 7 });

    const again = await runAllMigrations();
    should(again[2].changed).eql(0);
  });

  it("[tech] should remove the unused user field languageCount", async function() {
    const old = await storeUser({ OSMUser: "a", languageCount: "three", langArray: ["DE"], version: 2 });
    const without = await storeUser({ OSMUser: "b", langArray: ["DE"], version: 5 });

    const results = await runAllMigrations();

    should(results[3]).eql({ version: "4.16.0", name: "user field languageCount removed", changed: 1 });
    should(await readUser(old)).eql({ OSMUser: "a", langArray: ["DE"], version: 3 });
    should(await readUser(without)).eql({ OSMUser: "b", langArray: ["DE"], version: 5 });
    should((await runAllMigrations())[3].changed).eql(0);
  });

  it("[tech] should remove the sessions nobody logged in with", async function() {
    const insert = "insert into session (sid, sess, expire) values ($1, $2, now() + interval '300 days')";
    await query(insert, ["user", { cookie: {}, passport: { user: "a" } }]);
    await query(insert, ["anonymous", { cookie: {}, returnTo: "/" }]);
    await query(insert, ["logged out", { cookie: {}, passport: {} }]);

    const results = await runAllMigrations();

    should(results[4]).eql({ version: "4.16.0", name: "sessions without login removed", changed: 2 });
    should((await query("select sid from session")).rows).eql([{ sid: "user" }]);
  });

  it("[tech] should remove the configuration calendarflags only", async function() {
    await query("delete from config");
    for (const name of ["calendarflags", "languageflags"]) {
      await query("insert into config (data) values ($1)", [{ name, type: "yaml", yaml: "de: x", version: 1 }]);
    }

    const results = await runAllMigrations();

    should(results[5]).eql({ version: "4.18.0", name: "configuration calendarflags removed", changed: 1 });
    should((await query("select data->>'name' as name from config")).rows).eql([{ name: "languageflags" }]);
    should((await runAllMigrations())[5].changed).eql(0);
  });

  it("[tech] should list the migrations by release, oldest first, with unique names", function() {
    const versions = dataMigration.MIGRATIONS.map((m) => m.version);
    for (const v of versions) should(v).match(/^\d+\.\d+\.\d+$/);
    const sorted = [...versions].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
    should(versions).eql(sorted);
    const names = dataMigration.MIGRATIONS.map((m) => m.name);
    should(new Set(names).size).eql(names.length);
  });

  it("[tech] should write no change log entries", async function() {
    await storeArticle({ title: "a", unpublishReason: "doublette", version: 1 });
    await runAllMigrations();
    const r = await query("SELECT count(*) AS n FROM changes", []);
    should(Number(r.rows[0].n)).eql(0);
  });
});
