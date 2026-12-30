import should from "should";
import nock from "nock";
import sinon from "sinon";

import testutil from "../testutil.js";
import userModule from "../../model/user.js";
import blogModule from "../../model/blog.js";
import articleModule from "../../model/article.js";
import configModule from "../../model/config.js";
import osmcalLoader from "../../model/osmcalLoader.js";
import OsmbcApp from "../PageObjectModel/osmbcApp.js";
import util from "../../util/util.js";

const osmbcLink = util.osmbcLink;

// Buttons, links and fields whose action is a listener on a data-* attribute.
// If the Content Security Policy or a wrong attribute kept it from running,
// the control would do nothing, without any message.
describe("uc/click actions", function() {
  this.timeout(30000);
  let driver;
  let app;
  let articleId;

  const storedUser = () => userModule.findOne({ OSMUser: "TheFive" });

  beforeEach(async function() {
    nock("https://missingmattermost.example.com/").post(/\/services\/.*/).times(999).reply(200, "ok");
    testutil.startServerSync();
    await testutil.clearDB();
    await userModule.createNewUser({
      OSMUser: "TheFive",
      access: "full",
      langArray: ["DE", "EN"],
      emailInvalidation: "new@example.org",
      emailValidationKey: "key",
      option: { full: { disableWritten: "true" } }
    });
    await blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN1", status: "edit" });
    const article = await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Upcoming Events", title: "Calendar", collection: "find me", markdownDE: "Ein Text" });
    articleId = article.id;
    driver = await testutil.getNewDriver("TheFive");
    app = new OsmbcApp(driver);
  });
  afterEach(async function() {
    sinon.restore();
    nock.cleanAll();
    await testutil.safeQuit(driver);
    testutil.stopServer();
  });

  it("[ART-02] should go back to the last version of an article", async function() {
    await app.openArticlePage(articleId);
    const page = app.getArticlePage();
    await page.fillTitleInput("Other title");
    await page.clickLastVersion();
    should(await page.getTitleInput()).eql("Calendar");
    should((await articleModule.findById(articleId)).title).eql("Calendar");
  });
  it("[tech] should run the actions at the texts of an article", async function() {
    sinon.stub(osmcalLoader, "getEventCalendarCb").callsFake((lang, date, callback) => callback(null, { md: "calendar " + lang, missing: [] }));
    const flags = await configModule.getConfigObject("languageflags");
    await flags.setAndSave({ OSMUser: "TheFive" }, { version: flags.version, yaml: "flagtest: 'https://www.example.org/f.png'\nemoji:\nshortcut:\n" });
    await app.openArticlePage(articleId);
    const page = app.getArticlePage();
    should(await page.clickTextAnalysis()).eql("Ein Text");
    should(await page.getDraggedFlagText("flagtest")).eql("![(flagtest)](https://www.example.org/f.png)");
    should(await page.clickFlag("flagtest")).eql("flagtest flag is copied to clipboard");
    should(await page.getTranslationServicesLink()).endWith("/usert/1");
    await page.clickGenerateCalendar("DE");
    await page.waitMarkdownInputToBe("DE", "calendar DE");
  });
  it("[tech] should store only the option whose text is clicked", async function() {
    await driver.get(osmbcLink("/blog/WN1/full"));
    await app.getBlogPage().clickOptionLabel("full", "showMail");
    should((await storedUser()).option.full).eql({ disableWritten: "true", showMail: "true" });
    await app.getBlogPage().closeFilterHint("disableWritten");
    should((await storedUser()).option.full).eql({ disableWritten: "false", showMail: "true" });
  });
  it("[COL-02] should open and close the texts of a found article", async function() {
    await driver.get(osmbcLink("/article/search"));
    const page = app.getSearchAndCollectPage();
    await page.fillAndStartSearch("find me");
    should(await page.isFirstFoundArticleOpen()).be.False();
    await page.toggleFirstFoundArticle();
    should(await page.isFirstFoundArticleOpen()).be.True();
    await page.toggleFirstFoundArticle();
    should(await page.isFirstFoundArticleOpen()).be.False();
  });
  it("[USR-08] should delete a mail address waiting for its confirmation", async function() {
    await app.openUserPage(1);
    await app.getUserPage().clickWaitingMail("resend");
    should((await storedUser()).emailInvalidation).eql("new@example.org");
    await app.openUserPage(1);
    await app.getUserPage().clickWaitingMail("delete email");
    should((await storedUser()).emailInvalidation).be.undefined();
  });
  it("[tech] should lead from the error page back or to the start page", async function() {
    await app.openArticlePage(articleId);
    await driver.get(osmbcLink("/nowhere"));
    await app.getErrorPage().clickGoBack();
    should(await driver.getCurrentUrl()).endWith("/article/" + articleId);
    await driver.get(osmbcLink("/nowhere"));
    await app.getErrorPage().clickHome();
    should(await driver.getCurrentUrl()).eql(osmbcLink("/"));
  });
});
