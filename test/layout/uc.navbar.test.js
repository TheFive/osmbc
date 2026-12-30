import should from "should";
import nock from "nock";

import testutil from "../testutil.js";
import userModule from "../../model/user.js";
import blogModule from "../../model/blog.js";
import articleModule from "../../model/article.js";
import ArticlePage from "../PageObjectModel/articlePage.js";
import OsmbcApp from "../PageObjectModel/osmbcApp.js";
import MainPage from "../PageObjectModel/mainPage.js";
import AdminPage from "../PageObjectModel/adminPage.js";

const maxTimer = 30000;

// From Bootstrap's lg breakpoint on the menu is a bar across the top.
describe("uc/navbar on large screens", function() {
  this.timeout(maxTimer);
  let driver;

  beforeEach(async function() {
    nock("https://missingmattermost.example.com/")
      .post(/\/services\/.*/)
      .times(999)
      .reply(200, "ok");
    testutil.startServerSync();
    await testutil.clearDB();
    await userModule.createNewUser({ OSMUser: "TheFive", access: "full", langArray: ["DE", "EN"], email: "a@b.c" });
    await blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN1", status: "edit" });
    driver = await testutil.getNewDriver("TheFive");
  });
  afterEach(async function() {
    nock.cleanAll();
    await testutil.safeQuit(driver);
    testutil.stopServer();
  });

  it("should show every entry vertically centred in the bar", async function() {
    const mainPage = new MainPage(driver);
    await mainPage.assertPage();
    should(await mainPage.navbarEntriesOffCenter()).eql([]);
  });

  it("should show every entry vertically centred in the bar of the admin pages", async function() {
    const mainPage = new MainPage(driver);
    await mainPage.clickLinkToAdminPage();
    const adminPage = new AdminPage(driver);
    await adminPage.assertPage();
    should(await adminPage.navbarEntriesOffCenter()).eql([]);
  });

  it("should show the running version at the end of the Help menu", async function() {
    const mainPage = new MainPage(driver);
    await mainPage.assertPage();
    // tests run with the placeholder version T.V.S (routes/layout.js)
    should(await mainPage.getVersionFromHelpMenu()).eql("OSMBC T.V.S");
  });

  it("[USR-01] should add, swap and remove languages in the language menus", async function() {
    const list = async () => (await userModule.findOne({ OSMUser: "TheFive" })).langArray;
    // ES is active as soon as an article of an open issue has a Spanish text
    await articleModule.createNewArticle({ blog: "WN1", markdownDE: "Text", markdownEN: "Text", markdownES: "Texto" });
    const articlePage = new ArticlePage(driver);
    await new OsmbcApp(driver).openArticlePage(1);
    should(await articlePage.getLanguageMenus()).eql(["DE", "EN", "--"]);
    await articlePage.chooseLanguage(2, "ES");
    should(await articlePage.getLanguageMenus()).eql(["DE", "EN", "ES", "--"]);
    // a displayed language changes places
    await articlePage.chooseLanguage(0, "ES");
    should(await list()).eql(["ES", "EN", "DE"]);
    should(await articlePage.getLanguageMenus()).eql(["ES", "EN", "DE", "--"]);
    await articlePage.chooseLanguage(1, "none");
    should(await list()).eql(["ES", "DE"]);
    should(await articlePage.isMarkdownShown("DE")).be.True();
  });

  it("[USR-01.1] should offer the main language although nobody writes in it, but not show it", async function() {
    const user = await userModule.findOne({ OSMUser: "TheFive" });
    user.language = "FR";
    await user.save();
    await new OsmbcApp(driver).openMainPage();
    const mainPage = new MainPage(driver);
    should(await mainPage.getLanguageMenus()).eql(["DE", "EN"]);
    should(await mainPage.getLanguageChoices(0)).eql(["FR"]);
    await mainPage.chooseLanguage(0, "FR");
    should(await mainPage.getLanguageMenus()).eql(["FR", "EN"]);
  });
});
