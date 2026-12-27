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

// Work through an issue article by article, without going back to the list.
describe("uc.article previous and next article", function() {
  this.timeout(maxTimer);
  let driver;
  let firstId;

  beforeEach(async function() {
    nock("https://missingmattermost.example.com/")
      .post(/\/services\/.*/)
      .times(999)
      .reply(200, "ok");
    testutil.startServerSync();
    await testutil.clearDB();
    await userModule.createNewUser({ OSMUser: "TheFive", access: "full", langArray: ["DE", "EN"], email: "a@b.c" });
    await blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN1", status: "edit" });
    firstId = (await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Mapping", title: "A", markdownDE: "Text A" })).id;
    await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Mapping", title: "B", markdownDE: "Text B" });
  });
  afterEach(async function() {
    nock.cleanAll();
    await testutil.safeQuit(driver);
    testutil.stopServer();
  });

  // a new blog comes with two articles of its own (WN1: 4 articles)
  async function stepForwardAndBack(articlePage) {
    should(await articlePage.getArticlePosition()).eql("WN1: 2 of 4");
    await articlePage.clickNextArticle();
    should(await articlePage.getTitleInput()).eql("B");
    should(await articlePage.getArticlePosition()).eql("WN1: 3 of 4");
    should(await articlePage.isNextArticleActive()).be.True();
    await articlePage.clickNextArticle();
    should(await articlePage.getArticlePosition()).eql("WN1: 4 of 4");
    should(await articlePage.isNextArticleActive()).be.False();
    await articlePage.clickPreviousArticle();
    await articlePage.clickPreviousArticle();
    should(await articlePage.getTitleInput()).eql("A");
  }

  it("[ART-23, ART-23.E1] should step through the issue", async function() {
    driver = await testutil.getNewDriver("TheFive");
    const articlePage = new ArticlePage(driver);
    await driver.get(osmbcLink("/article/" + firstId));
    await stepForwardAndBack(articlePage);
  });
  it("[ART-23, ART-23.E1] should step through the issue on a phone", async function() {
    driver = await testutil.getNewDriver("TheFive", { device: "phone" });
    const articlePage = new ArticlePage(driver);
    await articlePage.open(osmbcLink("/article/" + firstId));
    should(await articlePage.hasHorizontalScroll()).be.False();
    should(await articlePage.tapTargetsTooSmall("#articleNavigation .btn")).eql([]);
    should(await articlePage.tapTargetsTooClose("#articleNavigation .btn")).eql([]);
    await stepForwardAndBack(articlePage);
  });
});
