// Quality scenarios Q-REL (docs/quality-scenarios.md) on the router level:
// what a user gets when the database fails during a request, and whether
// the server recovers when it is back.
import should from "should";
import sinon from "sinon";
import HttpStatus from "http-status-codes";
import config from "../config.js";
import db from "../model/db.js";
import initialiseModules from "../util/initialise.js";
import testutil from "./testutil.js";

const baseLink = "http://localhost:" + config.getServerPort() + config.htmlRoot();

// every query of the pool fails as if PostgreSQL were not running
function stopDatabase() {
  const refused = () => Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:5432"), { code: "ECONNREFUSED" });
  return sinon.stub(db.getPool(), "query").callsFake(function(...args) {
    const callback = args.find((a) => typeof a === "function");
    if (callback) return setImmediate(() => callback(refused()));
    return Promise.reject(refused());
  });
}

describe("[Q-REL-01] the database fails during a request", function() {
  this.timeout(this.timeout() * 5);
  before(async function() {
    await testutil.clearDB();
    await initialiseModules();
    testutil.startServerSync();
    await testutil.importData({ clear: true, blog: [{ name: "WN1", status: "open" }], user: [{ OSMUser: "TestUser", access: "full" }], article: [{ blog: "WN1", title: "Article" }] });
  });
  after(function() {
    testutil.stopServer();
  });
  afterEach(function() {
    sinon.restore();
  });
  async function loggedInClient() {
    const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
    await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
    return client;
  }
  it("[Q-REL-01.1] should answer a page request with an error page (500) while the database is down", async function() {
    const client = await loggedInClient();
    stopDatabase();
    const page = await client.get(baseLink + "/article/1");
    should(page.status).eql(HttpStatus.INTERNAL_SERVER_ERROR);
    // today the page shows the raw driver message (and, outside
    // production, the stack); the session is loaded first, so the hint
    // of db.query ("is database started ?") does not appear
    should(page.data).containEql("<h1 id=\"errorTitle\">connect ECONNREFUSED 127.0.0.1:5432</h1>");
  });
  it("[Q-REL-01.2] should serve the next request normally once the database is back, without a restart", async function() {
    const client = await loggedInClient();
    const stub = stopDatabase();
    should((await client.get(baseLink + "/article/1")).status).eql(HttpStatus.INTERNAL_SERVER_ERROR);
    stub.restore();
    const page = await client.get(baseLink + "/article/1");
    should(page.status).eql(HttpStatus.OK);
    should(page.data).containEql("Article");
  });
  it("[Q-REL-01.3] should end the process when an idle connection of the pool breaks", function() {
    // e.g. PostgreSQL restarted: the pool reports the broken idle client
    const exit = sinon.stub(process, "exit");
    sinon.stub(console, "error");
    db.getPool().emit("error", new Error("terminating connection due to administrator command"), {});
    should(exit.calledOnceWith(1)).be.true();
  });
});
