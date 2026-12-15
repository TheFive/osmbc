

import should from "should";
import initialiseModules from "../util/initialise.js";
import testutil from "./testutil.js";

import helpRoutes from "../routes/help.js";



describe("routes/help", function() {
  before(async function() {
    await testutil.clearDB();
    await initialiseModules();
  });
  describe("getChangelog", function() {
    /* eslint-disable mocha/no-synchronous-tests */
    it("should render CHANGELOG.md", function() {
      const result = helpRoutes.getChangelog();
      should(result).startWith("<h1>Changelog</h1>\n");
    });
    /* eslint-enable mocha/no-synchronous-tests */
  });
});



