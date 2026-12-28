import should from "should";
import nock from "nock";
import sinon from "sinon";

import testutil from "../testutil.js";
import userModule from "../../model/user.js";
import blogModule from "../../model/blog.js";
import articleModule from "../../model/article.js";
import firstDraft from "../../model/firstDraft.js";
import logModule from "../../model/logModule.js";
import util from "../../util/util.js";
import SearchAndCollectPage from "../PageObjectModel/searchAndCollectPage.js";

const osmbcLink = util.osmbcLink;

const maxTimer = 30000;
const link = "https://news.example.org/party";
const draft = "Die Bonner Gruppe hat alle Bänke im Stadtpark [kartiert](https://news.example.org/party).";

// First Draft while collecting: the collector knows the page and decides
// right away whether the draft fits. Only for users in
// FirstDraftConfig.visibleFor (config.test.yaml: TestUser).
describe("uc/collect with First Draft", function() {
  this.timeout(maxTimer);
  let driver;
  let create;

  async function articleOfLink() {
    const articles = await articleModule.find({ collection: link });
    should(articles.length).eql(1);
    return articles[0];
  }
  // who wrote markdownDE, in order: the draft is saved as ClaudeAI first (#1185)
  async function markdownHistory(article) {
    const changes = await logModule.find({ table: "article", oid: article.id, property: "markdownDE" }, { column: "id" });
    return changes.map((c) => [c.user, c.to]);
  }

  beforeEach(async function() {
    nock("https://missingmattermost.example.com/")
      .post(/\/services\/.*/)
      .times(999)
      .reply(200, "ok");
    // the page is read for the title and for the draft
    nock("https://news.example.org").get("/party").times(2)
      .reply(200, "<html><head><title>Bench party</title></head><body><article><p>The Bonn group mapped all benches in the city park, forty people joined.</p></article></body></html>", { "Content-Type": "text/html" });
    create = sinon.stub().resolves({ model: "claude-haiku-5-5", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ markdown: draft, title: "Bänke im Bonner Stadtpark", category: "Mapping" }) }] });
    firstDraft.fortestonly.setClient({ beta: { messages: { create: create } } });
    testutil.startServerSync();
    await testutil.clearDB();
    await userModule.createNewUser({ OSMUser: "TestUser", access: "full", langArray: ["DE", "EN"], email: "t@b.c" });
    await userModule.createNewUser({ OSMUser: "TheFive", access: "full", langArray: ["DE", "EN"], email: "a@b.c" });
    await blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN1", status: "open" });
  });
  afterEach(async function() {
    nock.cleanAll();
    firstDraft.fortestonly.setClient(null);
    sinon.restore();
    await testutil.safeQuit(driver);
    testutil.stopServer();
  });

  it("[COL-07] should show a draft for a new link on a phone and save it with the link", async function() {
    driver = await testutil.getNewDriver("TestUser", { device: "phone" });
    const collectPage = new SearchAndCollectPage(driver);
    await driver.get(osmbcLink("/article/create"));
    await collectPage.fillAndStartSearch(link);
    should(await collectPage.waitForDraft()).eql(draft);
    should(await collectPage.getDraftPreview()).eql("Die Bonner Gruppe hat alle Bänke im Stadtpark kartiert.");
    should(await collectPage.getDraftModel()).eql("Draft by Claude Haiku 5.5");
    should(await collectPage.hasHorizontalScroll()).be.False();
    should(await collectPage.tapTargetsTooSmall("#collectActions .btn")).eql([]);
    should(await collectPage.tapTargetsTooClose("#collectActions .btn")).eql([]);

    should(await collectPage.getActionLabels()).eql(["Cancel", "Save link only", "Save with draft"]);
    should(await collectPage.areActionsBelowTheFields()).be.True();

    await collectPage.editDraft("Angepasster Entwurf.");
    await collectPage.clickSaveWithDraft();
    const article = await articleOfLink();
    should(article.markdownDE).eql("Angepasster Entwurf.");
    should(await markdownHistory(article)).eql([["ClaudeAI", draft], ["TestUser", "Angepasster Entwurf."]]);
    // Claude's compact title replaces the page title
    should(article.title).eql("Bänke im Bonner Stadtpark");
    // and Claude's category the "no category yet"
    should(article.categoryEN).eql("Mapping");
  });
  it("[COL-07] should write the draft for the first of several links", async function() {
    driver = await testutil.getNewDriver("TestUser");
    const collectPage = new SearchAndCollectPage(driver);
    await driver.get(osmbcLink("/article/create"));
    await collectPage.fillAndStartSearch(link + "\nhttps://app.example.org");
    should(await collectPage.waitForDraft()).eql(draft);
    should(create.callCount).eql(1);
    await collectPage.clickSaveWithDraft();
    const articles = await articleModule.find({ title: "Bänke im Bonner Stadtpark" });
    should(articles.map((a) => a.markdownDE)).eql([draft]);
    should(articles[0].collection).containEql("https://app.example.org");
  });
  it("should save the link only", async function() {
    driver = await testutil.getNewDriver("TestUser");
    const collectPage = new SearchAndCollectPage(driver);
    await driver.get(osmbcLink("/article/create"));
    await collectPage.fillAndStartSearch(link);
    await collectPage.waitForDraft();
    await collectPage.clickSaveLinkOnly();
    // the draft stays in the history, removed by the collector: not usable
    const article = await articleOfLink();
    should(article.markdownDE).eql("");
    should(await markdownHistory(article)).eql([["ClaudeAI", draft], ["TestUser", ""]]);
  });
  it("should make the draft only on request for a link that was found", async function() {
    await articleModule.createNewArticle({ blog: "WN1", title: "Party", collection: link });
    driver = await testutil.getNewDriver("TestUser");
    const collectPage = new SearchAndCollectPage(driver);
    await driver.get(osmbcLink("/article/create"));
    await collectPage.fillAndStartSearch(link);
    should(await collectPage.isStartDraftShown()).be.True();
    should(create.called).be.False();
    await collectPage.clickStartDraft();
    should(await collectPage.waitForDraft()).eql(draft);
  });
  it("should not offer a draft to other users", async function() {
    driver = await testutil.getNewDriver("TheFive");
    const collectPage = new SearchAndCollectPage(driver);
    await driver.get(osmbcLink("/article/create"));
    await collectPage.fillAndStartSearch(link);
    should(await collectPage.isDraftAreaShown()).be.False();
    should(create.called).be.False();
  });
});
