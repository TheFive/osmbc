import should from "should";

import testutil from "./testutil.js";

import { languageOfProperty, activityTable, countEditorChangesSince } from "../model/recentChanges.js";

describe("model/recentChanges", function() {
  before(function(bddone) {
    testutil.clearDB(bddone);
  });

  it("should find the language of a text field only", function() {
    should(languageOfProperty("markdownDE")).eql("DE");
    should(languageOfProperty("markdownXX")).be.null();
    should(languageOfProperty("title")).be.null();
    should(languageOfProperty("collection")).be.null();
    should(languageOfProperty(undefined)).be.null();
  });

  it("should build a table of issues and languages", function() {
    const table = activityTable([
      { blog: "WN854", property: "markdownEN", count: "2" },
      { blog: "WN855", property: "markdownEN", count: "8" },
      { blog: "WN855", property: "markdownDE", count: "12" },
      { blog: "WN855", property: "title", count: "3" },
      { blog: "WN855", property: "comment", count: "1" }
    ], []);
    should(table.languages).eql(["DE", "EN"]);
    should(table.rows).eql([
      { blog: "WN855", total: 24, general: 4, cells: { EN: { count: 8, correction: false }, DE: { count: 12, correction: false } } },
      { blog: "WN854", total: 2, general: 0, cells: { EN: { count: 2, correction: false } } }
    ]);
  });

  it("should mark languages in an open correction, also without changes", function() {
    const table = activityTable([{ blog: "WN855", property: "markdownDE", count: 1 }], [
      { blog: "WN852", correction: { lang: "ES", openedAt: "x" } },
      { blog: "WN855", correction: { lang: "DE", openedAt: "x" } },
      { blog: "WN850", correction: { lang: "EN", openedAt: "x", closedAt: "y" } }
    ]);
    should(table.languages).eql(["DE", "ES"]);
    should(table.rows).eql([
      { blog: "WN855", total: 1, general: 0, cells: { DE: { count: 1, correction: true } } },
      { blog: "WN852", total: 0, general: 0, cells: { ES: { count: 0, correction: true } } }
    ]);
  });

  it("should count only article changes by editors since a time", async function() {
    await testutil.importData({
      clear: true,
      change: [
        { blog: "WN855", table: "article", property: "markdownDE", user: "TheFive", timestamp: "2026-12-11T10:00:00.000Z" },
        { blog: "WN855", table: "article", property: "markdownDE", user: "derFred", timestamp: "2026-12-11T11:00:00.000Z" },
        { blog: "WN855", table: "article", property: "title", user: "derFred", timestamp: "2026-12-11T11:00:00.000Z" },
        { blog: "WN855", table: "article", property: "markdownEN", user: "OSMCAL", timestamp: "2026-12-11T11:00:00.000Z" },
        { blog: "WN855", table: "article", property: "markdownEN", user: "ClaudeAI", timestamp: "2026-12-11T11:00:00.000Z" },
        { blog: "WN855", table: "blog", property: "status", user: "autoclose", timestamp: "2026-12-11T11:00:00.000Z" },
        { blog: "WN855", table: "article", property: "markdownDE", user: "TheFive", timestamp: "2026-12-11T05:00:00.000Z" }
      ]
    });
    const rows = await new Promise((resolve, reject) => countEditorChangesSince(new Date("2026-12-11T08:00:00.000Z"), (err, r) => err ? reject(err) : resolve(r)));
    should(activityTable(rows, []).rows).eql([{ blog: "WN855", total: 3, general: 1, cells: { DE: { count: 2, correction: false } } }]);
  });
});
