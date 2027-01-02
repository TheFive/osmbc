import should from "should";
import nock from "nock";
import sinon from "sinon";
import config from "../config.js";
import HttpStatus from "http-status-codes";
import initialiseModules from "../util/initialise.js";

import firstDraft from "../model/firstDraft.js";
import articleModule from "../model/article.js";
import logModule from "../model/logModule.js";

import testutil from "./testutil.js";

const baseLink = "http://localhost:" + config.getServerPort() + config.htmlRoot();


describe("router/firstDraft", function() {
  this.timeout(this.timeout() * 10);
  let create;

  before(async function () {
    await testutil.clearDB();
    await initialiseModules();
    testutil.startServerSync();
  });
  after(function () {
    nock.cleanAll();
    testutil.stopServer();
  });
  beforeEach(function (bddone) {
    create = sinon.stub();
    firstDraft.fortestonly.setClient({ beta: { messages: { create: create } } });
    testutil.importData(
      {
        blog: [{ name: "BLOG", status: "edit" }],
        user: [{ OSMUser: "TestUser", access: "full" },
          { OSMUser: "Hallo", access: "full" }],
        article: [{ blog: "BLOG", title: "Party", collection: "https://news.example.org/party", markdownDE: "" }],
        clear: true
      }, bddone);
  });
  afterEach(function () {
    nock.cleanAll();
    sinon.restore();
  });

  describe("route POST /article/firstdraft/:lang", function() {
    const url = baseLink + "/article/firstdraft/EN";
    const form = { url: "https://news.example.org/party" };

    function pageWithParty() {
      nock("https://news.example.org").get("/party")
        .reply(200, "<html><body><article><p>The Bonn group mapped all benches in the city park, forty people joined.</p></article></body></html>",
          { "Content-Type": "text/html" });
      create.resolves({ model: "claude-haiku-5-5", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ markdown: "The Bonn group mapped all benches.", title: "Bench mapping", category: "Mapping" }) }] });
    }
    async function loggedIn() {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      return client;
    }
    async function markdownChanges(title) {
      const articles = await articleModule.find({ title: title });
      should(articles.length).eql(1);
      const changes = await logModule.find({ table: "article", oid: articles[0].id, property: "markdownEN" }, { column: "id" });
      return { article: articles[0], changes: changes.map((c) => [c.user, c.to]), models: changes.map((c) => c.model) };
    }

    it("[COL-07] should return markdown, title, category and the model as JSON and send the chosen blog", async function () {
      pageWithParty();
      const client = await loggedIn();
      const response = await client.post(url, { url: form.url, blog: "BLOG" });

      should(response.status).eql(HttpStatus.OK);
      should(response.data).eql({ markdown: "The Bonn group mapped all benches.", title: "Bench mapping", category: "Mapping", model: "claude-haiku-5-5", modelName: "Claude Haiku 5.5" });
      should(create.firstCall.args[0].messages[0].content).containEql("<current_issue>");
    });
    it("should save the draft as ClaudeAI and then the edited text when the article is created", async function () {
      pageWithParty();
      const client = await loggedIn();
      await client.post(url, { url: form.url, blog: "BLOG" });
      const response = await client.post(baseLink + "/article/create",
        { blog: "BLOG", categoryEN: "Mapping", title: "Bench mapping", collection: form.url, markdownEN: "The Bonn group mapped benches." });

      should(response.status).eql(HttpStatus.OK);
      const result = await markdownChanges("Bench mapping");
      should(result.article.markdownEN).eql("The Bonn group mapped benches.");
      should(result.changes).eql([["ClaudeAI", "The Bonn group mapped all benches."], ["TestUser", "The Bonn group mapped benches."]]);
      // the model that answered is kept in the session with the draft
      should(result.models).eql(["claude-haiku-5-5", undefined]);
    });
    it("should save and remove the draft for \"Save link only\"", async function () {
      pageWithParty();
      const client = await loggedIn();
      await client.post(url, { url: form.url, blog: "BLOG" });
      await client.post(baseLink + "/article/create", { blog: "BLOG", categoryEN: "Mapping", title: "Bench mapping", collection: form.url });

      const result = await markdownChanges("Bench mapping");
      should(result.article.markdownEN ?? "").eql("");
      should(result.changes).eql([["ClaudeAI", "The Bonn group mapped all benches."], ["TestUser", ""]]);
    });
    it("should not use the draft for an article with another link", async function () {
      pageWithParty();
      const client = await loggedIn();
      await client.post(url, { url: form.url, blog: "BLOG" });
      await client.post(baseLink + "/article/create",
        { blog: "BLOG", categoryEN: "Mapping", title: "Other", collection: "https://other.example.org/", markdownEN: "Own text" });

      const result = await markdownChanges("Other");
      should(result.changes).eql([["TestUser", "Own text"]]);
    });
    it("[COL-07.E1] [Q-REL-03.5] should report a failure with an error status and log it", async function () {
      const warn = sinon.spy(config.logger, "warn");
      nock("https://news.example.org").get("/party").reply(500, "broken");

      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const response = await client.post(url, form);

      should(response.status).eql(HttpStatus.BAD_GATEWAY);
      should(create.called).be.false();
      should(warn.args.flat()).eql(["FirstDraft failed: collect EN, news.example.org, status 500: Request failed with status code 500"]);
    });
    it("should deny a full user outside the group",
      testutil.checkPostUrlWithUser({
        url: url,
        form: form,
        username: "Hallo",
        password: "Hallo",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "First Draft is not enabled for Hallo"
      }));
    // guests (created on login) pass the role check, visibleFor decides
    it("should deny a guest user outside the group",
      testutil.checkPostUrlWithUser({
        url: url,
        form: form,
        username: "GuestUser",
        password: "GuestUser",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "First Draft is not enabled for GuestUser"
      }));
  });

  describe("route POST /article/:article_id/firstdraft/:lang", function() {
    const form = { url: "https://news.example.org/party", old: "" };
    let articleUrl;
    beforeEach(async function() {
      const articles = await articleModule.find({ title: "Party" });
      articleUrl = baseLink + "/article/" + articles[0].id + "/firstdraft/EN";
    });

    it("[ART-18] should save the draft as ClaudeAI and answer with it and the model", async function () {
      nock("https://news.example.org").get("/party")
        .reply(200, "<html><body><article><p>The Bonn group mapped all benches in the city park, forty people joined.</p></article></body></html>",
          { "Content-Type": "text/html" });
      create.resolves({ model: "claude-sonnet-5-5", stop_reason: "end_turn", content: [{ type: "text", text: "The Bonn group [mapped](https://news.example.org/party) all benches." }] });

      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const response = await client.post(articleUrl, form);

      should(response.status).eql(HttpStatus.OK);
      should(response.data).eql({ markdown: "The Bonn group [mapped](https://news.example.org/party) all benches.", model: "claude-sonnet-5-5", modelName: "Claude Sonnet 5.5" });
      const article = (await articleModule.find({ title: "Party" }))[0];
      should(article.markdownEN).eql(response.data.markdown);
      const changes = await logModule.find({ table: "article", oid: article.id, property: "markdownEN" });
      should(changes.map((c) => [c.user, c.model])).eql([["ClaudeAI", "claude-sonnet-5-5"]]);
    });
    it("[ART-18] should name the model next to ClaudeAI in the history of the article", async function () {
      nock("https://news.example.org").get("/party")
        .reply(200, "<html><body><article><p>The Bonn group mapped all benches in the city park, forty people joined.</p></article></body></html>",
          { "Content-Type": "text/html" });
      create.resolves({ model: "claude-sonnet-5-5", stop_reason: "end_turn", content: [{ type: "text", text: "Draft" }] });
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      await client.post(articleUrl, form);

      const article = (await articleModule.find({ title: "Party" }))[0];
      const response = await client.get(baseLink + "/article/" + article.id);

      should(response.data).containEql("ClaudeAI (claude-sonnet-5-5)");
    });
    it("[ART-18.E7] should log a refused draft in one line, with the article and without the address", async function () {
      const warn = sinon.spy(config.logger, "warn");
      nock("https://news.example.org").get("/party")
        .reply(200, "<html><body><article><p>The Bonn group mapped all benches in the city park, forty people joined.</p></article></body></html>",
          { "Content-Type": "text/html" });
      create.rejects(Object.assign(new Error("529 Overloaded\nplease wait"), { status: 529 }));
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const response = await client.post(articleUrl, form);

      should(response.status).eql(HttpStatus.BAD_GATEWAY);
      const article = (await articleModule.find({ title: "Party" }))[0];
      should(warn.args.flat()).eql(["FirstDraft failed: article " + article.id + " EN, news.example.org, status 529: 529 Overloaded please wait"]);
    });
    it("[ART-18.E3] should refuse a url that is not in the collection", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const response = await client.post(articleUrl, { url: "https://other.example.org/", old: "" });

      should(response.status).eql(HttpStatus.BAD_REQUEST);
      should(response.data).eql("The url is not in the collection of the article");
      should(create.called).be.false();
    });
  });

  describe("route GET /config/firstdraftprompt", function() {
    const url = baseLink + "/config/firstdraftprompt";
    it("should show the prompt to a user of the group",
      testutil.checkUrlWithUser({
        url: url,
        username: "TestUser",
        password: "TestUser",
        expectedStatusCode: HttpStatus.OK,
        expectedMessage: "weekly OpenStreetMap news"
      }));
    it("should deny a full user outside the group",
      testutil.checkUrlWithUser({
        url: url,
        username: "Hallo",
        password: "Hallo",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "First Draft is not enabled for Hallo"
      }));
    it("should deny saving the prompt for a user outside the group",
      testutil.checkPostUrlWithUser({
        url: url,
        form: { text: "new prompt" },
        username: "Hallo",
        password: "Hallo",
        expectedStatusCode: HttpStatus.FORBIDDEN,
        expectedMessage: "First Draft is not enabled for Hallo"
      }));
  });

  describe("route GET /config/firstdraftprompt", function() {
    it("[ADM-07] should name the configured model and effort", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const response = await client.get(baseLink + "/config/firstdraftprompt");

      should(response.status).eql(HttpStatus.OK);
      should(response.data).containEql("Model: Claude Opus 5.5 (claude-opus-5-5), effort medium.");
    });
  });

  describe("route GET /article/:id", function() {
    it("should show the First Draft menu to a user of the group", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "TestUser", password: "TestUser" });
      const response = await client.get(baseLink + "/article/1");

      should(response.status).eql(HttpStatus.OK);
      should(response.data).containEql("articleFirstDraftMenu");
      should(response.data).containEql("data-url=\"https://news.example.org/party\"");
      // the configured model, the one that answers is shown after the draft
      should(response.data).containEql("with Claude Opus 5.5");
    });
    it("should hide the First Draft menu for a user outside the group", async function () {
      const client = testutil.getWrappedAxiosClient({ maxRedirects: 10 });
      await client.post(baseLink + "/login", { username: "Hallo", password: "Hallo" });
      const response = await client.get(baseLink + "/article/1");

      should(response.status).eql(HttpStatus.OK);
      should(response.data).not.containEql("articleFirstDraftMenu");
    });
  });
});
