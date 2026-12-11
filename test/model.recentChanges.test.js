import should from "should";

import testutil from "./testutil.js";

import { languageOfProperty, groupChanges, summariseChangesSince } from "../model/recentChanges.js";

const DE = "IN(markdownDE,reviewCommentDE,closeDE,exportedDE,correctionDE)";
const EN = "IN(markdownEN,reviewCommentEN,closeEN,exportedEN,correctionEN)";

describe("model/recentChanges", function() {
  before(function(bddone) {
    testutil.clearDB(bddone);
  });

  it("should find the language of a text field only", function() {
    should(languageOfProperty("markdownDE")).eql("DE");
    should(languageOfProperty("markdownXX")).be.null();
    should(languageOfProperty("title")).be.null();
    should(languageOfProperty("reviewCommentDE")).eql("DE");
    should(languageOfProperty("closeEN")).eql("EN");
    should(languageOfProperty("correctionDE")).eql("DE");
    should(languageOfProperty("status")).be.null();
    should(languageOfProperty(undefined)).be.null();
  });

  it("should group by issue, languages in the configured order", function() {
    const result = groupChanges([
      { blog: "WN854", property: "markdownEN", count: "2" },
      { blog: "WN855", property: "markdownEN", count: "8" },
      { blog: "WN855", property: "markdownDE", count: "12" },
      { blog: "WN855", property: "title", count: "3" },
      { blog: "WN855", property: "comment", count: "1" }
    ]);
    should(result).eql([
      { blog: "WN855", total: 24, general: 4, languages: [{ lang: "DE", count: 12, property: DE }, { lang: "EN", count: 8, property: EN }] },
      { blog: "WN854", total: 2, general: 0, languages: [{ lang: "EN", count: 2, property: EN }] }
    ]);
  });

  it("should count changes of issues and articles since a time", async function() {
    await testutil.importData({
      clear: true,
      change: [
        { blog: "WN855", table: "article", property: "markdownDE", timestamp: "2026-12-11T10:00:00.000Z" },
        { blog: "WN855", table: "article", property: "markdownDE", timestamp: "2026-12-11T11:00:00.000Z" },
        { blog: "WN855", table: "blog", property: "categories", timestamp: "2026-12-11T11:00:00.000Z" },
        { blog: "WN855", table: "article", property: "markdownDE", timestamp: "2026-12-11T05:00:00.000Z" },
        { table: "usert", property: "access", timestamp: "2026-12-11T11:00:00.000Z" }
      ]
    });
    const result = await new Promise((resolve, reject) => summariseChangesSince(new Date("2026-12-11T08:00:00.000Z"), (err, r) => err ? reject(err) : resolve(r)));
    should(result).eql([{ blog: "WN855", total: 3, general: 1, languages: [{ lang: "DE", count: 2, property: DE }] }]);
  });
});
