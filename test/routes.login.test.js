import net from "node:net";
import should from "should";
import nock from "nock";

import config from "../config.js";
import testutil from "./testutil.js";
import initialiseModules from "../util/initialise.js";
import db from "../model/db.js";
import blogModule from "../model/blog.js";
import userModule from "../model/user.js";
import { htaccessFile } from "../routes/auth.js";
import { returnPath } from "../routes/redirectBack.js";

const baseLink = "http://localhost:" + config.getServerPort() + config.htmlRoot();
const oauthLink = baseLink + "/auth/openstreetmap_oauth20";

function query(sql) {
  return new Promise((resolve, reject) => db.query(sql, (err, result) => err ? reject(err) : resolve(result.rows)));
}

describe("router/login", function() {
  this.timeout(10000);
  before(async function() {
    await testutil.clearDB();
    await initialiseModules();
    testutil.startServerSync();
  });
  after(function() {
    testutil.stopServer();
  });
  beforeEach(async function() {
    await new Promise((resolve, reject) => testutil.importData({
      clear: true,
      user: [{ OSMUser: "TestUser", access: "full", osmUserId: "1" }, { OSMUser: "OsmUser", access: "guest", osmUserId: "9" }],
      blog: [{ name: "WN1", status: "open" }]
    }, (err) => err ? reject(err) : resolve()));
    await query("delete from session");
    nock("https://www.openstreetmap.org").persist().post("/oauth2/token").reply(200, { access_token: "x", token_type: "bearer" });
    nock("https://api.openstreetmap.org").persist().get("/api/0.6/user/details").reply(200, '<osm><user display_name="OsmUser" id="9"/></osm>');
  });
  afterEach(function() {
    nock.cleanAll();
  });
  // the way to OSM and back; gives the answer to the way back
  async function loginWithOsm(client, changeState = (state) => state) {
    const start = await client.get(oauthLink);
    const state = new URL(start.headers.location).searchParams.get("state");
    should(state).be.a.String().and.not.be.empty();
    return client.get(oauthLink + "/callback?code=abc&state=" + encodeURIComponent(changeState(state)));
  }
  // HTTP clients and nock read "//host/…" as another server, a browser
  // sends it as a path when it follows a link "https://<osmbc>//host/…"
  function rawGet(path, cookie) {
    return new Promise((resolve, reject) => {
      let answer = "";
      const socket = net.connect(config.getServerPort(), "localhost", () => {
        socket.write("GET " + path + " HTTP/1.1\r\nHost: localhost\r\nCookie: " + cookie + "\r\nConnection: close\r\n\r\n");
      });
      socket.on("data", (data) => { answer += data; }).on("end", () => resolve(answer)).on("error", reject);
    });
  }
  async function ownProfile(client) {
    return (await client.get(baseLink + "/usert/self")).headers.location;
  }

  describe("with OpenStreetMap", function() {
    it("[GST-01] should log in and open the requested page", async function() {
      const client = testutil.getWrappedAxiosClient();
      await client.get(baseLink + "/article/create?x=1");
      should((await loginWithOsm(client)).headers.location).eql(config.htmlRoot() + "/article/create?x=1");
      should(await ownProfile(client)).eql(config.htmlRoot() + "/usert/2");
    });
    it("[GST-01.E1] should refuse an answer to a login this browser did not start", async function() {
      const client = testutil.getWrappedAxiosClient();
      const other = await testutil.getWrappedAxiosClient().get(oauthLink);
      const foreignState = new URL(other.headers.location).searchParams.get("state");
      for (const params of ["?code=abc", "?code=abc&state=" + foreignState]) {
        should((await client.get(oauthLink + "/callback" + params)).headers.location).eql(config.htmlRoot() + "/login");
        should(await ownProfile(client)).eql(config.htmlRoot() + "/login");
      }
      should((await loginWithOsm(client, (state) => state + "x")).headers.location).eql(config.htmlRoot() + "/login");
    });
    it("[GST-01.E1] should keep the login of a user who gets such an answer", async function() {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      await client.get(oauthLink + "/callback?code=abc");
      should(await ownProfile(client)).eql(config.htmlRoot() + "/usert/1");
    });
    it("[GST-01.E2] should not lead to another server after the login", async function() {
      const client = testutil.getWrappedAxiosClient();
      const first = await client.get(baseLink + "/article/create");
      const answer = await rawGet("//evil.example/login", first.headers["set-cookie"][0].split(";")[0]);
      should(answer).startWith("HTTP/1.1 302").and.containEql("Location: " + config.htmlRoot() + "/login");
      should((await loginWithOsm(client)).headers.location).eql(config.htmlRoot() + "/article/create");
    });
    it("[GST-01.E3] should open the start page if the session ended before a save", async function() {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/article/1/witholdvalues", { title: "x" });
      should((await loginWithOsm(client)).headers.location).eql(config.htmlRoot() + "/");
    });
  });
  it("[GST-01.E2] should remember only pages of this server", function() {
    const path = (originalUrl, method = "GET") => returnPath({ originalUrl, method });
    should(path("/article/1?tab=a//b")).eql("/article/1?tab=a//b");
    for (const url of ["//evil.example", "/\\evil.example", "https://evil.example/", "", "/" + "x".repeat(2000)]) should(path(url)).be.undefined();
    should(path("/article/1", "POST")).be.undefined();
  });

  describe("session", function() {
    async function sessions() {
      return query("select sess->'passport'->>'user' as user, extract(epoch from expire - now()) / 3600 as hours from session");
    }
    it("[Q-SEC-01.1] should keep a session without login for an hour only", async function() {
      const answer = await testutil.getWrappedAxiosClient().get(baseLink + "/blog/WN1");
      should(answer.headers["set-cookie"].join()).not.match(/expires/i);
      const [session] = await sessions();
      should(Number(session.hours)).be.within(0.9, 1.01);
    });
    it("[Q-SEC-01.2] should keep the session of a user for cookieMaxAge", async function() {
      const client = testutil.getWrappedAxiosClient();
      await loginWithOsm(client);
      const answer = await client.get(baseLink + "/usert/self");
      const days = (new Date(/expires=([^;]+)/i.exec(answer.headers["set-cookie"].join())[1]) - Date.now()) / 86400000;
      should(days).be.approximately(config.getValue("cookieMaxAge"), 1);
      const session = (await sessions()).find((s) => s.user === "OsmUser");
      should(Number(session.hours) / 24).be.approximately(config.getValue("cookieMaxAge"), 1);
    });
  });

  describe("password file", function() {
    it("[Q-SEC-02.1] should not start production with the password file of the tests", function() {
      should(() => htaccessFile({ enabled: true }, "production")).throw(/htaccess.file/);
      should(() => htaccessFile({ enabled: true, file: "./test/../test/test_pwd" }, "production")).throw(/htaccess.file/);
      should(htaccessFile({ enabled: true, file: "/etc/osmbc/passwd" }, "production")).eql("/etc/osmbc/passwd");
      should(htaccessFile({ enabled: true }, "development")).endWith("test_pwd");
    });
  });

  describe("links", function() {
    async function counts() {
      return (await query("select (select count(*)::int from blog) as blogs, (select count(*)::int from usert) as users"))[0];
    }
    it("[Q-SEC-03.1] should change nothing when a link is opened", async function() {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      for (const path of ["/blog/create", "/usert/create", "/usert/createApiKey"]) should((await client.get(baseLink + path)).status).eql(404);
      await client.get(baseLink + "/usert/1?becomeGuest=true");
      const user = await userModule.findById("1");
      should(user.access).eql("full");
      should.not.exist(user.apiKey);
      should(await counts()).eql({ blogs: 1, users: 2 });
      should.exist(await blogModule.findOne({ name: "WN1" }));
    });
  });

  it("[ADM-06] should show the name of a refused user as text", async function() {
    await query("update usert set data = data::jsonb || '{\"access\":\"denied\"}' where id = 1");
    const client = testutil.getWrappedAxiosClient();
    await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
    const answer = await client.get(baseLink + "/");
    should(answer.status).eql(403);
    should(answer.headers["content-type"]).startWith("text/plain");
  });
});
