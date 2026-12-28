



import should from "should";
import config from "../config.js";

import HttpStatus from "http-status-codes";

import nock from "nock";
import testutil from "./testutil.js";
import initialiseModules from "../util/initialise.js";
import userModule from "../model/user.js";
import navbarBlogs from "../model/navbarBlogs.js";
import mockdate from "mockdate";




const baseLink = "http://localhost:" + config.getServerPort() + config.htmlRoot();


describe("routes/index", function() {
  let client;





  before(async function () {
    await testutil.clearDB();
    await initialiseModules();
    testutil.startServerSync();
  });

  after(function (bddone) {
    nock.cleanAll();
    testutil.stopServer();
    mockdate.reset();
    bddone();
  });

  beforeEach(function(bddone) {
    config.initialise();
    mockdate.set(new Date("2016-05-25T20:00:00Z"));

    client = testutil.getWrappedAxiosClient();
    testutil.importData(
      {
        user: [{ OSMUser: "TestUser", access: "full", version: "1" },
          { OSMUser: "TestUserDenied", access: "denied" },
          { OSMUser: "Hallo", access: "full" }
        ],
        clear: true
      }, bddone);
  });
  afterEach(function(bddone) {
    return bddone();
  });

  it("[tech] should serve the logo of the Mattermost messages without login, outside /images/", async function() {
    const res = await client.get(baseLink + "/osmbc-images/osmbc_im_logo.png");
    should(res.status).eql(HttpStatus.OK);
    should(res.headers["content-type"]).startWith("image/png");
  });

  describe("session cookie", function() {
    function sessionCookie(response) {
      const name = config.getValue("SessionName");
      return (response.headers["set-cookie"] || []).find((c) => c.startsWith(name + "="));
    }
    it("should be SameSite=Lax and not Secure over plain http", async function () {
      const response = await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const cookie = sessionCookie(response);
      should.exist(cookie);
      cookie.should.match(/SameSite=Lax/i);
      cookie.should.not.match(/Secure/i);
    });
    it("should be Secure behind an https proxy", async function () {
      const response = await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" },
        { headers: { "X-Forwarded-Proto": "https" } });
      const cookie = sessionCookie(response);
      should.exist(cookie);
      cookie.should.match(/; Secure/i);
      cookie.should.match(/SameSite=Lax/i);
    });
  });

  describe("route GET /", function() {
    const url = baseLink + "/";
    it("should show home page", async function () {
      let body = await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      body = await client.get(url);
      body.data.should.containEql("<title>TESTBC</title>");
      body.data.should.containEql('<h2 class="d-none d-sm-block">Welcome to OSMBC</h2>');
      body.data.should.containEql("Full Access Index Page");
    });
    it("should show corrections, the change summary and the manage links", async function () {
      await testutil.importData({
        blog: [
          { name: "WN100", status: "edit", startDate: "2016-05-16T00:00:00Z", endDate: "2016-05-22T23:59:59Z" },
          {
            name: "WN99",
            status: "closed",
            corrections: [{ lang: "DE", reasons: [{ text: "Link wrong", user: "Hallo", timestamp: "2016-05-25T18:00:00Z" }], openedBy: "Hallo", openedAt: "2016-05-25T18:00:00Z" }]
          }
        ],
        change: [
          { blog: "WN100", table: "article", property: "markdownDE", user: "Hallo", timestamp: "2016-05-25T19:00:00Z" },
          { blog: "WN100", table: "article", property: "title", user: "Hallo", timestamp: "2016-05-25T19:30:00Z" },
          { blog: "WN100", table: "article", property: "markdownEN", user: "OSMCAL", timestamp: "2016-05-25T19:00:00Z" },
          { blog: "WN100", table: "article", property: "markdownEN", user: "Hallo", timestamp: "2016-05-25T10:00:00Z" }
        ]
      });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(url);
      body.data.should.containEql("id=\"corrections\"");
      body.data.should.containEql("WN99 DE");
      body.data.should.containEql("Link wrong (Hallo)");
      body.data.should.containEql("Editor activity, last 4 h");
      body.data.should.containEql("href=\"/changes/log?date=%3E2016-05-25T16%3A00%3A00.000Z&amp;table=article&amp;blog=WN100&amp;property=markdownDE\">1</a>");
      // WN99 has no change, but DE in correction
      body.data.should.containEql("aria-label=\"DE in correction\"");
      // EN only by OSMCAL or too old: no column
      body.data.should.not.containEql("<th class=\"text-center\">EN</th>");
      body.data.should.containEql("id=\"manageBlog_WN100\"");
      body.data.should.containEql("id=\"manageBlog_WN99\"");
      body.data.should.not.containEql("Last Changes");
    });
    it("should leave out empty cards", async function () {
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(url);
      body.data.should.not.containEql("id=\"corrections\"");
      body.data.should.not.containEql("Editor activity");
    });
    it("should deny denied access user",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserDenied",
        password: "TestUserDenied",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
    it("should show Guest Homepage",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserNonExisting",
        password: "TestUserNonExisting",
        expectedStatusCode: HttpStatus.OK,
        expectedMessage: "Your submissions"
      }));
  });
  describe("route GET / next automatic actions", function() {
    let originalGetValue = null;
    afterEach(function() {
      if (originalGetValue) config.getValue = originalGetValue;
      originalGetValue = null;
    });
    it("should show only the next automatic action with a link to the admin page", async function () {
      originalGetValue = config.getValue;
      config.getValue = function(key, subkey, options) {
        if (key === "Transition") {
          return {
            enabled: true,
            AutoEditMode: { enabled: true },
            AutoTranslate: { enabled: true, sourceLanguage: "EN", translateAt: { weekday: "THU", hour: 20 } },
            AutoLanguageClose: { enabled: true, languages: ["DE"], closeAt: { weekday: "SUN", hour: 12 } }
          };
        }
        return originalGetValue.call(config, key, subkey, options);
      };
      mockdate.set(new Date("2026-11-09T09:30:00Z"));
      await testutil.importData({
        blog: [{ name: "WN101", status: "edit", endDate: "2026-11-11T22:59:00.000Z" },
          { name: "WN102", status: "open", endDate: "2026-11-18T22:59:00.000Z" }]
      });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(baseLink + "/");
      body.data.should.containEql("Next Automatic Action");
      // only the earliest action of all rules: Auto Translate Thu, before Close Sun and Edit Wed
      body.data.should.containEql("Auto translate <strong>WN101</strong>");
      body.data.should.not.containEql("Close complete languages of");
      body.data.should.not.containEql("to edit");
      body.data.should.containEql("/osmbc/admin#upcomingActions");
    });
  });

  describe("route GET /osmbc/admin", function() {
    let originalGetValue = null;
    afterEach(function() {
      if (originalGetValue) config.getValue = originalGetValue;
      originalGetValue = null;
    });
    it("should preview Auto Review Start with its recheck", async function () {
      originalGetValue = config.getValue;
      config.getValue = function(key, subkey, options) {
        if (key === "Transition") {
          return {
            enabled: true,
            AutoEditMode: { enabled: false },
            AutoReviewStart: {
              enabled: true,
              languages: ["DE", "EN"],
              reviewStartAt: { weekday: "MON", hour: 9 },
              recheck: { everyMinutes: 60, until: "AutoLanguageClose" }
            },
            AutoLanguageClose: { enabled: true, languages: ["DE"], closeAt: { weekday: "MON", hour: 12 } },
            AutoBlogClose: { enabled: true }
          };
        }
        return originalGetValue.call(config, key, subkey, options);
      };
      mockdate.set(new Date("2026-11-09T09:30:00Z"));
      await testutil.importData({
        blog: [{ name: "WN101", status: "edit", endDate: "2026-11-08T22:59:00.000Z" }],
        article: [{ blog: "WN101", title: "a", markdownDE: "Text" }]
      });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(baseLink + "/osmbc/admin");
      body.data.should.containEql("Auto Review Start");
      body.data.should.containEql("start review: DE");
      body.data.should.containEql("waiting: EN (1 not written)");
      body.data.should.containEql("then every 60 min until");
      body.data.should.containEql("next check");
      // Auto Close without recheck: every sweep (default "*/1 * * * *") for one hour
      body.data.should.containEql("then every 1 min until");
      // only one blog, so none is older than the two kept open
      body.data.should.containEql("no blog in edit older than the 2 newest ones");

      // two newer blogs: WN101 becomes a candidate, DE has text and waits
      await testutil.importData({
        blog: [{ name: "WN102", status: "edit", endDate: "2026-11-15T22:59:00.000Z" },
          { name: "WN103", status: "edit", endDate: "2026-11-22T22:59:00.000Z" }]
      });
      const page = await client.get(baseLink + "/osmbc/admin");
      page.data.should.containEql("waiting for: DE");
      page.data.should.containEql("abandoned from");
    });
  });

  describe("route GET /osmbc.html", function() {
    it("should redirect to /", async function() {
      let body = await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      body = await client.get(baseLink + "/osmbc.html");
      should(body.status).eql(302);

      should(body.data).eql("Found. Redirecting to /");
    });
  });
  describe("route GET /osmbc", function() {
    it("should redirect to /", async function() {
      let body = await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      body = await client.get(baseLink + "/osmbc");

      should(body.status).eql(302);
      should(body.data).eql("Found. Redirecting to /");
    });
  });
  describe("route GET /changelog", function() {
    const url = baseLink + "/changelog";
    it("should show changelog of software", async function () {
      let body = await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      body = await client.get(url);
      body.data.should.containEql("<h1>Changelog</h1>");
      const user = await userModule.findById(1);
      should(user).eql({
        id: "1",
        OSMUser: "TestUser",
        access: "full",
        version: 2,
        lastAccess: "2016-05-25T20:00:00.000Z",
        lastChangeLogView: "T.V.S"
      });
    });
    it("should deny denied access user",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserDenied",
        password: "TestUserDenied",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
    it("should show changelog of software to guest",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserNonExisting",
        password: "TestUserNonExisting",
        expectedStatusCode: HttpStatus.OK,
        expectedMessage: "<h1>Changelog</h1>"
      }));
  });
  describe("route POST /languageset", function() {
    const url = baseLink + "/languageset";
    beforeEach(async function () {
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      await client.post(baseLink + "/language", { position: 0, lang: "ES" });
      await client.post(baseLink + "/language", { position: 1, lang: "FR" });
    });
    it("[USR-01] should save the languages as a set and apply it later", async function () {
      should((await client.post(url, { action: "save", set: "Romance" })).data).eql("OK");
      await client.post(baseLink + "/language", { position: 0, lang: "DE" });
      should((await client.post(url, { action: "set", set: "Romance" })).data).eql("OK");
      const user = await userModule.findById(1);
      should(user.langArray).eql(["ES", "FR"]);
      should(user.getActiveLanguageSet()).eql("Romance");
      should.not.exist(user.languageSet);
    });
    it("[USR-01] should answer refusals as plain text", async function () {
      let response = await client.post(url, { action: "save", set: "" });
      should(response.status).eql(HttpStatus.BAD_REQUEST);
      should(response.data).eql("A language set needs a name");
      response = await client.post(url, { action: "set", set: "missing" });
      should(response.status).eql(HttpStatus.NOT_FOUND);
      should(response.data).eql("Language set >missing< not found");
      response = await client.post(url, { action: "rename", set: "Romance" });
      should(response.status).eql(HttpStatus.BAD_REQUEST);
      should(response.data).eql("Unknown action");
    });
    it("[USR-01] should add all active languages and mark the fixed set", async function () {
      await testutil.importData({
        blog: [{ name: "WN1", status: "edit" }],
        article: [{ blog: "WN1", title: "t", markdownDE: "Text", markdownFR: "Texte" }]
      });
      navbarBlogs.invalidate();
      should((await client.post(url, { action: "all", set: "" })).data).eql("OK");
      const user = await userModule.findById(1);
      should(user.langArray).eql(["ES", "FR", "DE"]);
      const page = (await client.get(baseLink + "/")).data;
      should(page).match(/class="dropdown-item active" id="langsetAllActive"/);
      should(page).match(/id="activeLanguageSet"[^>]*>All active languages</);
    });
    it("[USR-01] should refuse all active languages without an open issue text", async function () {
      navbarBlogs.invalidate();
      const response = await client.post(url, { action: "all", set: "" });
      should(response.status).eql(HttpStatus.BAD_REQUEST);
      should(response.data).eql("No language is active in the open issues");
    });
    it("[USR-01] should delete a set", async function () {
      await client.post(url, { action: "save", set: "Romance" });
      should((await client.post(url, { action: "delete", set: "Romance" })).data).eql("OK");
      const user = await userModule.findById(1);
      should(user.getLanguageSets()).eql([]);
      should(user.langArray).eql(["ES", "FR"]);
    });
  });
  describe("route POST /language", function() {
    const url = baseLink + "/language";

    async function choose(position, lang) {
      return client.post(url, { position, lang }, { validateStatus: () => true });
    }
    async function languages() {
      return (await userModule.findById(1)).langArray;
    }

    it("[USR-01] should replace, add, swap and remove languages (full user)", async function () {
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      should((await choose(0, "ES")).data).eql("OK");
      should((await choose(1, "PT-PT")).data).eql("OK");
      should((await choose(2, "EN")).data).eql("OK");
      should(await languages()).eql(["ES", "PT-PT", "EN"]);
      await choose(0, "EN");
      should(await languages()).eql(["EN", "PT-PT", "ES"]);
      await choose(1, "none");
      should(await languages()).eql(["EN", "ES"]);
    });
    it("[USR-01.E1] should refuse an unknown language as plain text", async function () {
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      await choose(0, "ES");
      for (const lang of ["XX", "constructor"]) {
        const answer = await choose(0, lang);
        should(answer.status).eql(HttpStatus.BAD_REQUEST);
        should(answer.data).eql("Unknown language >" + lang + "<");
      }
      should(await languages()).eql(["ES"]);
    });
    it("[USR-01.E2] should refuse a position outside the list", async function () {
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      await choose(0, "ES");
      for (const position of [5, "x", undefined]) {
        should((await choose(position, "DE")).status).eql(HttpStatus.BAD_REQUEST);
        should((await choose(position, "none")).status).eql(HttpStatus.BAD_REQUEST);
      }
      should(await languages()).eql(["ES"]);
    });
    it("[USR-01.E3] should refuse guests, they write in their main language", async function () {
      await client.post(baseLink + "/login", { username: "TestUserNonExisting", password: "TestUserNonExisting" });
      should((await choose(0, "ES")).status).eql(HttpStatus.FORBIDDEN);
      const options = { validateStatus: () => true };
      should((await client.post(baseLink + "/mobilelanguage", { lang: "ES" }, options)).status).eql(HttpStatus.FORBIDDEN);
      should((await client.post(baseLink + "/languageset", { action: "save", set: "a" }, options)).status).eql(HttpStatus.FORBIDDEN);
      const user = await userModule.findOne({ OSMUser: "TestUserNonExisting" });
      should(user.langArray).be.undefined();
      should(user.mobileLang).be.undefined();
    });
    it("should deny denied access user",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserDenied",
        password: "TestUserDenied",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
  });
  describe("route POST /mobilelanguage", function() {
    it("[USR-06] should store the phone language and refuse an unknown one", async function () {
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      should((await client.post(baseLink + "/mobilelanguage", { lang: "FR" })).data).eql("OK");
      const answer = await client.post(baseLink + "/mobilelanguage", { lang: "XX" }, { validateStatus: () => true });
      should(answer.status).eql(HttpStatus.BAD_REQUEST);
      should((await userModule.findById(1)).mobileLang).eql("FR");
    });
  });
  describe("route POST /setuserconfig", function() {
    const url = baseLink + "/setuserconfig";
    const form = { view: "inbox", option: "showRead", value: "true" };
    it("should set options for a view (full user)", async function () {
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });

      const body = await client.post(url, form);
      should(body.data).eql("OK");
      const user = await userModule.findById(1);
      should(user).eql({
        id: "1",
        OSMUser: "TestUser",
        access: "full",
        version: 2,
        option: { inbox: { showRead: "true" } }
      });
    });
    for (const [what, wrongForm] of [
      ["an unknown view", { view: "v1", option: "showRead", value: "true" }],
      ["a reserved option name", { view: "inbox", option: "constructor", value: "true" }],
      ["a value that is no text", { view: "inbox", option: "showRead", value: true }]
    ]) {
      it("[BLOG-04] should refuse " + what + " and store nothing", async function () {
        await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });

        const answer = await client.post(url, wrongForm, { validateStatus: () => true });
        should(answer.status).eql(HttpStatus.BAD_REQUEST);
        const user = await userModule.findById(1);
        should(user.option).be.undefined();
      });
    }
    it("should throw an error on missing option",
      testutil.checkPostUrlWithUser({
        url: url,
        username: "TestUser",
        password: "TestUser",
        form: { view: "inbox", option: "showRead" },
        expectedStatusCode: HttpStatus.BAD_REQUEST,
        expectedMessage: '<h1 id="errorTitle">missing value in option</h1>'
      }));

    it("should throw an error on missing view",
      testutil.checkPostUrlWithUser({
        url: url,
        username: "TestUser",
        password: "TestUser",
        form: {},
        expectedStatusCode: HttpStatus.BAD_REQUEST,
        expectedMessage: '<h1 id="errorTitle">missing view in option</h1>'
      }));
    it("should throw an error on missing value",
      testutil.checkPostUrlWithUser({
        url: url,
        form: { view: "V1" },
        username: "TestUser",
        password: "TestUser",
        expectedStatusCode: HttpStatus.BAD_REQUEST,
        expectedMessage: '<h1 id="errorTitle">missing option in option</h1>'
      }));
    it("should deny denied access user",
      testutil.checkPostUrlWithUser({
        url: url,
        username: "TestUserDenied",
        password: "TestUserDenied",
        form: {},
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
    it("should set options for a view (guest user)", async function () {
      await client.post(baseLink + "/login", { username: "TestUserNonExisting", password: "TestUserNonExisting" });

      const body = await client.post(url, form);
      should(body.data).eql("OK");
      const user = await userModule.findById(4);
      should(user).eql({
        id: "4",
        OSMUser: "TestUserNonExisting",
        access: "guest",
        mdWeeklyAuthor: "anonymous",
        version: 2,
        option: { inbox: { showRead: "true" } }
      });
    });
  });
  describe("route GET /createblog", function() {
    const url = baseLink + "/createblog";
    it("should show changelog of software", async function () {
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });

      const body = await client.get(url);
      body.data.should.containEql("<h2>Create Blog Page</h2>");
      body.data.should.containEql('<form method="post" action="/blog/create">');
    });
    it("should deny denied access user",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserDenied",
        password: "TestUserDenied",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
    it("should deny non existing / guest user",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserNonExisting",
        password: "TestUserNonExisting",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserNonExisting< has not enough access rights"
      }));
  });
});

