import should from "should";
import sinon from "sinon";
import config from "../config.js";
import initialiseModules from "../util/initialise.js";

import osmcalLoader from "../model/osmcalLoader.js";

import testutil from "./testutil.js";

const baseLink = "http://localhost:" + config.getServerPort() + config.htmlRoot();


describe("router/tool", function() {
  this.timeout(this.timeout() * 10);
  let stub;

  before(async function () {
    await testutil.clearDB();
    await initialiseModules();
    await new Promise((resolve, reject) => testutil.importData({ user: [{ OSMUser: "TestUser", access: "full" }] }, (err) => err ? reject(err) : resolve()));
    testutil.startServerSync();
  });
  after(function () {
    testutil.stopServer();
  });
  afterEach(function () {
    if (stub) stub.restore();
    stub = null;
  });

  async function getEventTable(missing) {
    stub = sinon.stub(osmcalLoader, "getEventCalendarCb").callsFake(function (lang, start, cb) {
      cb(null, { md: "|Where|What|\n|-|-|\n|Milano|Mapping|\n", missing: missing });
    });
    const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
    await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
    return client.post(baseLink + "/tool/getEventTable?lang=EN", { blogStartDate: "2026-11-26" }, { responseType: "text" });
  }

  describe("route POST /tool/getEventTable", function() {
    it("should send the calendar and a hint header when places are missing", async function () {
      const response = await getEventTable(["Field mapping"]);
      should(response.data).match(/Milano/);
      should(response.data).not.match(/Nominatim/);
      should(decodeURIComponent(response.headers["x-osmbc-calendar-hint"])).eql(
        "Calendar: town and flag missing for 1 event(s) (Field mapping), Nominatim did not answer (busy or not reachable). Regenerate the calendar later.");
    });
    it("should send no hint header when all places are known", async function () {
      const response = await getEventTable([]);
      should(response.data).match(/Milano/);
      should(response.headers["x-osmbc-calendar-hint"]).be.undefined();
    });
  });
});
