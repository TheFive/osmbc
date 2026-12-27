import should from "should";
import nock from "nock";

import testutil from "../testutil.js";
import userModule from "../../model/user.js";
import articleModule from "../../model/article.js";
import blogModule from "../../model/blog.js";
import translator from "../../model/translator.js";
import util from "../../util/util.js";
import BlogPage from "../PageObjectModel/blogPage.js";

const maxTimer = 30000;

// Dialog "Translate Blog", the same on phones and desktop.
describe("uc/blog translate", function() {
  this.timeout(maxTimer);
  let driver;
  let blogPage;
  const copyTranslate = translator.copy.translate;

  async function openBlogPage(device) {
    driver = await testutil.getNewDriver("TheFive", device ? { device: device } : undefined);
    await driver.get(util.osmbcLink("/blog/WN1/overview"));
    blogPage = new BlogPage(driver);
  }

  beforeEach(async function() {
    nock("https://missingmattermost.example.com/").post(/\/services\/.*/).times(999).reply(200, "ok");
    testutil.startServerSync();
    await testutil.clearDB();
    await userModule.createNewUser({
      OSMUser: "TheFive", access: "full", langArray: ["DE", "EN"], mobileLang: "DE", translationServices: ["copy"], email: "a@b.c"
    });
    await blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN1", status: "edit", closeFR: true });
    await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Mapping", title: "First", markdownEN: "Text one", markdownES: "Texto", markdownFR: "Texte" });
    await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Mapping", title: "Second", markdownEN: "Text two" });
  });
  afterEach(async function() {
    translator.copy.translate = copyTranslate;
    nock.cleanAll();
    await testutil.safeQuit(driver);
    testutil.stopServer();
  });

  it("[BLOG-11] should translate EN into several languages on a phone, one after the other", async function() {
    let atOnce = 0;
    let most = 0;
    translator.copy.translate = function(options, callback) {
      most = Math.max(most, ++atOnce);
      setTimeout(() => { atOnce--; callback(null, options.text); }, 150);
    };
    await openBlogPage("phone");
    await blogPage.openTranslateDialog();
    should(await blogPage.getTranslateStates()).eql({ "DE-EN": "nothing to translate", "EN-DE": "2 to translate", "EN-ES": "1 to translate" });
    const buttons = "#translateDialog [data-translate-start]";
    should(await blogPage.tapTargetsTooSmall(buttons)).eql([]);
    should(await blogPage.tapTargetsTooClose(buttons)).eql([]);
    should(await blogPage.hasHorizontalScroll()).be.False();
    should(await blogPage.getTranslateLockedNote()).eql("Not offered, closed or exported: FR");

    await blogPage.clickTranslate("EN", "DE");
    await blogPage.clickTranslate("EN", "ES");
    await blogPage.waitForTranslateState("EN", "ES", "1 translated");
    should((await blogPage.getTranslateStates())["EN-DE"]).eql("2 translated");
    should(most).eql(1);

    await blogPage.closeTranslateDialogAndWaitForReload();
    await blogPage.openTranslateDialog();
    should((await blogPage.getTranslateStates())["EN-DE"]).eql("nothing to translate");
  });

  it("[BLOG-11.E3] should show failed texts and translate them on the second try", async function() {
    let calls = 0;
    translator.copy.translate = (options, callback) => (++calls === 1) ? callback(new Error("quota")) : callback(null, options.text);
    await openBlogPage();
    await blogPage.openTranslateDialog();
    await blogPage.clickTranslate("EN", "DE");
    await blogPage.waitForTranslateState("EN", "DE", "1 translated, 1 failed");
    await blogPage.clickTranslate("EN", "DE");
    await blogPage.waitForTranslateState("EN", "DE", "1 translated");
  });

  it("[BLOG-11.E2] should say why nothing happened if the language was closed meanwhile", async function() {
    await openBlogPage();
    await blogPage.openTranslateDialog();
    const blog = await blogModule.findOne({ name: "WN1" });
    await new Promise((resolve, reject) => blog.setAndSaveIncludingState({ OSMUser: "test" }, { closeDE: true }, (err) => err ? reject(err) : resolve()));
    await blogPage.clickTranslate("EN", "DE");
    await blogPage.waitForTranslateState("EN", "DE", "Stopped: DE can not be edited");
  });

  it("[BLOG-11.E5] should start nothing else after the connection is lost", async function() {
    translator.copy.translate = () => {}; // never answers
    await openBlogPage();
    await blogPage.openTranslateDialog();
    await blogPage.giveUpOnAnswersAfter(1000);
    await blogPage.clickTranslate("EN", "DE");
    await blogPage.clickTranslate("EN", "ES");
    await blogPage.waitForTranslateState("EN", "ES", "not started");
    should((await blogPage.getTranslateStates())["EN-DE"]).eql("no answer");
    should(await blogPage.isTranslateConnectionLostShown()).be.True();
  });
});
