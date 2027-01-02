



import should from "should";
import nock from "nock";
import sinon from "sinon";
import axios from "axios";
import config from "../config.js";
import mockdate from "mockdate";
import HttpStatus from "http-status-codes";
import initialiseModules from "../util/initialise.js";

import { promisify } from "util";
import articleModule from "../model/article.js";
import configModule from "../model/config.js";
import blogModule from "../model/blog.js";
import logModule from "../model/logModule.js";
import translator from "../model/translator.js";

import articleRouter from "../routes/article.js";

import testutil from "./testutil.js";

const baseLink = "http://localhost:" + config.getServerPort() + config.htmlRoot();

const articleRouterForTestOnly = articleRouter.fortestonly;


describe("router/article", function() {
  this.timeout(this.timeout() * 10);
  const id = 2;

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

  beforeEach(function (bddone) {
    // Clear DB Contents for each test
    mockdate.set(new Date("2016-05-25T20:00:00Z"));
    nock("https://missingmattermost.example.com/")
      .post(/\/services\/.*/)
      .times(999)
      .reply(HttpStatus.OK, "ok");
    testutil.importData(
      {
        blog: [{ name: "BLOG", status: "edit" },
          { name: "secondblog", status: "edit" }],
        user: [{ OSMUser: "TestUser", access: "full" },
          { OSMUser: "TestUserDenied", access: "denied" },
          { OSMUser: "Hallo", access: "full" },
          { OSMUser: "UserWith3Lang", access: "full" },
          { OSMUser: "guestUser", access: "guest" },
          { OSMUser: "UserWith4Lang", access: "full" }
        ],
        article: [
          { blog: "BLOG", markdownDE: "* Dies ist ein kleiner Testartikel.", category: "Mapping", firstCollector: "TestUserNonExisting" },
          { blog: "BLOG", title: "BLOG", markdownDE: "* Dies ist ein grosser Testartikel.", category: "Keine", commentList: [{ user: "Hallo", text: "comment" }] },
          { blog: "BLOG", title: "BLOG", markdownDE: "* Dies ist ein grosser Testartikel.", category: "Keine", commentList: [{ user: "Hallo", text: "comment for @TestUserNonExisting" }] }],
        clear: true
      }, bddone);
  });
  afterEach(function(bddone) {
    sinon.restore();
    return bddone();
  });
  describe("routes/articleInternal", function() {
    const fixMarkdownLinks = articleRouterForTestOnly.fixMarkdownLinks;
    describe("fixMarkdownLinks", function() {
      it("should do not change without error", function(bddone) {
        should(fixMarkdownLinks("Simple Text")).eql("Simple Text");
        should(fixMarkdownLinks("Simple Text with a [link](links.links).")).eql("Simple Text with a [link](links.links).");
        bddone();
      });
      it("should fix missing leading space", function(bddone) {
        should(fixMarkdownLinks("Simple Text with a[link](links.links)")).eql("Simple Text with a [link](links.links)");
        bddone();
      });
      it("should fix missing ending space", function(bddone) {
        should(fixMarkdownLinks("Simple Text with a [link](links.links)written.")).eql("Simple Text with a [link](links.links) written.");
        bddone();
      });
      it("should fix a space in link", function(bddone) {
        should(fixMarkdownLinks("Simple Text with a [link] (links.links).")).eql("Simple Text with a [link](links.links).");
        bddone();
      });
    });
  });
  describe("route GET /article/:id", function() {
    const url = baseLink + "/article/" + id;
    it("should run with full access user", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(url);

      should(body.data).containEql('<option value=\"BLOG\" selected=\"selected\">BLOG (Edit)</option>');
    });
    it("should run with full access user and 3 lang", async function() {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "UserWith3Lang", password: "UserWith3Lang" });
      const body = await client.get(url);

      body.data.should.containEql('<option value=\"BLOG\" selected=\"selected\">BLOG (Edit)</option>');
    });
    it("should run with full access user and 4 lang", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "UserWith4Lang", password: "UserWith4Lang" });
      const body = await client.get(url);


      body.data.should.containEql('<option value=\"BLOG\" selected=\"selected\">BLOG (Edit)</option>');
    });
    it("should run with full access user and missing article", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(baseLink + "/article/999");



      should(body.status).eql(HttpStatus.NOT_FOUND);
      body.data.should.containEql("Article ID 999 does not exist");
    });
    it("should run with full access user and not numbered article ID", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(baseLink + "/article/walo");

      should(body.status).eql(HttpStatus.NOT_FOUND);
      body.data.should.eql("Check Article ID in Url, it is not a number (conversion error)");
    });
    it("should deny denied access user", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUserDenied", password: "TestUserDenied" });
      const body = await client.get(url);


      should(body.status).eql(HttpStatus.FORBIDDEN);
      body.data.should.containEql("OSM User >TestUserDenied< has no access rights");
    });
    it("should refuse a guest an article of someone else", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUserNonExisting", password: "TestUserNonExisting" });
      const body = await client.get(url);

      should(body.status).eql(HttpStatus.FORBIDDEN);
      body.data.should.containEql("This article is not allowed for guests");
    });
    it("should show a guest their own submission", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUserNonExisting", password: "TestUserNonExisting" });
      const body = await client.get(baseLink + "/article/1");


      should(body.status).eql(HttpStatus.OK);
      // guests see the blog, but get no blog or category selection
      body.data.should.containEql('id="guestBlog">BLOG<');
      body.data.should.not.containEql('id="categoryEN"');
    });
    it("[ART-23] should link the articles before and after it", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(url);

      should(body.status).eql(HttpStatus.OK);
      body.data.should.match(/id="previousArticle" href="[^"]*\/article\/1"/);
      body.data.should.match(/id="nextArticle" href="[^"]*\/article\/3"/);
      body.data.should.match(/id="articleBlog" href="[^"]*\/blog\/BLOG">BLOG<\/a>: 2 of 3/);
      // the bar shows the date, so the form has no row for it
      body.data.should.containEql('id="articleBlogDate"');
      body.data.should.not.containEql("Blog Date");
    });
    for (const blog of ["Future", "TBC", "Trash", "Guest", undefined]) {
      it(`[ART-01.E5] should link a page that exists for an article in ${blog || "no blog"}`, async function () {
        const article = await articleModule.createNewArticle({ blog, categoryEN: "-- no category yet --", title: "Somewhere else" });
        const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
        await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
        client.setCookie("osmbc_view", "mobile");
        const page = (await client.get(baseLink + "/article/" + article.id)).data;

        const links = [/id="articleBlog" href="([^"]*)"/.exec(page)[1]];
        // phones: the title of the menu bar leads to the blog too
        if (blog) links.push(/class="navbar-brand[^"]*text-truncate" href="([^"]*)"/.exec(page)[1]);
        for (const link of links) {
          const target = await client.get(new URL(link, baseLink).href);
          should(target.status).eql(HttpStatus.OK);
          should(target.data.includes("Somewhere else")).be.True();
        }
      });
    }
    it("[ART-23.E2] should not offer a guest the other articles", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUserNonExisting", password: "TestUserNonExisting" });
      const body = await client.get(baseLink + "/article/1");

      should(body.status).eql(HttpStatus.OK);
      body.data.should.not.containEql('id="articleNavigation"');
    });
    it("should deny for guest user for non self collected", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUserNonExisting", password: "TestUserNonExisting" });
      const body = await client.get(baseLink + "/article/2");

      should(body.status).eql(HttpStatus.FORBIDDEN);
      body.data.should.containEql("This article is not allowed for guests");
    });
    it("should allow for guest user invited by comment", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUserNonExisting", password: "TestUserNonExisting" });
      const body = await client.get(baseLink + "/article/3");


      body.data.should.containEql('id="guestBlog">BLOG<');
    });
  });


  describe("links used in other articles", function() {
    const link = "https://example.com/used-link";
    // what the page hands to the client script
    function clientReferences(html) {
      return JSON.parse(html.match(/var articleReferences = (\{.*\});/)[1]);
    }
    async function articlePage(user) {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: user, password: user });
      const body = await client.get(baseLink + "/article/1");
      should(body.status).eql(HttpStatus.OK);
      return body.data;
    }
    beforeEach(async function () {
      const other = { categoryEN: "Mapping", collection: link + " othercollection", markdownDE: "othertext" };
      await testutil.importData({
        blog: [{ name: "BLOG", status: "edit" }],
        user: [{ OSMUser: "TestUser", access: "full" }],
        article: [
          { blog: "BLOG", title: "Own", collection: link, firstCollector: "TestUserNonExisting" },
          { ...other, blog: "BLOG", title: "Closed title", commentList: [{ user: "Hallo", text: "othercomment" }] },
          { ...other, blog: "BLOG", title: "Open title", commentList: [{ user: "Hallo", text: "othercomment @TestUserNonExisting" }] },
          { ...other, blog: "Guest", title: "Waiting title", firstCollector: "Hallo" }],
        clear: true
      });
    });
    it("[ART-11.E5] should send only id, category and blog of the other articles to the script", async function () {
      const html = await articlePage("TestUser");

      html.should.not.match(/othertext|othercollection|othercomment/);
      html.should.containEql("3 other articles</a>");
      html.should.containEql('<a href="/article/2">Closed title</a>');
      const references = clientReferences(html);
      should(references.count).eql(3);
      references[link].sort((a, b) => a.id - b.id).map((r) => ({ ...r, id: Number(r.id) })).should.eql([
        { id: 2, blog: "BLOG", categoryEN: "Mapping" },
        { id: 3, blog: "BLOG", categoryEN: "Mapping" },
        { id: 4, blog: "Guest", categoryEN: "Mapping" }]);
    });
    it("[ART-11] should count an article sharing two links once", async function () {
      const secondLink = "https://example.com/second-link";
      await testutil.importData({
        blog: [{ name: "BLOG", status: "edit" }],
        user: [{ OSMUser: "TestUser", access: "full" }],
        article: [
          { blog: "BLOG", title: "Own", collection: link + " " + secondLink, categoryEN: "Mapping" },
          { blog: "BLOG", title: "Other", collection: link + " " + secondLink, categoryEN: "Mapping" }],
        clear: true
      });
      const html = await articlePage("TestUser");

      html.should.containEql("1 other article</a>");
      const references = clientReferences(html);
      should(references.count).eql(1);
      should(references[link].length).eql(1);
      should(references[secondLink].length).eql(1);
    });
    for (const [others, rest] of [[5, null], [6, "And 1 further article."], [7, "And 2 further articles."], [9, "And 4 further articles."]]) {
      it("[ART-11.E4] should list five of " + others + " articles" + (rest ? " and count the rest" : ""), async function () {
        const article = [{ blog: "BLOG", title: "Own", collection: link, categoryEN: "Mapping" }];
        for (let i = 1; i <= others; i++) article.push({ blog: "BLOG", title: "Other " + i, collection: link, categoryEN: "Mapping" });
        await testutil.importData({
          blog: [{ name: "BLOG", status: "edit" }],
          user: [{ OSMUser: "TestUser", access: "full" }],
          article: article,
          clear: true
        });
        const html = await articlePage("TestUser");

        should(html.match(/>Other \d<\/a>/g).length).eql(5);
        should(html.match(/And \d+ further articles?\./g)).eql(rest ? [rest] : null);
      });
    }
    it("[ART-11] should show no hint for a link used nowhere else", async function () {
      await articleModule.findById(1).then((article) => {
        article.collection = "https://example.com/new-link";
        return article.save();
      });
      const html = await articlePage("TestUser");

      html.should.not.containEql("duplicateWarning");
      html.should.not.containEql("Links used in other Post");
    });
    it("[ART-11.E6] [R-GUEST.12] should show a guest only title and state of articles not open to them", async function () {
      const html = await articlePage("TestUserNonExisting");

      html.should.not.match(/othertext|othercollection|othercomment/);
      html.should.containEql("3 other articles</a>");
      html.should.containEql("Closed title");
      const references = clientReferences(html);
      references[link].sort((a, b) => a.id - b.id).map((r) => ({ ...r, id: Number(r.id) })).should.eql([
        { id: 2, blog: "BLOG", categoryEN: "" },
        { id: 3, blog: "BLOG", categoryEN: "Mapping" },
        { id: 4, blog: "waiting for the editors", categoryEN: "" }]);
    });
  });

  describe("route GET /article/:id/votes", function() {
    const url = baseLink + "/article/" + id + "/votes";
    it("should run with full access user", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(url);

      const json = body.data;
      json["#voteButtons"].should.containEql('data-call="/article/2/setVote.unpublish"');
      json["#voteButtonsList"].should.containEql('<i class="fa-lg fa fa-thumbs-up">');
    });
    it("should deny denied access user",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserDenied",
        password: "TestUserDenied",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
    it("should refuse a guest (full users only)",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserNonExisting",
        password: "TestUserNonExisting",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserNonExisting< has not enough access rights"
      }));
  });
  describe("history on the article page", function() {
    it("[ART-16.E4] should show HTML typed by a guest as text, not run it", async function () {
      const evilTitle = "<img src=x onerror=alert('title')>";
      const guest = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await guest.post(baseLink + "/login", { username: "TestUserNonExisting", password: "TestUserNonExisting" });
      const saved = await guest.post(baseLink + "/article/1/witholdvalues", { title: evilTitle, old_title: "" });
      should(saved.status).eql(HttpStatus.OK);
      should((await articleModule.findById(1)).title).eql(evilTitle);

      const editor = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await editor.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const page = await editor.get(baseLink + "/article/1");
      should(page.status).eql(HttpStatus.OK);
      should(page.data).containEql('<span class="osmbc-inserted">&lt;img src=x onerror=alert(&#39;title&#39;)&gt;</span>');
      should(page.data).not.containEql("<img src=x");
    });
  });
  describe("guest access through a mention", function() {
    it("should allow a guest mentioned in a comment",
      testutil.checkUrlWithUser({
        url: baseLink + "/article/3",
        username: "TestUserNonExisting",
        password: "TestUserNonExisting",
        expectedStatusCode: HttpStatus.OK,
        expectedMessage: "<title>BLOG#3/BLOG</title>"
      }));
    it("should match the guest name literally, not as regex",
      testutil.checkUrlWithUser({
        url: baseLink + "/article/3",
        username: "TestUser.onExisting",
        password: "TestUser.onExisting",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "This article is not allowed for guests"
      }));
  });
  describe("guest pages (quick wins)", function() {
    async function guestClient() {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUserNonExisting", password: "TestUserNonExisting" });
      return client;
    }
    it("should list found articles for guests without blog links and texts", async function () {
      const client = await guestClient();
      const body = await client.get(baseLink + "/article/searchandcreate?search=Testartikel");

      should(body.status).eql(HttpStatus.OK);
      const found = body.data.match(/<div id="guestFound">[\s\S]*?<\/ul>/)[0];
      // own submission and the one with a mention are links, the other one is plain text
      found.should.containEql('href="/article/1"');
      found.should.containEql('href="/article/3"');
      found.should.not.containEql('href="/article/2"');
      found.should.not.containEql("/blog/");
      body.data.should.not.containEql("Dies ist ein grosser Testartikel");
    });
    it("should show no translation or language set menu to guests", async function () {
      const client = await guestClient();
      const body = await client.get(baseLink + "/article/1");

      should(body.status).eql(HttpStatus.OK);
      body.data.should.not.containEql('id="articleTranslateMenu"');
      body.data.should.not.containEql('id="langset_');
      body.data.should.containEql("userLanguages =  [\"EN\"];");
    });
    it("[USR-01.2] should link the phone header of guests to the start page and their language to the profile", async function () {
      const client = await guestClient();
      client.setCookie("osmbc_view", "mobile");
      const body = await client.get(baseLink + "/article/1");

      should(body.status).eql(HttpStatus.OK);
      body.data.should.containEql('id="guestLanguage"');
      body.data.should.not.containEql('id="mobileLangMenu"');
      body.data.should.not.containEql('href="/blog/BLOG"');
    });
    it("should link the phone header of editors to the blog", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      client.setCookie("osmbc_view", "mobile");
      const body = await client.get(baseLink + "/article/1");

      body.data.should.containEql('href="/blog/BLOG"');
    });
    it("should prefill the editor's comment on a guest submission with the guest", async function () {
      const article = await articleModule.createNewArticle({ blog: "Guest", title: "guest link", firstCollector: "SomeGuest" });
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(baseLink + "/article/" + article.id + "/commentArea");

      body.data["#commentArea"].should.containEql('data-prefill="@SomeGuest "');
      body.data["#commentArea"].should.match(/id="comment"[^>]*>@SomeGuest <\/textarea>/);
    });
    it("should not prefill the comment of an article in an issue", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(baseLink + "/article/1/commentArea");

      body.data["#commentArea"].should.containEql('data-prefill=""');
    });
  });
  describe("route GET /article/:id/commentArea", function() {
    const url = baseLink + "/article/" + id + "/commentArea";
    it("should run with full access user", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(url);

      const json = body.data;
      json["#commentArea"].should.containEql("Your comment is shared between all weekly teams.");
    });
    it("should deny denied access user",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserDenied",
        password: "TestUserDenied",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
    it("should refuse a guest an article that is not theirs",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserNonExisting",
        password: "TestUserNonExisting",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "This article is not allowed for guests"
      }));
  });
  describe("route POST /article/:id/markCommentRead", function() {
    const url = baseLink + "/article/" + id + "/markCommentRead?index=0";
    it("should run with full access user", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, {});


      body.data.should.containEql("Your comment is shared between all weekly teams.");
      const article = await articleModule.findById(2);
      should(article.commentRead.TestUser).eql(0);
    });
    it("should answer 400 for an index that is no number", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(baseLink + "/article/" + id + "/markCommentRead?index=abc", {});
      should(body.status).eql(HttpStatus.BAD_REQUEST);
      should((await articleModule.findById(2)).commentRead).be.undefined();
    });
    it("should change nothing on a GET (a link on another site)", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(url);
      should(body.status).eql(HttpStatus.NOT_FOUND);
      should((await articleModule.findById(2)).commentRead).be.undefined();
    });
  });
  describe("route POST /article/:id/:action.:vote", function() {
    const url = baseLink + "/article/" + id + "/setVote.pro";
    it("[ART-10] should run with full access user", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, {});
      should(body.data).equal("OK");
      const article = await articleModule.findById(2);
      should(article.votes).eql({ pro: ["TestUser"] });
    });
    it("[ART-10.E5] should answer 400 for a vote that is not configured", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(baseLink + "/article/" + id + "/setVote.invented", {});
      should(body.status).eql(HttpStatus.BAD_REQUEST);
      should((await articleModule.findById(2)).votes).be.undefined();
    });
    it("should change nothing on a GET (a link on another site)", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(url);
      should(body.status).eql(HttpStatus.NOT_FOUND);
      should((await articleModule.findById(2)).votes).be.undefined();
    });
    it("[ART-10.E2] should answer 400 for an unknown action", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(baseLink + "/article/" + id + "/deleteAll.tag", {});
      should(body.status).eql(HttpStatus.BAD_REQUEST);
      body.data.should.containEql("deleteAll is unknown");
    });

  });
  describe("route GET /article/:id/:votename", function() {
    const url = baseLink + "/article/" + id + "/pro";
    it("should run with full access user", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(url);

      const json = body.data;
      json["#vote_pro_2"].should.containEql('class="badge osmbc-vote-label osmbc-btn-not-voted"');
      json["#vote_pro_2"].should.containEql('data-call="/article/2/setVote.pro"');
    });
    it("should answer 404 for an unknown vote", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(baseLink + "/article/" + id + "/nosuchvote");
      should(body.status).eql(HttpStatus.NOT_FOUND);
    });

    it("should deny denied access user",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserDenied",
        password: "TestUserDenied",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
    it("should refuse a guest (full users only)",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserNonExisting",
        password: "TestUserNonExisting",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserNonExisting< has not enough access rights"
      }));
  });
  describe("route GET /list", function() {
    const url = baseLink + "/article/list";
    it("should run with full access user", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(url);

      body.data.should.containEql('<td><a href="/article/2">BLOG</a></td>');
    });
    it("should deny denied access user",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserDenied",
        password: "TestUserDenied",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
    it("should refuse a guest (full users only)",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserNonExisting",
        password: "TestUserNonExisting",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserNonExisting< has not enough access rights"
      }));
  });
  describe("route GET /list and /search with pages", function() {
    beforeEach(async function() {
      const article = [];
      for (let i = 100; i < 220; i++) {
        const text = (i % 2 === 0) ? { markdownDE: "Ein Text" } : {};
        article.push({ blog: "WN333", categoryEN: "Mapping", title: "Needle " + i, ...text });
      }
      article.push({ blog: "WN333", categoryEN: "Mapping", title: "Left out", markdownDE: "no translation" });
      article.push({ blog: "Trash", categoryEN: "Mapping", title: "Thrown away" });
      await promisify(testutil.importData)({ blog: [{ name: "WN333", status: "edit" }], article: article, user: [{ OSMUser: "TestUser", access: "full" }], clear: true });
    });
    async function getPage(path) {
      const client = testutil.getWrappedAxiosClient();
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      return (await client.get(baseLink + path)).data;
    }
    const shownTitles = (body) => [...body.matchAll(/<a href="\/article\/\d+">([^<]*)<\/a>/g)].map((m) => m[1]);

    it("[COL-04.1] should show 50 articles of a blog per page, by title", async function() {
      const body = await getPage("/article/list?blog=WN333&page=2");
      should(body).containEql("Page 2 of 3 (121 articles)");
      const titles = shownTitles(body);
      should(titles.length).eql(50);
      should(titles[0]).eql("Needle 149");
      should(body).containEql('id="nextPage" href="/article/list?blog=WN333&amp;page=3"');
    });
    it("[COL-04.2] should filter by the state of a text before it makes pages, with the number of the badge", async function() {
      const blog = await blogModule.findOne({ name: "WN333" });
      await promisify(blog.calculateStatus.bind(blog))();
      const body = await getPage("/article/list?blog=WN333&unwrittenLang=DE&page=2");
      should(body).containEql("Page 2 of 2 (" + blog.getUnEdited("DE") + " articles)");
      should(shownTitles(body)).eql(["Needle 201", "Needle 203", "Needle 205", "Needle 207", "Needle 209", "Needle 211", "Needle 213", "Needle 215", "Needle 217", "Needle 219"]);
      should(await getPage("/article/list?blog=WN333&writtenLang=DE")).containEql("Page 1 of 2 (" + blog.getWritten("DE") + " articles)");
    });
    it("[COL-04.1] should show no paging for a list that fits on one page", async function() {
      const body = await getPage("/article/list?blog=Trash");
      should(shownTitles(body)).eql(["Thrown away"]);
      should(body).not.containEql("Page 1");
    });
    it("[COL-02.1] should show 50 found articles per page, each on one page only", async function() {
      const pages = [];
      for (const page of [1, 2, 3]) pages.push(await getPage("/article/search?search=needle&page=" + page));
      should(pages[0]).containEql("Page 1 of 3 (120 articles)");
      should(pages[0]).not.containEql("Show all");
      should(pages[1]).containEql('id="nextPage" href="/article/search?search=needle&amp;page=3"');
      const titles = pages.flatMap(shownTitles);
      should(titles.length).eql(120);
      should(new Set(titles).size).eql(120);
    });
    it("[COL-01] should keep 15 hits and Show all on the collect page", async function() {
      const body = await getPage("/article/searchandcreate?search=needle");
      should(body).containEql("Displaying 15 of 120 results.");
      should(body).containEql("Show all");
      should(body).not.containEql('id="nextPage"');
    });
  });
  describe("route GET /create", function() {
    const url = baseLink + "/article/create";
    it("should run with full access user", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(url);

      body.data.should.containEql('<p class="osmbc-help-text" align="center">Please check your link for duplicates before you submit it.</p>');
    });
    it("should deny denied access user",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserDenied",
        password: "TestUserDenied",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
    it("should let a guest open the collect page",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserNonExisting",
        password: "TestUserNonExisting",
        expectedStatusCode: HttpStatus.OK,
        expectedMessage: "Search for your link first: maybe it was already submitted."
      }));
  });
  describe("route GET /searchandcreate", function() {
    const url = baseLink + "/article/searchandcreate?search=hallo";
    it("should run with full access user", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(url);

      body.data.should.containEql('<p class="osmbc-help-text" align="center">Please check your link for duplicates before you submit it.</p>');
      body.data.should.containEql('<textarea class="form-control" id="searchField" name="search" rows="1" data-fit-content enterkeyhint="search">hallo</textarea>');
      // nothing found: the title gets the focus, no duplicate hint
      body.data.should.match(/<textarea[^>]*id="title"[^>]*autofocus/);
      body.data.should.not.containEql('id="duplicateHint"');
    });
    it("should not focus the title and show a hint when duplicates are found (#987)", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(baseLink + "/article/searchandcreate?search=Testartikel");

      body.data.should.containEql('id="duplicateHint"');
      body.data.should.containEql("The search found 3 articles above. Please check that this is not a duplicate.");
      const titleTag = body.data.match(/<textarea[^>]*id="title"[^>]*>/)[0];
      titleTag.should.not.containEql("autofocus");
      titleTag.should.containEql('data-duplicates="3"');
    });
    it("[COL-01] should leave the title empty for a page without a title", async function () {
      nock("https://untitled.example.org").get("/page").reply(200, "<html><head></head><body><p>Some text</p></body></html>");
      const link = "https://untitled.example.org/page";
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(baseLink + "/article/searchandcreate?search=" + encodeURIComponent(link));

      should(body.data.match(/<textarea[^>]*id="title"[^>]*>([^<]*)</)[1]).eql("");
      should(body.data.match(/<textarea[^>]*name="collection"[^>]*>([^<]*)</)[1]).eql(link);
    });
    describe("with several links", function() {
      const first = "https://news.example.org/first";
      const pasted = first + "\r\nApp: https://app.example.org\r\nGeneral: https://www.openstreetmap.org";
      const linksUrl = baseLink + "/article/searchandcreate?search=" + encodeURIComponent(pasted);
      let titleRequest;

      async function login(name) {
        const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
        await client.post(baseLink + "/login", { username: name, password: name });
        return client;
      }
      const createArticle = (data) => articleModule.createNewArticle({ blog: "BLOG", categoryEN: "Mapping", ...data });

      beforeEach(function() {
        titleRequest = nock("https://news.example.org").get("/first").reply(200, "<html><head><title>First page</title></head></html>");
      });
      afterEach(function() {
        nock.removeInterceptor(titleRequest);
        nock.cleanAll();
      });

      it("[COL-01] should show a result per link and keep the pasted text for the collection", async function() {
        await createArticle({ title: "Known app", collection: "https://app.example.org" });
        const body = await (await login("TestUser")).get(linksUrl);
        should(body.status).eql(HttpStatus.OK);
        const list = body.data.match(/<ul[^>]*id="searchedLinks">[\s\S]*?<div class="row">/)[0];
        const states = [...list.matchAll(/<span class="osmbc-searched-link">([^<]*)<\/span><span[^>]*>([^<]*)</g)].map((m) => [m[1], m[2]]);
        should(states).eql([[first, "new"], ["https://app.example.org", "1 article"], ["https://www.openstreetmap.org", "not checked"]]);
        body.data.should.match(/<textarea[^>]*id="title"[^>]*>First page<\/textarea>/);
        should(body.data.match(/<textarea[^>]*name="collection"[^>]*>([^<]*)</)[1]).eql(pasted);
      });
      it("[COL-01] should count an article found by two links once and link to all hits", async function() {
        for (let i = 0; i < 16; i++) await createArticle({ title: "Both " + i, collection: first + " https://app.example.org" });
        const client = await login("TestUser");
        const body = await client.get(linksUrl);
        body.data.should.containEql("The search found 16 articles above.");
        body.data.should.containEql("Displaying 15 of 16 results.");
        body.data.should.containEql("11 more");
        // the link to all hits carries the whole text, also "#" and "&"
        const showAll = body.data.match(/<a href="([^"]*)">\s*Show all/)[1].replaceAll("&amp;", "&");
        should(new URL(showAll, baseLink).searchParams.get("search")).eql(pasted);
        const all = await client.get(new URL(showAll, baseLink).href);
        all.data.should.containEql("Displaying 16 of 16 results.");
        all.data.should.not.containEql("11 more");
      });
      it("should keep special characters of a link in Show all", async function() {
        const link = "https://special.example.org/?a=1&b=2#part";
        nock("https://special.example.org").get(/.*/).times(9).reply(200, "<title>Special</title>");
        for (let i = 0; i < 16; i++) await createArticle({ title: "Special " + i, collection: link });
        const body = await (await login("TestUser")).get(baseLink + "/article/searchandcreate?search=" + encodeURIComponent(link));
        const showAll = body.data.match(/<a href="([^"]*)">\s*Show all/)[1].replaceAll("&amp;", "&");
        should(new URL(showAll, baseLink).searchParams.get("search")).eql(link);
      });
      it("[GST-02] [R-GUEST.10] should show a guest titles and states, links only to open articles", async function() {
        await createArticle({ title: "Foreign article", collection: first, markdownEN: "Secret text" });
        await createArticle({ title: "Own article", collection: "https://app.example.org", firstCollector: "TestUserNonExisting" });
        await createArticle({ blog: "Guest", title: "Foreign submission", collection: first + " internal note" });
        const body = await (await login("TestUserNonExisting")).get(linksUrl);
        should(body.status).eql(HttpStatus.OK);
        const list = body.data.match(/<ul[^>]*id="searchedLinks">[\s\S]*?<div class="row">/)[0];
        list.should.containEql("<span>Foreign article</span>");
        list.should.containEql("<span>Foreign submission</span>");
        list.should.containEql("waiting for the editors");
        list.should.match(/<a href="\/article\/\d+">Own article<\/a>/);
        should(list.match(/href=/g).length).eql(1);
        for (const hidden of ["Secret text", "internal note", 'id="articleCounter"', "/blog/BLOG"]) body.data.should.not.containEql(hidden);
      });
      it("should refuse a search that is no text", async function() {
        const body = await (await login("TestUser")).get(baseLink + "/article/searchandcreate?search=a&search=b");
        should(body.status).eql(HttpStatus.BAD_REQUEST);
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
    it("should let a guest search before collecting",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserNonExisting",
        password: "TestUserNonExisting",
        expectedStatusCode: HttpStatus.OK,
        expectedMessage: "Search for your link first: maybe it was already submitted."
      }));
  });
  describe("route GET /search", function() {
    const url = baseLink + "/article/search?search=hallo";
    it("[COL-02] should search several links one by one, without a create form", async function() {
      await articleModule.createNewArticle({ blog: "BLOG", title: "Known app", collection: "https://app.example.org" });
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(baseLink + "/article/search?search=" + encodeURIComponent("https://app.example.org\nhttps://new.example.org"));
      should(body.status).eql(HttpStatus.OK);
      body.data.should.containEql('id="searchedLinks"');
      body.data.should.containEql("Displaying 1 of 1 results.");
      body.data.should.not.containEql('id="title"');
    });
    it("should run with full access user", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.get(url);

      body.data.should.containEql('<textarea class="form-control" id="searchField" name="search" rows="1" data-fit-content enterkeyhint="search">hallo</textarea>');
    });
    it("should deny denied access user",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserDenied",
        password: "TestUserDenied",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
    it("should refuse a guest (full users only)",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUserNonExisting",
        password: "TestUserNonExisting",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserNonExisting< has not enough access rights"
      }));
  });
  describe("route POST /create", function() {
    const url = baseLink + "/article/create";
    const params = {
      blog: "BLOG",
      collection: "COLLECTION",
      categoryEN: "Mapping",
      version: "1",
      title: "title",
      commentStatus: "close",
      unpublishReason: "old",
      unpublishReference: "unpublishReference"
    };
    it("should run with full access user", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, params);

      body.data.should.containEql("unpublishReference");
      const article = await articleModule.findById(4);
      delete article._blog;
      should(article).eql({
        id: "4",
        version: 2,
        commentStatus: "close",
        blog: "BLOG",
        collection: "COLLECTION",
        categoryEN: "Mapping",
        title: "title",
        unpublishReason: "old",
        unpublishReference: "unpublishReference",
        firstCollector: "TestUser"
      });
    });
    // what the collect page sends (views/collect.pug)
    const guestParams = {
      blog: "BLOG",
      categoryEN: "categoryEN",
      title: "title",
      collection: "COLLECTION"
    };
    it("should put a guest's article into the guest blog", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUserNonExisting", password: "TestUserNonExisting" });
      const body = await client.post(url, guestParams);


      body.data.should.containEql("Submitted, waiting for the editors");
      const article = await articleModule.findById(4);
      delete article._blog;
      // blog and category are left to the editor who accepts it
      should(article).eql({
        id: "4",
        version: 2,
        blog: "Guest",
        collection: "COLLECTION",
        categoryEN: "-- no category yet --",
        title: "title",
        firstCollector: "TestUserNonExisting"
      });
    });
    it("should refuse a guest's new article with fields only editors set", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUserNonExisting", password: "TestUserNonExisting" });
      for (const field of ["commentStatus", "unpublishReason", "unpublishReference", "predecessorId"]) {
        const body = await client.post(url, Object.assign({ [field]: "x" }, guestParams));
        should(body.status).eql(HttpStatus.FORBIDDEN);
      }
      const stored = await articleModule.find({ title: "title" });
      should(stored).eql([]);
    });
  });
  describe("route POST /:article_id", function() {
    const url = baseLink + "/article/2";
    const params = {
      title: "new title",
      version: 1,
      collection: "new collection"
    };
    it("should run with full access user", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, params);

      body.data.should.containEql("new collection");
      const article = await articleModule.findById(2);
      delete article._blog;
      should(article).eql({
        blog: "BLOG",
        category: "Keine",
        collection: "new collection",
        commentList: [
          {
            text: "comment",
            user: "Hallo"
          }
        ],
        id: "2",
        markdownDE: "* Dies ist ein grosser Testartikel.",
        title: "new title",
        version: 2
      });
    });
  });
  describe("route GET /article/readability", function() {
    const url = baseLink + "/article/readability";
    async function login(user) {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: user, password: user });
      return client;
    }
    it("should answer without a link", async function () {
      const client = await login("TestUser");
      const body = await client.get(url);
      should(body.data).eql("No Link Found");
    });
    it("should give the article with its HTML sanitized", async function () {
      nock("https://news.example.org").get("/story").reply(200,
        "<html><head><title>Story</title></head><body><article><h1>Story</h1>" +
        "<p>" + "OpenStreetMap is a map of the world, made by volunteers. ".repeat(20) + "</p>" +
        "<p><img src=\"x.png\" onerror=\"alert(1)\">" + "More text about mapping. ".repeat(20) + "</p>" +
        "</article></body></html>", { "Content-Type": "text/html; charset=utf-8" });
      const client = await login("TestUser");
      const body = await client.get(url + "?link=" + encodeURIComponent("https://news.example.org/story"));
      should(body.data.title).eql("Story");
      should(body.data.content).containEql("OpenStreetMap is a map of the world");
      should(body.data.content).not.containEql("onerror");
    });
    it("[Q-SEC-05.5] should not let a page bring attributes OSMBC's own scripts react to", async function () {
      const text = "OpenStreetMap is a map of the world, made by volunteers. ".repeat(20);
      nock("https://news.example.org").get("/attributes").reply(200,
        "<html><head><title>Story</title></head><body><article><h1>Story</h1>" +
        `<p id="commentArea" class="insertLink" style="position:fixed" data-call="/usert/x" data-redraw="/y" aria-label="z">${text}</p>` +
        `<p><a href="https://example.org/a" name="b" data-submit="#f" title="t">link</a> ${text}</p>` +
        "</article></body></html>", { "Content-Type": "text/html; charset=utf-8" });
      const client = await login("TestUser");
      const body = await client.get(url + "?link=" + encodeURIComponent("https://news.example.org/attributes"));
      should(body.data).have.only.keys("title", "content", "textContent");
      should(body.data.content).containEql("<a href=\"https://example.org/a\" title=\"t\">link</a>");
      should(body.data.content).not.match(/\s(id|class|name|style|data-[a-z]+|aria-[a-z]+)=/);
    });
    it("should say so when the page has no readable text", async function () {
      nock("https://empty.example.org").get("/").reply(200, "<html><body></body></html>");
      const client = await login("TestUser");
      const body = await client.get(url + "?link=" + encodeURIComponent("https://empty.example.org/"));
      should(body.data).eql("Readability Failed for https://empty.example.org/");
    });
    it("should not be open for guests", async function () {
      // GuestUser is not in the database, the first login creates a guest
      const client = await login("GuestUser");
      const body = await client.get(url + "?link=" + encodeURIComponent("https://news.example.org/story"));
      should(body.status).eql(HttpStatus.FORBIDDEN);
      should(body.data).containEql("has not enough access rights");
    });
  });
  describe("route POST /:article_id/notranslation", function() {
    const url = baseLink + "/article/2/notranslation";
    async function loggedInClient() {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      return client;
    }
    it("[ART-07] should set the empty shown languages to no translation", async function () {
      const client = await loggedInClient();
      const body = await client.post(url, { language: JSON.stringify(["DE", "EN", "ES"]) });
      should(body.status).eql(HttpStatus.OK);
      const article = await articleModule.findById(2);
      should(article.markdownDE).eql("* Dies ist ein grosser Testartikel.");
      should(article.markdownEN).eql("no translation");
      should(article.markdownES).eql("no translation");
      should(article.markdownPT).be.undefined();
    });
    it("[ART-07.E6] should answer 400 for a language list that is not JSON", async function () {
      const client = await loggedInClient();
      const body = await client.post(url, { language: "DE,EN" });
      should(body.status).eql(HttpStatus.BAD_REQUEST);
      should((await articleModule.findById(2)).version).eql(1);
    });
    it("[ART-07.E6] should answer 400 for an unknown language", async function () {
      const client = await loggedInClient();
      const body = await client.post(url, { language: JSON.stringify(["EN", "XX"]) });
      should(body.status).eql(HttpStatus.BAD_REQUEST);
      should((await articleModule.findById(2)).markdownEN).be.undefined();
    });
    it("[ART-07.E8] should answer 400 when no language has a text yet", async function () {
      const empty = await articleModule.createNewArticle({ blog: "BLOG", title: "not written yet", category: "Keine" });
      const client = await loggedInClient();
      const body = await client.post(baseLink + "/article/" + empty.id + "/notranslation", { language: JSON.stringify(["DE", "EN"]) });
      should(body.status).eql(HttpStatus.BAD_REQUEST);
      body.data.should.containEql("No language has a text yet.");
      should((await articleModule.findById(empty.id)).markdownEN).be.undefined();
    });
    it("[ART-07, ART-07.E8] should offer the button only when some language has a text", async function () {
      const empty = await articleModule.createNewArticle({ blog: "BLOG", title: "not written yet", category: "Keine" });
      // the page shows the languages used in open issues: an EN text makes
      // EN shown, so article 2 (only DE written) has an empty language
      await articleModule.createNewArticle({ blog: "BLOG", title: "english", category: "Keine", markdownEN: "text" });
      const client = await loggedInClient();
      const withText = await client.get(baseLink + "/article/2");
      withText.data.should.containEql('id="noTranslationButton"');
      const withoutText = await client.get(baseLink + "/article/" + empty.id);
      should(withoutText.status).eql(HttpStatus.OK);
      withoutText.data.should.not.containEql('id="noTranslationButton"');
    });
  });
  describe("route POST /:article_id/witholdvalues", function() {
    const url = baseLink + "/article/2/witholdvalues";
    const params = {
      title: "new title2",
      old_title: "BLOG",
      collection: "new collection",
      old_collection: ""
    };
    it("should run with full access user", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, params);

      body.data.should.containEql("BLOG");
      const article = await articleModule.findById(2);
      delete article._blog;
      should(article).eql({
        blog: "BLOG",
        category: "Keine",
        collection: "new collection",
        commentList: [
          {
            text: "comment",
            user: "Hallo"
          }
        ],
        id: "2",
        markdownDE: "* Dies ist ein grosser Testartikel.",
        title: "new title2",
        version: 2
      });
    });
    it("should fail with wrong old Values", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, { title: "new title", old_title: "old title" });


      should(body.status).eql(HttpStatus.CONFLICT);
      body.data.should.containEql("The title was changed in the meantime");

      // check, that object is not changed
      const article = await articleModule.findById(2);

      delete article._blog;
      should(article).eql({
        blog: "BLOG",
        category: "Keine",
        commentList: [
          {
            text: "comment",
            user: "Hallo"
          }
        ],
        id: "2",
        markdownDE: "* Dies ist ein grosser Testartikel.",
        title: "BLOG",
        version: 1
      });
    });
    it("should save the comment with the article (#914)", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, Object.assign({ addComment: "new comment" }, params));
      should(body.status).eql(HttpStatus.OK);
      const article = await articleModule.findById(2);
      should(article.title).eql("new title2");
      should(article.version).eql(2);
      should(article.commentList.map((c) => c.text)).eql(["comment", "new comment"]);
    });
    it("should save the comment of a guest mentioned in a comment", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUserNonExisting", password: "TestUserNonExisting" });
      const body = await client.post(baseLink + "/article/3/witholdvalues", { addComment: "my answer" });
      should(body.status).eql(HttpStatus.OK);
      const article = await articleModule.findById(3);
      should(article.commentList.map((c) => c.text)).eql(["comment for @TestUserNonExisting", "my answer"]);
    });
    it("should keep no comment when the save fails (#914)", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, { categoryEN: "--unpublished--", old_categoryEN: "", addComment: "new comment" });
      should(body.status).eql(HttpStatus.BAD_REQUEST);
      body.data.should.containEql("Missing reason for unpublishing article.");
      const article = await articleModule.findById(2);
      should(article.commentList.map((c) => c.text)).eql(["comment"]);
      should(article.version).eql(1);
    });
  });
  describe("feature image check on save (#1145)", function() {
    let pictureId;
    const validMd = "![lead](/wp-content/ok.jpg =800x500) Caption";
    beforeEach(async function () {
      const article = await articleModule.createNewArticle({ blog: "BLOG", categoryEN: "Picture", markdownDE: validMd });
      pictureId = article.id;
    });
    afterEach(function() {
      nock.cleanAll();
    });
    async function login() {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      return client;
    }
    it("should reject an absolute feature image (witholdvalues)", async function () {
      const client = await login();
      const body = await client.post(baseLink + "/article/" + pictureId + "/witholdvalues", {
        markdownDE: "![lead](https://example.com/a.jpg) Caption",
        old_markdownDE: validMd
      });
      should(body.status).eql(HttpStatus.BAD_REQUEST);
      body.data.should.containEql("must be a relative path starting with /");
      const article = await articleModule.findById(pictureId);
      should(article.markdownDE).eql(validMd);
    });
    it("should reject a missing feature image (setMarkdown)", async function () {
      const sitecall = nock("https://featureimage.site")
        .head("/wp-content/missing.jpg")
        .reply(404, "Not Found");
      const client = await login();
      const body = await client.post(baseLink + "/article/" + pictureId + "/setMarkdown/DE", {
        markdown: "![lead](/wp-content/missing.jpg) Caption",
        oldMarkdown: validMd
      });
      should(body.status).eql(HttpStatus.BAD_REQUEST);
      body.data.should.containEql("does not exist (404)");
      should(sitecall.isDone()).be.true();
      const article = await articleModule.findById(pictureId);
      should(article.markdownDE).eql(validMd);
    });
    it("should save an existing feature image", async function () {
      const sitecall = nock("https://featureimage.site")
        .head("/wp-content/new.jpg")
        .reply(200, "OK");
      const client = await login();
      const newMd = "![lead](/wp-content/new.jpg) New Caption";
      const body = await client.post(baseLink + "/article/" + pictureId + "/witholdvalues", {
        markdownDE: newMd,
        old_markdownDE: validMd
      });
      should(body.status).eql(HttpStatus.OK);
      should(sitecall.isDone()).be.true();
      const article = await articleModule.findById(pictureId);
      should(article.markdownDE).eql(newMd);
    });
    it("should check all languages when the category becomes Picture", async function () {
      const client = await login();
      const body = await client.post(baseLink + "/article/2/witholdvalues", {
        categoryEN: "Picture",
        old_categoryEN: ""
      });
      should(body.status).eql(HttpStatus.BAD_REQUEST);
      body.data.should.containEql("DE: Picture article needs a feature image");
      const article = await articleModule.findById(2);
      should(article.categoryEN).be.undefined();
    });
    it("should not check articles of other categories", async function () {
      const client = await login();
      const body = await client.post(baseLink + "/article/2/setMarkdown/DE", {
        markdown: "![image](https://example.com/a.jpg) Text",
        oldMarkdown: "* Dies ist ein grosser Testartikel."
      });
      should(body.status).eql(HttpStatus.OK);
      const article = await articleModule.findById(2);
      should(article.markdownDE).eql("![image](https://example.com/a.jpg) Text");
    });
    it("should answer the editor's pre check", async function () {
      const client = await login();
      const body = await client.post(baseLink + "/article/checkfeatureimage", {
        markdown: "![lead](https://example.com/a.jpg) Caption"
      });
      should(body.status).eql(HttpStatus.OK);
      should(body.data).eql({ result: "Feature image \"https://example.com/a.jpg\" must be a relative path starting with /" });
    });
  });
  describe("route POST /:article_id/setMarkdown/:lang", function() {
    const url = baseLink + "/article/2/setMarkdown/DE";
    const params = {
      markdown: "new Content",
      oldMarkdown: "* Dies ist ein grosser Testartikel."
    };
    it("[ART-02.E12] should refuse a text for an unknown language with 400", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(baseLink + "/article/2/setMarkdown/XX", { markdown: "text", oldMarkdown: "" });
      should(body.status).eql(HttpStatus.BAD_REQUEST);
      should(body.data).containEql("Unknown language &gt;XX&lt;");
      should((await articleModule.findById(2)).markdownXX).be.undefined();
    });
    it("should report the state of the saved text to inline editors", async function () {
      // the text was translated automatically, so the blog views ask for a review
      const article = await articleModule.findById(2);
      await new Promise((resolve, reject) => article.setAndSave({ OSMUser: "deeplPro API Call" },
        { markdownDE: "Maschine", old: { markdownDE: article.markdownDE } },
        (err) => err ? reject(err) : resolve()));
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const xhr = { headers: { "X-Requested-With": "XMLHttpRequest" } };

      // saving without a change keeps it an automated translation
      let body = await client.post(url, { markdown: "Maschine", oldMarkdown: "Maschine" }, xhr);
      should(body.data).eql({ markdown: "Maschine", state: "automated" });

      // a text changed by a user is reviewed (later timestamp: the newest author counts)
      mockdate.set(new Date("2016-05-25T20:01:00Z"));
      body = await client.post(url, { markdown: "Mensch", oldMarkdown: "Maschine" }, xhr);
      should(body.data).eql({ markdown: "Mensch", state: "formulated" });

      mockdate.set(new Date("2016-05-25T20:02:00Z"));
      body = await client.post(url, { markdown: "no translation", oldMarkdown: "Mensch" }, xhr);
      should(body.data).eql({ markdown: "no translation", state: "noTranslation" });
    });
    it("[BLOG-02] should answer inline editors with the text as stored, so the next save fits (#717)", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const xhr = { headers: { "X-Requested-With": "XMLHttpRequest" } };
      let body = await client.post(url, { markdown: "Ein Satz ", oldMarkdown: params.oldMarkdown }, xhr);
      should(body.data.markdown).eql("Ein Satz");
      body = await client.post(url, { markdown: "Ein Satz mehr", oldMarkdown: body.data.markdown }, xhr);
      should(body.status).eql(HttpStatus.OK);
      should((await articleModule.findById(2)).markdownDE).eql("Ein Satz mehr");
    });
    it("should run with full access user", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, params);


      // ..setMarkdown/DE is redirecting to caller page, that is
      // /osmbc in this case
      body.data.should.containEql("OSMBC");
      const article = await articleModule.findById(2);

      delete article._blog;
      should(article).eql({
        blog: "BLOG",
        category: "Keine",
        commentList: [
          {
            text: "comment",
            user: "Hallo"
          }
        ],
        id: "2",
        markdownDE: "new Content",
        title: "BLOG",
        version: 2
      });
    });
    it("should fail with wrong old Values", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, { markdown: "new", oldMarkdown: "old" });


      // there should be an error, as old title is not the correct one
      should(body.status).eql(HttpStatus.CONFLICT);
      body.data.should.containEql("The DE text was changed in the meantime");

      // check, that object is not changed
      const article = await articleModule.findById(2);

      delete article._blog;
      should(article).eql({
        blog: "BLOG",
        category: "Keine",
        commentList: [
          {
            text: "comment",
            user: "Hallo"
          }
        ],
        id: "2",
        markdownDE: "* Dies ist ein grosser Testartikel.",
        title: "BLOG",
        version: 1
      });
    });
  });
  describe("route POST /:article_id/setMarkdown/:lang in the background", function() {
    it("[BLOG-02] should answer a conflict with the saved text and who wrote it", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const article = await articleModule.findById(2);
      await new Promise((resolve, reject) => article.setAndSave({ OSMUser: "other" },
        { markdownDE: "von other", old: { markdownDE: article.markdownDE } }, (err) => err ? reject(err) : resolve()));
      const body = await client.post(baseLink + "/article/2/setMarkdown/DE", { markdown: "meins", oldMarkdown: "alt" },
        { headers: { "X-Requested-With": "XMLHttpRequest" } });

      should(body.status).eql(HttpStatus.CONFLICT);
      should(body.data).containEql({
        message: "Field markdownDE already changed in DB",
        saved: "von other",
        state: "formulated",
        changedBy: "other",
        byUser: false,
        byTranslator: false
      });
      should((await articleModule.findById(2)).markdownDE).eql("von other");
    });
  });
  describe("route POST /:article_id/reviewChange/:lang", function() {
    const url = baseLink + "/article/2/reviewChange/DE";
    const params = {
      markdown: "* Dies ist ein grosser Testartikel."
    };
    it("should run with full access user", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, params);


      // ..setMarkdown/DE is redirecting to caller page, that is
      // /osmbc in this case
      body.data.should.containEql("<!-- Full Access Index Page-->");
      const article = await articleModule.findById(2);

      delete article._blog;
      should(article).eql({
        blog: "BLOG",
        category: "Keine",
        commentList: [
          {
            text: "comment",
            user: "Hallo"
          }
        ],
        id: "2",
        markdownDE: "* Dies ist ein grosser Testartikel.",
        title: "BLOG",
        version: 1
      });

      const result = await logModule.find({ table: "article" });
      should(result[1]).eql({
        oid: "2",
        blog: "BLOG",
        user: "TestUser",
        table: "article",
        property: "action",
        to: "Review Change of markdownDE",
        timestamp: "2016-05-25T20:00:00.000Z",
        id: "10"
      });
    });
    it("should fail with wrong old Values", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, { markdown: "simulate different earlier Value in Form" });

      // there should be an error, as old title is not the correct one
      should(body.status).eql(HttpStatus.CONFLICT);
      body.data.should.containEql("The DE text was changed in the meantime");

      // check, that object is not changed
      const article = await articleModule.findById(2);

      delete article._blog;
      should(article).eql({
        blog: "BLOG",
        category: "Keine",
        commentList: [
          {
            text: "comment",
            user: "Hallo"
          }
        ],
        id: "2",
        markdownDE: "* Dies ist ein grosser Testartikel.",
        title: "BLOG",
        version: 1
      });
    });
    it("should accept a multi-line text sent with browser line breaks (#1177)", async function () {
      const article = await articleModule.findById(2);
      await new Promise((resolve, reject) => article.setAndSave({ OSMUser: "TestUser" },
        { markdownDE: "* Line one\n\nLine two", old: { markdownDE: article.markdownDE } },
        (err) => err ? reject(err) : resolve()));
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      // browsers submit textarea line breaks as \r\n
      const body = await client.post(url, { markdown: "* Line one\r\n\r\nLine two" });

      should(body.status).eql(HttpStatus.OK);
      body.data.should.containEql("<!-- Full Access Index Page-->");
      const result = await articleModule.findById(2);
      should(result.markdownDE).eql("* Line one\n\nLine two");
    });
    it("[ART-20.E3] should explain a real conflict on the conflict page", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, { markdown: "text changed by someone else meanwhile" });

      should(body.status).eql(HttpStatus.CONFLICT);
      body.data.should.containEql("The DE text was changed in the meantime");
    });
  });
  describe("route POST /:article_id/addComment/", function() {
    const url = baseLink + "/article/2/addComment";
    const params = {
      comment: "This comment will be added."
    };
    it("should run with full access user", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, params);

      body.data.should.containEql("This comment will be added.");
      const article = await articleModule.findById(2);

      delete article._blog;
      should(article).eql({
        blog: "BLOG",
        category: "Keine",
        commentList: [
          {
            text: "comment",
            user: "Hallo"
          },
          {
            text: "This comment will be added.",
            timestamp: "2016-05-25T20:00:00.000Z",
            user: "TestUser"
          }
        ],
        commentRead: {
          TestUser: 1
        },
        commentStatus: "open",
        id: "2",
        markdownDE: "* Dies ist ein grosser Testartikel.",
        title: "BLOG",
        version: 2
      });
    });
  });
  describe("route POST /:article_id/addComment/ by a mentioned guest", function() {
    it("should let a guest answer a comment that mentions them", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUserNonExisting", password: "TestUserNonExisting" });
      const body = await client.post(baseLink + "/article/3/addComment", { comment: "my answer" });
      should(body.status).eql(HttpStatus.OK);
      const article = await articleModule.findById(3);
      should(article.commentList.map((c) => c.text)).eql(["comment for @TestUserNonExisting", "my answer"]);
      should(article.commentList[1].user).eql("TestUserNonExisting");
    });
  });
  describe("route POST /:article_id/editComment/", function() {
    const url = baseLink + "/article/2/editComment/0";
    const params = {
      comment: "This comment will be changed."
    };
    it("should answer 400 for a comment number that does not exist", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "Hallo", password: "Hallo" });
      const body = await client.post(baseLink + "/article/2/editComment/5", params);
      should(body.status).eql(HttpStatus.BAD_REQUEST);
      body.data.should.containEql("There is no comment with this number.");
      should((await articleModule.findById(2)).commentList[0].text).eql("comment");
    });
    it("should run with full access user", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "Hallo", password: "Hallo" });
      const body = await client.post(url, params);

      body.data.should.containEql("This comment will be changed.");
      const article = await articleModule.findById(2);

      delete article._blog;
      should(article).eql({
        blog: "BLOG",
        category: "Keine",
        commentList: [
          {
            text: "This comment will be changed.",
            editstamp: "2016-05-25T20:00:00.000Z",
            user: "Hallo"
          }
        ],
        id: "2",
        markdownDE: "* Dies ist ein grosser Testartikel.",
        title: "BLOG",
        version: 2
      });
    });
    it("should fail if other user comment is edited", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, params);

      should(body.status).eql(HttpStatus.CONFLICT);
      body.data.should.containEql("Only the writer is allowed to change a comment");
      const article = await articleModule.findById(2);

      delete article._blog;
      should(article).eql({
        blog: "BLOG",
        category: "Keine",
        commentList: [
          {
            text: "comment",
            user: "Hallo"
          }
        ],
        id: "2",
        markdownDE: "* Dies ist ein grosser Testartikel.",
        title: "BLOG",
        version: 1
      });
    });
  });

  describe("route POST /translate/deeplPro/:fromLang/:toLang", function() {
    const url = baseLink + "/article/translate/deeplPro/DE/EN";
    const form = { text: "Dies ist ein deutscher Text." };
    beforeEach(async function() {
      nock("https://api.deepl.com")
        .post("/v2/translate",
          {
            text: ["<p>Dies ist ein deutscher Text.</p>\n"],
            source_lang: "DE",
            target_lang: "EN",
            tag_handling: "xml"
          })
        .reply(200, { translations: [{ text: "This is an english text.", source_lang: "DE", target_lang: "EN" }] });
    });
    afterEach(async function() {
    });

    it("should run with full access user", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, form);


      should(body.data).equal("This is an english text.");
      should(body.headers["content-type"]).startWith("text/plain");
    });
    it("[ART-03.E4] should answer an error of DeepL with an error status", async function () {
      nock.cleanAll();
      nock("https://api.deepl.com").post("/v2/translate").reply(456, { message: "Quota exceeded" });
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, form);

      should(body.status).eql(HttpStatus.BAD_GATEWAY);
      should(body.data).eql("Request failed with status code 456\nQuota exceeded");
    });
    it("[ART-03.E4] should answer a missing DeepL key with an error status", async function () {
      const active = sinon.stub(translator.deeplPro, "active").returns(false);
      try {
        const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
        await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
        const body = await client.post(url, form);

        should(body.status).eql(HttpStatus.SERVICE_UNAVAILABLE);
        should(body.data).eql("No license for DeepLPro configured");
      } finally {
        active.restore();
      }
    });
    it("should deny denied access user",
      testutil.checkPostUrlWithUser({
        url: url,
        form: form,
        username: "TestUserDenied",
        password: "TestUserDenied",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
    it("should refuse a guest (full users only)",
      testutil.checkPostUrlWithUser({
        url: url,
        form: form,
        username: "TestUserNonExisting",
        password: "TestUserNonExisting",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserNonExisting< has not enough access rights"
      }));
  });

  describe("route POST /article/urlexist", function() {
    const url = baseLink + "/article/urlexist";
    let form = { urls: ["https://www.site.ort/apage"] };
    const OK = { state: "ok", status: "OK", exists: true, by: "auto" };
    const NOT_FOUND = { state: "broken", status: 404, exists: false, by: "auto" };
    beforeEach(async function() {
      await testutil.clearLinks();
    });

    it("should run with full access user existing site", async function () {
      form = { urls: ["https://www.site.ort/apage", "https://www.site.ort2/apage", "https://www.site.ort2/äpäge"] };
      const sitecall = nock("https://www.site.ort")
        .head("/apage")
        .reply(200, "OK");
      const sitecall1 = nock("https://www.site.ort2")
        .head("/apage")
        .reply(404, " Not OK");
      const sitecall2 = nock("https://www.site.ort2")
        .head("/%C3%A4p%C3%A4ge")
        .reply(200, "OK");

      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, form);

      body.data.should.deepEqual({
        "https://www.site.ort/apage": OK,
        "https://www.site.ort2/apage": NOT_FOUND,
        "https://www.site.ort2/äpäge": OK
      });
      should(body.status).eql(HttpStatus.OK);
      should(sitecall.isDone()).be.true();
      should(sitecall1.isDone()).be.true();
      should(sitecall2.isDone()).be.true();
    });

    it("should run with full access user with error and string param", async function () {
      const form = { urls: "https://www.site.ort2/apage" };
      const sitecall = nock("https://www.site.ort2")
        .head("/apage")
        .reply(404, "Page Not Found");

      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, form);

      body.data.should.deepEqual({ "https://www.site.ort2/apage": NOT_FOUND });
      should(body.status).eql(HttpStatus.OK);
      should(sitecall.isDone()).be.true();
    });
    it("should run with full access user with http error", async function () {
      const form = { urls: ["https://www.site.ort2/apage"] };
      const sitecall = nock("https://www.site.ort2")
        .head("/apage")
        .reply(404, "something went wrong");

      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, form);

      body.data.should.deepEqual({ "https://www.site.ort2/apage": NOT_FOUND });
      should(body.status).eql(HttpStatus.OK);
      should(sitecall.isDone()).be.true();
    });

    it("should handle content_length and transfer encoding", async function () {
      const form = { urls: ["https://www.site.ort2/apage"] };
      const sitecall = sinon.stub(axios, "head").rejects({ message: "Content and transfer encoding together", code: "HPE_UNEXPECTED_CONTENT_LENGTH" });

      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, form);

      body.data.should.deepEqual({ "https://www.site.ort2/apage": OK });
      should(body.status).eql(HttpStatus.OK);
      should(sitecall.calledOnce).be.true();
    });

    it("should pass matching http/https agents so a protocol-switching redirect (http -> https) does not fail", async function () {
      // Regression test: a plain http:// link that redirects to https:// (the
      // common case, and also true for old WN issues whose http links are
      // now https-only) used to be handed the *same* agent for both the
      // httpAgent and httpsAgent axios options. Node then rejected the
      // request with `Protocol "https:" not supported. Expected "http:"` as
      // soon as axios tried to follow the redirect - even though the link
      // itself was perfectly reachable.
      const form = { urls: ["http://www.site.ort5/apage"] };
      const sitecall = sinon.stub(axios, "head").resolves();

      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const body = await client.post(url, form);

      body.data.should.deepEqual({ "http://www.site.ort5/apage": OK });
      should(body.status).eql(HttpStatus.OK);
      should(sitecall.calledOnce).be.true();
      const options = sitecall.firstCall.args[1];
      should(options.httpAgent.protocol).eql("http:");
      should(options.httpsAgent.protocol).eql("https:");
    });

    it("should run with guest access user", async function () {
      const form = { urls: ["https://www.site.ort3/apage"] };
      let sitecall = nock("https://www.site.ort3")
        .head("/apage")
        .reply(200, "OK");

      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "GuestUser", password: "GuestUser" });
      let body = await client.post(url, form);

      body.data.should.deepEqual({ "https://www.site.ort3/apage": "OK" });
      should(body.status).eql(HttpStatus.OK);
      should(sitecall.isDone()).be.false();

      // Try a second time, url should be cached and not called
      sitecall = nock("https://www.site.ort3")
        .get("/apage")
        .reply(200, "OK");
      body = await client.post(url, form);


      body.data.should.eql({ "https://www.site.ort3/apage": "OK" });
      should(body.status).eql(HttpStatus.OK);
      should(sitecall.isDone()).be.false();
    });

    it("should deny denied access user",
      testutil.checkPostUrlWithUser({
        url: url,
        form: form,
        username: "TestUserDenied",
        password: "TestUserDenied",
        json: true,
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "OSM User >TestUserDenied< has no access rights"
      }));
    it("should use guest user for non existing users", async function () {
      const form = { urls: ["https://www.site.ort4/apage"] };
      const sitecall = nock("https://www.site.ort4")
        .head("/apage")
        .reply(200, "OK");

      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUserNonExisting", password: "TestUserNonExisting" });
      const body = await client.post(url, form);



      body.data.should.deepEqual({ "https://www.site.ort4/apage": "OK" });
      should(body.status).eql(HttpStatus.OK);
      should(sitecall.isDone()).be.false();
    });

    describe("#wn<issue>_<articleId> footnote-anchor check", function() {
      function findOneArticle(blog) {
        return new Promise((resolve, reject) => {
          articleModule.find({ blog }, function (err, result) {
            if (err) return reject(err);
            resolve(result[0]);
          });
        });
      }

      // The shared fixture's blogs ("BLOG", "secondblog") don't follow the
      // real "WN<number>" naming this anchor convention is built around -
      // add two properly-named ones on top (importData without clear:true
      // adds to the existing fixture rather than replacing it).
      beforeEach(function (bddone) {
        testutil.importData(
          {
            blog: [{ name: "WN997", status: "edit" }, { name: "WN998", status: "edit" }],
            article: [
              { blog: "WN997", markdownDE: "* Ein Testartikel.", category: "Mapping" },
              { blog: "WN998", markdownDE: "* Ein anderer Testartikel.", category: "Mapping" }
            ]
          }, bddone);
      });

      it("is OK for an anchor pointing at an existing, published article in the same blog", async function () {
        const article = await findOneArticle("WN997");
        const form = { urls: ["#wn997_" + article.id] };

        const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
        await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
        const body = await client.post(url, form);

        body.data.should.deepEqual({ ["#wn997_" + article.id]: "OK" });
        should(body.status).eql(HttpStatus.OK);
      });

      it("reports an error for an anchor pointing at a non-existing article id", async function () {
        const form = { urls: ["#wn997_999999"] };

        const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
        await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
        const body = await client.post(url, form);

        should(body.status).eql(HttpStatus.OK);
        should(body.data["#wn997_999999"]).match(/non-existing article/);
      });

      it("reports an error for an anchor whose article belongs to a different blog", async function () {
        const article = await findOneArticle("WN998");
        const form = { urls: ["#wn997_" + article.id] };

        const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
        await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
        const body = await client.post(url, form);

        should(body.status).eql(HttpStatus.OK);
        should(body.data["#wn997_" + article.id]).match(/not wn997/i);
      });

      it("answers with an error status when the article lookup fails", async function () {
        const form = { urls: ["#wn997_1"] };

        const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
        await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
        const stub = sinon.stub(articleModule, "findById").callsFake(function(id, callback) {
          callback(new Error("database not reachable"));
        });
        let body;
        try {
          body = await client.post(url, form);
        } finally {
          stub.restore();
        }

        should(body.status).eql(HttpStatus.INTERNAL_SERVER_ERROR);
        body.data.should.containEql("database not reachable");
      });
    });
  });
  describe("guest submissions", function() {
    let guestArticle;
    beforeEach(async function() {
      guestArticle = await articleModule.createNewArticle({ blog: "Guest", title: "Guest map", collection: "see https://example.com/map", markdownDE: "Eine *neue* Karte", categoryEN: "-- no category yet --", firstCollector: "TestUserNonExisting" });
    });
    async function login(name) {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: name, password: name });
      return client;
    }
    it("should list waiting submissions with accept and deny for full users", async function() {
      const client = await login("TestUser");
      const body = await client.get(baseLink + "/article/guest");
      should(body.status).eql(HttpStatus.OK);
      body.data.should.containEql("Guest map");
      body.data.should.containEql("Submitted by TestUserNonExisting");
      body.data.should.containEql('href="https://example.com/map"');
      // the guest's text with its language
      body.data.should.containEql('<span class="badge text-bg-secondary">DE</span></div>Eine <em>neue</em> Karte</div>');
      // same order as the article editor: title, collection, text
      should(body.data.indexOf("Guest map")).be.below(body.data.indexOf("see https://example.com/map"));
      should(body.data.indexOf("see https://example.com/map")).be.below(body.data.indexOf("Eine <em>neue</em> Karte"));
      body.data.should.containEql("/article/" + guestArticle.id + "/acceptGuest");
      body.data.should.containEql("/article/" + guestArticle.id + "/denyGuest");
      // menu entry with the count
      body.data.should.containEql('id="guestSubmissions"');
    });
    describe("votes on the list", function() {
      let stub;
      afterEach(function() { stub.restore(); });
      function useVotes(votes) {
        const getConfig = configModule.getConfig;
        stub = sinon.stub(configModule, "getConfig").callsFake((name) => (name === "votes") ? votes : getConfig(name));
      }
      it("[ART-22] should show the votes with displayInGuestList in the order of the configuration", async function() {
        useVotes([
          { name: "nope", iconClass: "fa fa-thumbs-down", displayInGuestList: true },
          { name: "picture", iconClass: "fa fa-picture-o", displayAtTop: true },
          { name: "yes", iconClass: "fa fa-thumbs-up", displayInGuestList: true }
        ]);
        const client = await login("TestUser");
        const page = (await client.get(baseLink + "/article/guest")).data;
        const shown = [...page.matchAll(/data-call="([^"]*)"/g)].map((match) => match[1]);
        should(shown).eql(["nope", "yes"].map((vote) => `/article/${guestArticle.id}/setVote.${vote}`));
      });
      it("[ART-22.E10] should show no votes when none is configured for the list", async function() {
        useVotes([{ name: "picture", iconClass: "fa fa-picture-o", displayAtTop: true }]);
        const client = await login("TestUser");
        const body = await client.get(baseLink + "/article/guest");
        should(body.status).eql(HttpStatus.OK);
        body.data.should.containEql("Guest map");
        body.data.should.not.containEql("osmbc-vote-label");
      });
    });
    it("should not show the list to guests", async function() {
      const client = await login("TestUserNonExisting");
      const body = await client.get(baseLink + "/article/guest");
      should(body.status).eql(HttpStatus.FORBIDDEN);
    });
    it("should accept a submission into a blog", async function() {
      const client = await login("TestUser");
      const body = await client.post(baseLink + "/article/" + guestArticle.id + "/acceptGuest", { blog: "BLOG", categoryEN: "Mapping" });
      should(body.status).eql(HttpStatus.OK);
      body.data.should.containEql("No guest submissions waiting.");
      body.data.should.not.containEql('id="guestSubmissions"');
      const stored = await articleModule.findById(guestArticle.id);
      should(stored.blog).eql("BLOG");
      should(stored.categoryEN).eql("Mapping");
    });
    it("should show the error of a refused accept", async function() {
      const client = await login("TestUser");
      const body = await client.post(baseLink + "/article/" + guestArticle.id + "/acceptGuest", { blog: "BLOG", categoryEN: "Nonsense" });
      should(body.status).eql(HttpStatus.BAD_REQUEST);
      body.data.should.containEql("Choose a category of BLOG.");
    });
    it("should deny a submission with a comment", async function() {
      const client = await login("TestUser");
      const body = await client.post(baseLink + "/article/" + guestArticle.id + "/denyGuest", { reason: "not relevant", comment: "No OSM content." });
      should(body.status).eql(HttpStatus.OK);
      const stored = await articleModule.findById(guestArticle.id);
      should(stored.categoryEN).eql("--unpublished--");
      should(stored.commentList.map((c) => c.text)).containEql("@TestUserNonExisting No OSM content.");
    });
    it("should show the guest the next step and no blog choice", async function() {
      const client = await login("TestUserNonExisting");
      const body = await client.get(baseLink + "/article/" + guestArticle.id);
      should(body.status).eql(HttpStatus.OK);
      body.data.should.containEql("Submitted, waiting for the editors");
      body.data.should.not.containEql('id="blog"');
      body.data.should.not.containEql("Drag me to a markdown field");
      body.data.should.containEql("The links your submission is about.");
      body.data.should.not.containEql('id="categoryEN"');
    });
    it("should refuse a guest moving the submission", async function() {
      const client = await login("TestUserNonExisting");
      const body = await client.post(baseLink + "/article/" + guestArticle.id + "/witholdvalues", { blog: "BLOG", old_blog: "Guest" });
      should(body.status).eql(HttpStatus.FORBIDDEN);
      should((await articleModule.findById(guestArticle.id)).blog).eql("Guest");
    });
    it("should refuse a guest posting fields the page does not offer them", async function() {
      const client = await login("TestUserNonExisting");
      const posts = [
        { predecessorId: "1", old_predecessorId: "" },
        { unpublishReason: "duplicate", old_unpublishReason: "" }
      ];
      for (const post of posts) {
        const body = await client.post(baseLink + "/article/" + guestArticle.id + "/witholdvalues", post);
        should(body.status).eql(HttpStatus.FORBIDDEN);
      }
      const stored = await articleModule.findById(guestArticle.id);
      should(stored.predecessorId).be.undefined();
      should(stored.unpublishReason).be.undefined();
    });
    it("should show the guest the state of the submission on the start page", async function() {
      const client = await login("TestUserNonExisting");
      let body = await client.get(baseLink + "/osmbc");
      body.data.should.containEql("Waiting for the editors");
      const editor = await login("TestUser");
      await editor.post(baseLink + "/article/" + guestArticle.id + "/denyGuest", { reason: "old", comment: "Too old." });
      body = await client.get(baseLink + "/osmbc");
      body.data.should.containEql("Not taken");
    });
    it("should list the guest's newest article first on the start page", async function() {
      const client = await login("TestUserNonExisting");
      const body = await client.get(baseLink + "/osmbc");
      // article 1 (blog BLOG) was collected before the guest submission
      should(body.data.indexOf("Guest map")).be.below(body.data.indexOf("/article/1\""));
    });
    describe("hint for guests on the collect page", function() {
      const url = baseLink + "/article/searchandcreate?search=" + encodeURIComponent("https://example.com/new");
      let stub;
      afterEach(function() { stub.restore(); });
      function useHint(texts) {
        const getConfig = configModule.getConfig;
        stub = sinon.stub(configModule, "getConfig").callsFake((name) => (name === "guestcollecthint") ? texts : getConfig(name));
      }
      it("[GST-02] should show the configured text, as text and not as HTML", async function() {
        useHint({ EN: "What is <b>special</b>?" });
        const body = await (await login("TestUserNonExisting")).get(url);
        body.data.should.containEql("What is &lt;b&gt;special&lt;/b&gt;?");
      });
      it("[GST-02] should show no hint if the configuration is empty", async function() {
        useHint({});
        const body = await (await login("TestUserNonExisting")).get(url);
        should(body.status).eql(HttpStatus.OK);
        body.data.should.not.containEql("guestCollectionHelp");
      });
      it("[COL-01] should not show the hint to editors", async function() {
        useHint({ EN: "What is special?" });
        const body = await (await login("TestUser")).get(url);
        body.data.should.not.containEql("What is special?");
      });
    });
    describe("votes stay hidden from the guest", function() {
      // every name contains "vote", so one search finds button, symbol,
      // description and voter, also in a display that does not exist yet
      const votes = [
        { name: "voteup", iconClass: "icon-voteup", description: "voteup text", displayAtTop: true, displayInGuestList: true },
        { name: "votedown", iconClass: "icon-votedown", description: "votedown text", displayAtTop: true, displayInGuestList: true }
      ];
      let stub;
      beforeEach(async function() {
        const getConfig = configModule.getConfig;
        stub = sinon.stub(configModule, "getConfig").callsFake((name) => (name === "votes") ? votes : getConfig(name));
        guestArticle.votes = { voteup: ["VoterOne"], votedown: ["VoterTwo"] };
        await guestArticle.save();
      });
      afterEach(function() { stub.restore(); });

      async function checkGuestPages() {
        const client = await login("TestUserNonExisting");
        const pages = [
          "/article/" + guestArticle.id,
          "/osmbc",
          "/article/searchandcreate?search=" + encodeURIComponent("https://example.com/map")
        ];
        for (const page of pages) {
          const body = await client.get(baseLink + page);
          should(body.status).eql(HttpStatus.OK, page);
          should(body.data.includes("Guest map")).be.true(page + " does not show the article");
          should(body.data.match(/.{0,60}vote.{0,60}/gi) || []).eql([], page + " shows votes to a guest");
        }
      }
      it("[ART-10.E1] [R-GUEST.7] should show a guest no votes of the own waiting submission", async function() {
        await checkGuestPages();
      });
      it("[ART-10.E1] [R-GUEST.7] should show a guest no votes after the submission was accepted", async function() {
        guestArticle.blog = "BLOG";
        guestArticle.categoryEN = "Mapping";
        await guestArticle.save();
        await checkGuestPages();
      });
      it("[ART-10] should show an editor the same votes with the voters", async function() {
        const client = await login("TestUser");
        const page = (await client.get(baseLink + "/article/" + guestArticle.id)).data;
        for (const text of ["icon-voteup", "icon-votedown", "VoterOne", "VoterTwo"]) page.should.containEql(text);
      });
    });
    it("should show the guest no blog choice on the collect page", async function() {
      const client = await login("TestUserNonExisting");
      const body = await client.get(baseLink + "/article/searchandcreate?search=" + encodeURIComponent("https://example.com/new"));
      body.data.should.containEql("The editors choose the issue and category.");
      body.data.should.containEql("After saving you can add your text for the news.");
      body.data.should.not.containEql('id="categoryEN"');
    });
  });
});
