// tools/use-case-coverage.mjs: business test coverage by the case IDs of
// docs/use-cases.md that tests name in their titles.
import should from "should";
import fs from "node:fs";
import path from "node:path";
import config from "../config.js";
import { parseCatalogue, idsInTitle, levelOfFile, countTests, buildReport, listTests } from "../tools/use-case-coverage.mjs";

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
  it("should find every ID that a test of the suite names in docs/use-cases.md", function() {
    this.timeout(60000);
    const catalogue = parseCatalogue(fs.readFileSync(path.join(config.getDirName(), "docs", "use-cases.md"), "utf8"));
    const report = buildReport(catalogue, countTests(listTests()));
    should(report.unknown.map((row) => row.id)).eql([], "IDs named in tests but missing in docs/use-cases.md");
  });
});
