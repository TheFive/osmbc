import should from "should";
import nock from "nock";

import testutil from "../testutil.js";
import userModule from "../../model/user.js";
import articleModule from "../../model/article.js";
import blogModule from "../../model/blog.js";
import util from "../../util/util.js";
import ArticlePage from "../PageObjectModel/articlePage.js";

const osmbcLink = util.osmbcLink;

const maxTimer = 30000;

const yellow = "rgba(255, 255, 204, 1)"; // changed, not saved
const red = "rgba(253, 198, 205, 1)"; // no category
const orange = "rgba(253, 198, 171, 1)"; // no category, changed

// The article editor shows which fields are changed and not saved yet, and
// offers Save only when there is something to save.
describe("uc.article marks unsaved changes", function() {
  this.timeout(maxTimer);
  let driver;
  let articlePage;
  let noCategory;

  beforeEach(async function() {
    nock("https://missingmattermost.example.com/")
      .post(/\/services\/.*/)
      .times(999)
      .reply(200, "ok");
    testutil.startServerSync();
    await testutil.clearDB();
    await userModule.createNewUser({ OSMUser: "TheFive", access: "full", mainLang: "DE", secondLang: "EN", email: "a@b.c" });
    const blog = await blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN1", status: "edit" });
    noCategory = blog.getCategories()[0].EN;
    // an EN text in the blog makes EN a shown language (empty in the article
    // below, so "no translation to rest" is offered)
    await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Mapping", title: "Other", markdownEN: "Text EN" });
    const article = await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Mapping", title: "Title", markdownDE: "Text DE" });
    driver = await testutil.getNewDriver("TheFive");
    articlePage = new ArticlePage(driver);
    await driver.get(osmbcLink("/article/" + article.id));
  });
  afterEach(async function() {
    nock.cleanAll();
    await testutil.safeQuit(driver);
    testutil.stopServer();
  });

  it("[ART-02, ART-02.E1, ART-07.E2] should mark a changed field until it has its old value again", async function() {
    should(await articlePage.isFieldMarkedChanged("title")).be.False();
    should(await articlePage.isSaveEnabled()).be.False();
    should(await articlePage.isNoTranslationButtonShown()).be.True();

    await articlePage.fillTitleInput("New title");
    should(await articlePage.isFieldMarkedChanged("title")).be.True();
    // while the editor still types in it (focus)
    should(await articlePage.getFieldColour("title")).eql(yellow);
    should(await articlePage.isSaveEnabled()).be.True();
    // "no translation to rest" saves at once: only without unsaved changes
    should(await articlePage.isNoTranslationButtonShown()).be.False();

    await articlePage.fillTitleInput("Title");
    should(await articlePage.isFieldMarkedChanged("title")).be.False();
    should(await articlePage.isSaveEnabled()).be.False();
    should(await articlePage.isNoTranslationButtonShown()).be.True();
  });

  it("[ART-05] should mark a missing category when the page is loaded", async function() {
    const article = await articleModule.createNewArticle({ blog: "WN1", categoryEN: noCategory, title: "No category" });
    await driver.get(osmbcLink("/article/" + article.id));
    should(await articlePage.isCategoryMarkedMissing()).be.True();
    should(await articlePage.isFieldMarkedChanged("categoryEN")).be.False();
    should(await articlePage.getFieldColour("categoryEN")).eql(red);
  });

  it("[ART-05] should mark a category changed to missing", async function() {
    await articlePage.selectCategory(noCategory);
    should(await articlePage.isCategoryMarkedMissing()).be.True();
    should(await articlePage.getFieldColour("categoryEN")).eql(orange);

    await articlePage.selectCategory("Mapping");
    should(await articlePage.isCategoryMarkedMissing()).be.False();
    should(await articlePage.isFieldMarkedChanged("categoryEN")).be.False();
  });

  it("[ART-02] should show a text with a table in monospace", async function() {
    should(await articlePage.isMarkdownShownMonospace("DE")).be.False();
    await articlePage.fillMarkdownInput("DE", "|a|b|\n|----|----|\n|1|2|");
    should(await articlePage.isMarkdownShownMonospace("DE")).be.True();
  });

  it("[ART-02] should show a saved text with a table in monospace when the page is loaded", async function() {
    const article = await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Mapping", title: "Table", markdownDE: "|a|b|\n|----|----|\n|1|2|" });
    await driver.get(osmbcLink("/article/" + article.id));
    should(await articlePage.isMarkdownShownMonospace("DE")).be.True();
  });
});
