// tools/use-case-coverage.mjs: business test coverage by the case IDs of
// docs/use-cases.md and docs/quality-scenarios.md that tests name in their
// titles.
import should from "should";
import {
  parseCatalogue, readCatalogues, idsInTitle, levelOfFile, countTests, buildReport, listTests,
  isTechnical, sortByAssignment
} from "../tools/use-case-coverage.mjs";

describe("tools/use-case-coverage", function() {
  it("should read use cases, rules and their numbered cases from the catalogue", function() {
    const catalogue = parseCatalogue([
      "### R-LOCK — Which article fields are locked",
      "- `R-LOCK.1` — **When:** nothing closed. **Result:** all editable.",
      "### ART-02 — Write the text",
      "- **Steps:** open, write, save",
      "- **Refused / exceptions:**",
      "  - `ART-02.E1` — **When:** the version is old. **Result:** 409.",
      "  1. `ART-02.E2` — **When:** guest. **Result:** 403."
    ].join("\n"));
    should([...catalogue.keys()]).eql(["R-LOCK", "R-LOCK.1", "ART-02", "ART-02.E1", "ART-02.E2"]);
    should(catalogue.get("ART-02")).eql("Write the text");
  });
  it("should take every ID in square brackets from a test title", function() {
    should(idsInTitle("model/article [R-LOCK.3] should lock [ART-02, ART-02.E1] texts")).eql(["R-LOCK.3", "ART-02", "ART-02.E1"]);
    should(idsInTitle("should handle [object Object] and [1] without IDs")).eql([]);
    should(idsInTitle("[Q-REL-03.10] should not repeat [tech]")).eql(["Q-REL-03.10"]);
  });
  it("should tell the test level from the file name", function() {
    should(levelOfFile("test/model.article.test.js")).eql("model");
    should(levelOfFile("test/notification.mailReceiver.test.js")).eql("model");
    should(levelOfFile("test/routes.article.locks.test.js")).eql("router");
    should(levelOfFile("test/uc.article/uc.article.test.js")).eql("ui");
    should(levelOfFile("test/uc.article/uc.article.mobile.test.js")).eql("phone");
    should(levelOfFile("test/config.test.js")).eql("other");
  });
  it("should count tests per ID and level and list IDs the catalogue does not know", function() {
    const counts = countTests([
      { fullTitle: "a [ART-02.E1] x", file: "test/model.article.test.js" },
      { fullTitle: "b [ART-02.E1] y", file: "test/routes.article.test.js" },
      { fullTitle: "c [ART-99] typo", file: "test/routes.article.test.js" }
    ]);
    const report = buildReport(new Map([["ART-02", "Write"], ["ART-02.E1", "old version"]]), counts);
    should(report.known).eql([
      { id: "ART-02", text: "Write", model: 0, router: 0, ui: 0, phone: 0, other: 0 },
      { id: "ART-02.E1", text: "old version", model: 1, router: 1, ui: 0, phone: 0, other: 0 }
    ]);
    should(report.unknown.map((row) => row.id)).eql(["ART-99"]);
  });
  it("should read quality scenarios with their numbered cases", function() {
    const catalogue = parseCatalogue([
      "### Q-REL-01 — The database fails during a request",
      "  - `Q-REL-01.2` — **Stimulus:** the database is back. **Response:** works again."
    ].join("\n"));
    should([...catalogue.keys()]).eql(["Q-REL-01", "Q-REL-01.2"]);
  });
  it("should count [tech] and building-block files as technical, UI tests never", function() {
    should(isTechnical({ fullTitle: "model/pgMap should build a query", file: "test/model.pgMap.test.js" })).be.true();
    should(isTechnical({ fullTitle: "model/article [tech] should copy", file: "test/model.article.test.js" })).be.true();
    should(isTechnical({ fullTitle: "model/article should copy", file: "test/model.article.test.js" })).be.false();
    should(isTechnical({ fullTitle: "uc [tech] should click", file: "test/uc.article/uc.article.test.js" })).be.false();
  });
  it("should sort tests into assigned, technical and untagged per level", function() {
    const result = sortByAssignment([
      { fullTitle: "a [ART-02] x", file: "test/model.article.test.js" },
      { fullTitle: "b [tech] y", file: "test/model.article.test.js" },
      { fullTitle: "c z", file: "test/model.article.test.js" },
      { fullTitle: "d [tech] click", file: "test/uc.article/uc.article.test.js" }
    ]);
    should(result.perLevel).eql({ model: { assigned: 1, tech: 1, untagged: 1 }, ui: { assigned: 0, tech: 0, untagged: 1 } });
    should(result.untagged.map((test) => test.fullTitle)).eql(["c z", "d [tech] click"]);
  });
  it("should find every ID that a test of the suite names in the catalogues", function() {
    this.timeout(60000);
    const report = buildReport(readCatalogues(), countTests(listTests()));
    should(report.unknown.map((row) => row.id)).eql([], "IDs named in tests but missing in docs/use-cases.md / docs/quality-scenarios.md");
  });
});
