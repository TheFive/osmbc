import should from "should";
import nock from "nock";

import testutil from "../testutil.js";
import userModule from "../../model/user.js";
import articleModule from "../../model/article.js";
import blogModule from "../../model/blog.js";
import configModule from "../../model/config.js";
import translator from "../../model/translator.js";
import translationRuns from "../../model/translationRuns.js";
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
    const offer = await configModule.getConfigObject("blogtranslation");
    await offer.setAndSave({ OSMUser: "test" }, { yaml: "- from: EN\n  to: active\n- from: active\n  to: EN" });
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
    should(await blogPage.getTranslateStates()).eql({ "EN-DE": "2 to translate", "EN-ES": "1 to translate" });
    const buttons = "#translateDialog [data-translate-start]";
    should(await blogPage.tapTargetsTooSmall(buttons)).eql([]);
    should(await blogPage.tapTargetsTooClose(buttons)).eql([]);
    should(await blogPage.hasHorizontalScroll()).be.False();
    should(await blogPage.getTranslateLockedNote()).eql("Not offered, closed or exported: FR");

    await blogPage.clickTranslate("EN", "DE");
    await blogPage.clickTranslate("EN", "ES");
    await blogPage.waitForLastTranslation("EN", "ES", "Last: 1 translated · copy · TheFive");
    await blogPage.waitForLastTranslation("EN", "DE", "Last: 2 translated");
    should(most).eql(1);

    await blogPage.closeTranslateDialogAndWaitForReload();
    await blogPage.openTranslateDialog();
    should((await blogPage.getTranslateStates())["EN-DE"]).eql("nothing to translate");
    await blogPage.chooseTranslateSource("DE");
    should(await blogPage.getTranslateStates()).eql({ "DE-EN": "nothing to translate" });
  });

  it("[BLOG-11.1] [BLOG-11.E3] should go on without the page and show later what failed and why", async function() {
    let calls = 0;
    translator.copy.translate = (options, callback) => {
      calls++;
      const problem = calls === 1 ? new Error("quota used up") : null;
      setTimeout(() => callback(problem, options.text), 300);
    };
    await openBlogPage();
    should(await blogPage.hasTranslationProblemMark()).be.False();
    await blogPage.openTranslateDialog();
    await blogPage.clickTranslate("EN", "DE");
    await driver.wait(() => calls > 0, 5000);
    await driver.get(util.osmbcLink("/osmbc"));
    await driver.wait(async () => (await translationRuns.lastRuns("WN1"))[0].state === "done", 5000);

    await driver.get(util.osmbcLink("/blog/WN1/overview"));
    should(await blogPage.hasTranslationProblemMark()).be.True();
    await blogPage.openTranslateDialog();
    should((await blogPage.getTranslateSources())[0]).eql("EN · failed");
    should(await blogPage.getLastTranslation("EN", "DE")).startWith("Last: 1 translated, 1 failed · copy · TheFive");
    should(await blogPage.getTranslationProblems("EN", "DE")).eql(["First: quota used up"]);
    should((await blogPage.getTranslateStates())["EN-DE"]).eql("1 to translate");

    await blogPage.clickTranslate("EN", "DE");
    await blogPage.waitForLastTranslation("EN", "DE", "Last: 1 translated · copy");
  });

  it("[BLOG-11.E7] should show what somebody else has started and not start it twice", async function() {
    let finish;
    const mayFinish = new Promise((resolve) => { finish = resolve; });
    let calls = 0;
    translator.copy.translate = (options, callback) => {
      calls++;
      mayFinish.then(() => callback(null, options.text));
    };
    const startAsOther = async (toLang) =>
      translationRuns.start(await blogModule.findOne({ name: "WN1" }), { OSMUser: "Other" }, { fromLang: "EN", toLang, service: "copy" });

    await openBlogPage();
    await blogPage.openTranslateDialog();
    await startAsOther("DE");
    // the row does not know it yet
    await blogPage.clickTranslate("EN", "DE");
    await blogPage.waitForLastTranslation("EN", "DE", "Started: copy · Other · ");
    should((await blogPage.getTranslateStates())["EN-DE"]).startWith("Translating …");

    // without any click
    await startAsOther("ES");
    await blogPage.waitForLastTranslation("EN", "ES", "Started: copy · Other · ");
    should((await blogPage.getTranslateStates())["EN-ES"]).eql("Waiting");

    finish();
    await blogPage.waitForLastTranslation("EN", "DE", "Last: 2 translated · copy · Other");
    await blogPage.waitForLastTranslation("EN", "ES", "Last: 1 translated · copy · Other");
    should(calls).eql(3);
  });

  it("[BLOG-11.E2] should say why nothing happened if the language was closed meanwhile", async function() {
    await openBlogPage();
    await blogPage.openTranslateDialog();
    const blog = await blogModule.findOne({ name: "WN1" });
    await new Promise((resolve, reject) => blog.setAndSaveIncludingState({ OSMUser: "test" }, { closeDE: true }, (err) => err ? reject(err) : resolve()));
    await blogPage.clickTranslate("EN", "DE");
    await blogPage.waitForLastTranslation("EN", "DE", "Not started: DE can not be edited");
    await blogPage.waitForBackgroundRequests();
    should(await blogPage.getTranslateLockedNote()).eql("Not offered, closed or exported: DE, FR");
    await blogPage.waitForLastTranslation("EN", "DE", "Not started: DE can not be edited");
  });
});
