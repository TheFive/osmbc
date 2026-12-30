import should from "should";
import sinon from "sinon";

import config from "../config.js";
import testutil from "./testutil.js";
import initialiseModules from "../util/initialise.js";
import db from "../model/db.js";
import articleModule from "../model/article.js";
import configModule from "../model/config.js";
import userModule from "../model/user.js";

const baseLink = "http://localhost:" + config.getServerPort() + config.htmlRoot();

// requests no page of OSMBC sends; an exception in a database callback
// would end the test run here, as it would end the server
describe("router/robust input", function() {
  this.timeout(10000);
  before(async function() {
    await testutil.clearDB();
    await initialiseModules();
    testutil.startServerSync();
  });
  after(function() {
    testutil.stopServer();
  });
  beforeEach(function(bddone) {
    config.initialise();
    testutil.importData({
      clear: true,
      user: [{ OSMUser: "TestUser", access: "full", osmUserId: "1" }, { OSMUser: "User1", access: "guest", email: "old@example.org" }],
      blog: [{ name: "WN1", status: "open" }],
      article: [{ blog: "WN1", title: "Own submission", collection: "own", firstCollector: "User1" }]
    }, bddone);
  });
  afterEach(function() {
    sinon.restore();
  });
  async function login(name) {
    const client = testutil.getWrappedAxiosClient();
    await client.post(baseLink + "/login", { username: name, password: name });
    return client;
  }
  async function userByName(name) {
    return (await userModule.findExact("OSMUser", name))[0];
  }

  it("[Q-REL-04.1] should answer 500 for an unexpected error behind the session", async function() {
    const client = await login("TestUser");
    const log = sinon.stub(config.logger, "error");
    sinon.stub(articleModule, "findById").callsFake(() => db.query("select 1", () => { throw new Error("broken callback"); }));
    should((await client.get(baseLink + "/article/1")).status).eql(500);
    should(log.getCalls().some((call) => String(call.args[0]).startsWith("UNEXPECTED ERROR GET") && call.args[0].includes("/article/1 (TestUser)"))).be.true();
    articleModule.findById.restore();
    should((await client.get(baseLink + "/article/1")).status).eql(200);
  });
  it("[USR-02.E2] should answer 404 when a profile that does not exist is saved", async function() {
    for (const name of ["User1", "TestUser"]) {
      should((await (await login(name)).post(baseLink + "/usert/999999", { email: "a@example.org" })).status).eql(404);
    }
  });
  it("[USR-02.E3] should refuse a profile value of a wrong type", async function() {
    const client = await login("User1");
    const id = (await userByName("User1")).id;
    should((await client.post(baseLink + "/usert/" + id, "email=a%40example.org&email=b%40example.org")).status).eql(400);
    should((await client.post(baseLink + "/usert/" + id, { mailComment: [{ a: 1 }] })).status).eql(400);
    should((await userByName("User1")).email).eql("old@example.org");
  });
  it("[USR-08.E1] should refuse a validation code that is sent twice", async function() {
    const client = await login("User1");
    const id = (await userByName("User1")).id;
    should((await client.get(baseLink + "/usert/" + id + "?validation=a&validation=b")).status).eql(400);
  });
  it("[ADM-02.E1] should not change the name of a configuration", async function() {
    const client = await login("TestUser");
    await client.post(baseLink + "/config/votes", { name: "unknown", type: "yaml", yaml: "- name: pro" });
    should.exist(await configModule.getConfigObject("votes"));
    const votes = await configModule.getConfigObject("votes");
    should(votes.name).eql("votes");
    const err = await votes.setAndSave({ OSMUser: "TestUser" }, { version: votes.version, name: "unknown", yaml: "- name: pro" }).catch((e) => e);
    should(err.status).eql(400);
  });
  it("[BLOG-01] should treat a blog name that begins like a search operator as a name", async function() {
    const client = await login("TestUser");
    should((await client.get(baseLink + "/blog/INfoo")).status).eql(404);
    should((await client.post(baseLink + "/article/create", { blog: "INfoo", title: "A title", collection: "x" })).status).eql(400);
  });
  it("[ART-02.E13] should refuse an article value of a wrong type from a guest", async function() {
    const client = await login("User1");
    const answer = await client.post(baseLink + "/article/1/witholdvalues", { title: { a: 1 }, old_title: "Own submission" });
    should(answer.status).eql(400);
    should((await articleModule.findById("1")).title).eql("Own submission");
  });
  it("[ART-02.E14] should accept a form with the longest text", async function() {
    const client = await login("TestUser");
    const text = "ä".repeat(100000);
    const form = new URLSearchParams({ markdownDE: text, old_markdownDE: "" }).toString();
    should(form.length).be.above(500000);
    should((await client.post(baseLink + "/article/1/witholdvalues", form)).status).eql(302);
    should((await articleModule.findById("1")).markdownDE.length).eql(100000);
  });
  it("[ART-08.E9] should answer 400 for a comment without text", async function() {
    const client = await login("User1");
    should((await client.post(baseLink + "/article/1/addComment", {})).status).eql(400);
  });
  it("[Q-REL-05.1] should refuse a large body, except for the blog sync", async function() {
    const client = testutil.getWrappedAxiosClient();
    const large = { username: "x".repeat(1100000) };
    should((await client.post(baseLink + "/login", large)).status).eql(413);
    should((await client.post(baseLink + "/api/blogSync/WN1/apply", large)).status).not.eql(413);
    should((await client.post(baseLink + "/api/blogSync/WN1/apply", { a: "x".repeat(11000000) })).status).eql(413);
  });
});
