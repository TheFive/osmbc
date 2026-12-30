



import nock from "nock";
import should from "should";
import HttpStatus from "http-status-codes";

import config from "../config.js";
import initialiseModules from "../util/initialise.js";




import testutil from "../test/testutil.js";
import logModule from "../model/logModule.js";
import mockdate from "mockdate";

const baseLink = "http://localhost:" + config.getServerPort() + config.htmlRoot();



const changeid = "9"; // this has to be fix, as current test structure expects fix urls.


describe("routes/changes", function() {
  this.timeout(this.timeout() * 2);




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

  afterEach(function(bddone) {
    return bddone();
  });

  beforeEach(function (bddone) {
    // Clear DB Contents for each test
    mockdate.set(new Date("2016-05-25T20:00"));
    nock("https://missingmattermost.example.com/")
      .post(/\/services\/.*/)
      .times(999)
      .reply(200, "ok");
    testutil.importData(
      {
        blog: [{ name: "WN333", status: "edit" },
          { name: "secondblog", status: "edit", reviewCommentDE: [{ text: "first review", user: "TestUser" }] }],
        user: [{ OSMUser: "TestUser", access: "full" },
          { OSMUser: "TestUserDenied", access: "denied" },
          { OSMUser: "Hallo", access: "full" }
        ],
        change: [{
          oid: "321",
          blog: "WN333",
          user: "TestUser",
          table: "blog",
          property: "status",
          from: "open",
          to: "trash",
          timestamp: "2016-01-26T21:31:59.879Z"
        }],
        article: [
          { blog: "WN333", markdownDE: "* Dies ist ein kleiner Testartikel.", category: "Mapping" },
          { blog: "BLOG", title: "BLOG", markdownDE: "* Dies ist ein grosser Testartikel.", category: "Keine", commentList: [{ user: "Hallo", text: "comment" }] }],
        clear: true
      }, function(err) {
        if (err) bddone(err);
        logModule.find({ timestamp: "2016-01-26T21:31:59.879Z" }, function(err, log) {
          should.not.exist(err);
          should(changeid).eql(log[0].id);

          bddone();
        });
      });
  });
  describe("route GET /:change_id", function() {
    const url =  baseLink + "/changes/" + changeid;
    it("should display one change id", async function () {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(url);
      body.data.should.containEql("<td>2016-01-26T21:31:59.879Z (4 months ago)</td>");
      body.data.should.containEql("<td>WN333</td>");
      body.data.should.containEql("<td>TestUser</td>");
    });

    it("should deny denied access user",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserDenied",
        password: "TestUserDenied",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
    it("should deny non existing user",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserNonExisting",
        password: "TestUserNonExisting",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserNonExisting< has not enough access rights"
      }));
  });
  describe("route GET /log", function() {
    const url = baseLink + "/changes/log";
    it("should show list", async function () {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(url);
      body.data.should.containEql('<td><a href="/changes/2"><i class="fa fa-info-circle"></i></a></td>');
    });
    async function logWithDate(date) {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      return (await client.get(url + "?date=" + date)).data;
    }
    const changeLink = '<a href="/changes/' + changeid + '">';
    it("should filter by day, month and year as a time range", async function () {
      should(await logWithDate("2016-01-26")).containEql(changeLink);
      should(await logWithDate("2016-01")).containEql(changeLink);
      should(await logWithDate("2016")).containEql(changeLink);
    });
    it("should not show changes of another day, month or year", async function () {
      should(await logWithDate("2016-01-25")).not.containEql(changeLink);
      should(await logWithDate("2016-01-27")).not.containEql(changeLink);
      should(await logWithDate("2016-02")).not.containEql(changeLink);
      should(await logWithDate("2015")).not.containEql(changeLink);
    });
    it("should filter by time and IN() of fields", async function () {
      await testutil.importData({
        change: [
          { blog: "WN900", table: "article", property: "markdownDE", to: "text DE", timestamp: "2016-05-25T19:00:00.000Z" },
          { blog: "WN900", table: "blog", property: "reviewCommentDE", to: "review DE", timestamp: "2016-05-25T19:00:00.000Z" },
          { blog: "WN900", table: "article", property: "markdownEN", to: "text EN", timestamp: "2016-05-25T19:00:00.000Z" },
          { blog: "WN900", table: "article", property: "markdownDE", to: "old DE", timestamp: "2016-05-25T10:00:00.000Z" }
        ]
      });
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const query = "?date=" + encodeURIComponent(">2016-05-25T16:00:00.000Z") + "&blog=WN900&property=" +
        encodeURIComponent("IN(markdownDE,reviewCommentDE,closeDE,exportedDE,correctionDE)");
      const body = (await client.get(url + query)).data;
      should(body).containEql("text DE");
      should(body).containEql("review DE");
      should(body).not.containEql("text EN");
      should(body).not.containEql("old DE");
    });
    it("[ADM-05.E1] should show HTML in a changed text as text", async function () {
      await testutil.importData({
        change: [{ blog: "WN901", table: "blog", property: "reviewCommentDE", from: "old", to: "<img src=x onerror=alert(1)>", timestamp: "2016-05-25T19:00:00.000Z" }]
      });
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const list = (await client.get(url + "?blog=WN901")).data;
      should(list).containEql("&lt;img");
      should(list).not.containEql("<img src=x");

      const stored = await logModule.find({ blog: "WN901" });
      const single = (await client.get(baseLink + "/changes/" + stored[0].id)).data;
      should(single).containEql("&lt;img");
      should(single).not.containEql("<img src=x");
    });
    it("should keep the prefix match for other date texts", async function () {
      should(await logWithDate("2016-01-26T21")).containEql(changeLink);
      should(await logWithDate("2016-01-26T22")).not.containEql(changeLink);
    });

    it("should deny denied access user",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserDenied",
        password: "TestUserDenied",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
    it("should deny non existing user",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserNonExisting",
        password: "TestUserNonExisting",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserNonExisting< has not enough access rights"
      }));
  });
  describe("route GET /log with pages", function() {
    beforeEach(function(bddone) {
      const change = [];
      for (let i = 0; i < 300; i++) {
        change.push({ _oid: String(1000 + i), blog: "WN1", user: "Editor", table: "article", property: "title", from: "a", to: "b", timestamp: new Date(Date.UTC(2016, 0, 1, 0, i)).toISOString() });
      }
      testutil.importData({ user: [{ OSMUser: "TestUser", access: "full" }], change: change, clear: true }, bddone);
    });
    async function getPage(query) {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      return (await client.get(baseLink + "/changes/log" + query)).data;
    }
    const shownArticles = (body) => [...body.matchAll(/href="\/article\/(\d+)"/g)].map((m) => Number(m[1]));

    it("[ADM-05.2] should show the newest 150 changes and a link to older ones that keeps the filter", async function() {
      const body = await getPage("?user=Editor");
      const shown = shownArticles(body);
      should([shown.length, shown[0], shown[149]]).eql([150, 1299, 1150]);
      should(body).containEql("<span>Page 1</span>");
      should(body).containEql('id="nextPage" href="/changes/log?user=Editor&amp;page=2"');
      should(body).not.containEql('id="previousPage"');
    });
    it("[ADM-05.2] should offer no next page after the oldest change", async function() {
      const body = await getPage("?user=Editor&page=2");
      const shown = shownArticles(body);
      should([shown.length, shown[0], shown[149]]).eql([150, 1149, 1000]);
      should(body).not.containEql('id="nextPage"');
    });
    it("[ADM-05.2] should keep the way back for a page number that is too high", async function() {
      const body = await getPage("?user=Editor&page=99999999999999999999999");
      should(shownArticles(body)).eql([]);
      should(body).containEql('id="previousPage"');
    });
    it("[ADM-05] should filter again after a search with a date, starting at the first page", async function() {
      const body = await getPage("?date=2016&page=2");
      should(body).containEql('action="/changes/log"');
      should(body).not.containEql('name="page"');
    });
  });
});


