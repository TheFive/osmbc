


import path from "path";
import fs from "fs";
import nock from "nock";
import sinon from "sinon";
import should from "should";
import testutil from "../testutil.js";
import userModule from "../../model/user.js";
import articleModule from "../../model/article.js";
import blogModule from "../../model/blog.js";
import configModule from "../../model/config.js";
import OsmbcApp from "../../test/PageObjectModel/osmbcApp.js";
import { cmdCtrl } from "../../test/PageObjectModel/page.js";
import { Key } from "selenium-webdriver";

import util from "../../util/util.js";
import linkCheck from "../../util/linkCheck.js";
import config from "../../config.js";

const osmbcLink = util.osmbcLink;


const maxTimer = 20000;



describe("uc.article", function() {
  this.timeout(10000);
  let driver;
  let articleId;
  let osmbcApp;

  beforeEach(async function() {
    nock("https://missingmattermost.example.com/")
      .post(/\/services\/.*/)
      .times(999)
      .reply(200, "ok");

    // nock the test data here, so that nock is known
    // when instancing browser
    nock("https://www.test.de")
      .get("/holla")
      .times(5)
      .reply(200, "OK");
    nock("https://www.test.de")
      .head("/holla")
      .times(5)
      .reply(200, "OK");


    testutil.startServerSync();
    await testutil.clearDB();

    await userModule.createNewUser({ OSMUser: "TheFive", access: "full", language: "DE", langArray: ["DE", "EN"], email: "a@b.c", translationServices: ["copy"] });
    await blogModule.createNewBlog({ OSMUser: "test" }, { name: "blog" });
    await articleModule.createNewArticle({ blog: "blog", collection: "https://www.test.de/holla", markdownDE: "[Text](https://www.test.de/holla) lorem ipsum dolores.", markdownEN: "[Text](https://www.test.de/holla) lerom upsim deloros." });
    await articleModule.createNewArticle({ blog: "blog", collection: "https://www.tst.äd/holla", markdownDE: "[Text](https://www.tst.äd/holla) ist eine gute Referenz." });
    await articleModule.createNewArticle({ blog: "", collection: "https://www.tst.äd/holla", markdownDE: "[Text](https://www.tst.äd/holla) ist eine gute Referenz." });
    const article = await articleModule.createNewArticle({ blog: "blog", collection: "Link1: https://www.test.de/holla and other" });
    articleId = article.id;
    driver = await testutil.getNewDriver("TheFive");
    osmbcApp = new OsmbcApp(driver);
  });
  afterEach(async function() {
    nock.cleanAll();
    await testutil.safeQuit(driver);
    testutil.stopServer();
  });
  describe("Scripting Functions", function() {
    this.timeout(maxTimer);
    beforeEach(async function() {
      await driver.get(osmbcLink("/article/" + articleId));
    });
    it("should isURL work on page", async function() {
      const file =  path.resolve(config.getDirName(), "test", "data", "util.data.json");
      const data = JSON.parse(fs.readFileSync(file));
      const articlePage = osmbcApp.getArticlePage();
      for (const text of data.isURLArray) should(await articlePage.isURLForPageScript(text)).be.True(text);
      for (const text of data.isNoURLArray) should(await articlePage.isURLForPageScript(text)).be.False(text);
    });

    /* eslint-disable mocha/no-synchronous-tests */
    describe("generateMarkdownLink2", function() {
      it("should past normal text without overwrite", async function() {
        const ap = osmbcApp.getArticlePage();

        await ap.fillMarkdownInput("EN", "Text to be inserted.");
        await ap.fillMarkdownInput("EN", ap.getCtrlA());
        await ap.fillMarkdownInput("EN", Key.chord(cmdCtrl, "x"));

        await ap.fillMarkdownInput("EN", "the origin text.");
        await ap.selectAndPasteTextInMarkdown("EN", 0, 0, Key.chord(cmdCtrl, "v"));

        should(await ap.getMarkdownInput("EN")).eql("Text to be inserted.the origin text.");

        await ap.fillMarkdownInput("EN", "the origin text.");
        await ap.selectAndPasteTextInMarkdown("EN", 16, 16, Key.chord(cmdCtrl, "v"));

        should(await ap.getMarkdownInput("EN")).eql("the origin text.Text to be inserted.");

        await ap.fillMarkdownInput("EN", "the origin text.");
        await ap.selectAndPasteTextInMarkdown("EN", 11, 11, Key.chord(cmdCtrl, "v"));

        should(await ap.getMarkdownInput("EN")).eql("the origin Text to be inserted.text.");
      });
      it("should past normal text with overwrite", async function() {
        const ap = osmbcApp.getArticlePage();

        await ap.fillMarkdownInput("EN", "Text with replace");
        await ap.fillMarkdownInput("EN", ap.getCtrlA());
        await ap.fillMarkdownInput("EN", Key.chord(cmdCtrl, "x"));

        await ap.fillMarkdownInput("EN", "ex the origin text.");
        await ap.selectAndPasteTextInMarkdown("EN", 0, 2, Key.chord(cmdCtrl, "v"));

        should(await ap.getMarkdownInput("EN")).eql("Text with replace the origin text.");

        await ap.fillMarkdownInput("EN", "the origin text. TheEnd");
        await ap.selectAndPasteTextInMarkdown("EN", 17, 23, Key.chord(cmdCtrl, "v"));

        should(await ap.getMarkdownInput("EN")).eql("the origin text. Text with replace");

        await ap.fillMarkdownInput("EN", "the origin --change here -- text.");
        await ap.selectAndPasteTextInMarkdown("EN", 11, 27, Key.chord(cmdCtrl, "v"));

        should(await ap.getMarkdownInput("EN")).eql("the origin Text with replace text.");
      });
      it("should should paste link without overwrite", async function() {
        const ap = osmbcApp.getArticlePage();

        await ap.fillMarkdownInput("EN", "https://Link-to-be-insert.ed");
        await ap.fillMarkdownInput("EN", ap.getCtrlA());
        await ap.fillMarkdownInput("EN", Key.chord(cmdCtrl, "x"));

        await ap.fillMarkdownInput("EN", "the origin text.");
        await ap.selectAndPasteTextInMarkdown("EN", 0, 0, Key.chord(cmdCtrl, "v"));
        // should be replaced to a wait on reaction on Browser, unclear what to wait for

        await ap.waitMarkdownInputToBe("EN", "[](https://Link-to-be-insert.ed)the origin text.");

        await ap.fillMarkdownInput("EN", "the origin text.");
        await ap.selectAndPasteTextInMarkdown("EN", 16, 16, Key.chord(cmdCtrl, "v"));
        // should be replaced to a wait on reaction on Browser, unclear what to wait for

        await ap.waitMarkdownInputToBe("EN", "the origin text.[](https://Link-to-be-insert.ed)");

        await ap.fillMarkdownInput("EN", "the origin text.");
        await ap.selectAndPasteTextInMarkdown("EN", 4, 4, Key.chord(cmdCtrl, "v"));

        await ap.waitMarkdownInputToBe("EN", "the [](https://Link-to-be-insert.ed)origin text.");
      });
      it("should return new value if link is inserted with selection", async function() {
        const ap = osmbcApp.getArticlePage();

        await ap.fillMarkdownInput("EN", "https://Link-to-be-insert.ed");
        await ap.fillMarkdownInput("EN", ap.getCtrlA());
        await ap.fillMarkdownInput("EN", Key.chord(cmdCtrl, "x"));

        await ap.fillMarkdownInput("EN", "the origin text.");
        await ap.selectAndPasteTextInMarkdown("EN", 0, 3, Key.chord(cmdCtrl, "v"));

        await ap.waitMarkdownInputToBe("EN", "[the](https://Link-to-be-insert.ed) origin text.");

        await ap.fillMarkdownInput("EN", "the origin text.");
        await ap.selectAndPasteTextInMarkdown("EN", 4, 10, Key.chord(cmdCtrl, "v"));
        // await ap.waitMarkdownInputToBe("EN", "the [origin](https://Link-to-be-insert.ed) text.");
        // was: by waiting error occurs due to timing isshue
        await ap.waitMarkdownInputToBe("EN", "the [origin](https://Link-to-be-insert.ed) text.");

        await ap.fillMarkdownInput("EN", "the origin text.");
        await ap.selectAndPasteTextInMarkdown("EN", 11, 16, Key.chord(cmdCtrl, "v"));

        await ap.waitMarkdownInputToBe("EN", "the origin [text.](https://Link-to-be-insert.ed)");
      });
    });
    /* eslint-enable mocha/no-synchronous-tests */
  });

  describe("Markdown field height", function() {
    this.timeout(maxTimer);
    beforeEach(async function() {
      await driver.get(osmbcLink("/article/" + articleId));
    });
    it("should calculate a new height, if to many lines are used", async function() {
      const articlePage = osmbcApp.getArticlePage();
      await articlePage.fillMarkdownInput("DE", "one line");
      const initialHeight = await articlePage.getMarkdownInputHeight("DE");

      const manyLines = Array.from({ length: 20 }, (_, i) => "line " + (i + 1)).join("\n");
      await articlePage.fillMarkdownInput("DE", manyLines);
      const grownHeight = await articlePage.getMarkdownInputHeight("DE");
      should(grownHeight).be.above(initialHeight * 2);

      await articlePage.fillMarkdownInput("DE", "one line again");
      should(await articlePage.getMarkdownInputHeight("DE")).eql(initialHeight);
    });
  });
  describe("Change Collection", function() {
    this.timeout(maxTimer * 3);
    beforeEach(async function() {
      nock("https://www.test.de").head("/holla").times(99).reply(200, "OK");
      nock("https://www.openstreetmap.org").head("/a_brilliant_map").times(99).reply(200, "result");
      nock("https://www.site.org").head("/didl?query=some").times(99).reply(200, "result");
      nock("https://www.openstreetmap.org").get("/user/Severák/diary/37681").times(99).reply(200, "result");
      nock("https://productforums.google.com").get("/forum/#!topic/map-maker/Kk6AG2v-kzE").times(99).reply(200, "OK");
      await driver.get(osmbcLink("/article/" + articleId));
    });
    afterEach(async function() {
      nock.cleanAll();
    });
    it("should have converted collection correct", async function() {
      const osmbcApp = new OsmbcApp(driver);
      should(await osmbcApp.getArticlePage().getValueFromLinkArea("https://www.test.de/holla")).eql({
        text: "https://www.test.de/holla #(Check for duplicate)",
        warning: true
      });
    });
    it("should ignore brackets in a collection (No Markdown)", async function() {
      const osmbcApp = new OsmbcApp(driver);
      await osmbcApp.getArticlePage().fillCollectionInput("Some collection [link](https://www.openstreetmap.org/a_brilliant_map in Markdown");

      should(await osmbcApp.getArticlePage().getValueFromLinkArea("https://www.openstreetmap.org/a_brilliant_map")).eql({
        text: "https://www.openstreetmap.org/a_brilliant_map",
        warning: false
      });
    });

    it("should work on links with queries", async function() {
      const osmbcApp = new OsmbcApp(driver);
      await osmbcApp.getArticlePage().fillCollectionInput("https://www.site.org/didl?query=some");

      should(await osmbcApp.getArticlePage().getValueFromLinkArea("https://www.site.org/didl?query=some")).eql({
        text: "https://www.site.org/didl?query=some",
        warning: false
      });
    });
    it("should show multiple links from collection", async function() {
      const osmbcApp = new OsmbcApp(driver);
      await osmbcApp.getArticlePage().fillCollectionInput("https://productforums.google.com/forum/#!topic/map-maker/Kk6AG2v-kzE\nhere: https://www.openstreetmap.org/user/Severák/diary/37681");
      should(await osmbcApp.getArticlePage().getValueFromLinkArea("https://productforums.google.com/forum/#!topic/map-maker/Kk6AG2v-kzE")).eql({
        text: "https://productforums.google.com/forum/# . . . v-kzE",
        warning: false
      });
      should(await osmbcApp.getArticlePage().getValueFromLinkArea("https://www.openstreetmap.org/user/Severák/diary/37681")).eql({
        text: "https://www.openstreetmap.org/user/Sever . . . 37681",
        warning: false
      });
    });
    it("should check a typed link once, not every partial link while typing", async function() {
      const typedUrl = "https://www.openstreetmap.org/a_brilliant_map";
      const checkUrl = sinon.spy(linkCheck, "checkLink");
      try {
        // sendKeys types char by char, every keyup redraws the link area
        await osmbcApp.getArticlePage().fillCollectionInput(typedUrl);
        await driver.wait(() => checkUrl.calledWith(typedUrl), 5000);

        const checked = checkUrl.args.map(a => a[0]);
        should(checked.filter(u => u === typedUrl)).have.length(1);
        should(checked.filter(u => u !== typedUrl && typedUrl.startsWith(u))).eql([]);
      } finally {
        checkUrl.restore();
      }
    });
  });
  describe("No translation button", function() {
    this.timeout(maxTimer);
    // the user (DE/EN) sees DE and EN; ES is not shown and stays empty
    it("should fill only the shown empty languages with no translation", async function() {
      let article = await articleModule.findById(articleId);
      article.markdownDE = "Text";
      article.categoryEN = "Picture";
      article.markdownEN = "";
      article.markdownES = "";
      await article.save();
      await driver.get(osmbcLink("/article/" + articleId));
      await osmbcApp.getArticlePage().clickNoTranslationButton();
      article = await articleModule.findById(articleId);
      should(article.markdownDE).eql("Text");
      should(article.markdownEN).eql("no translation");
      should(article.markdownES).eql("");
    });
  });
  describe("onchangeCollection", function() {
    this.timeout(maxTimer * 3);
    beforeEach(async function() {
      await driver.get(osmbcLink("/article/" + articleId));
    });

    it("should show multiple links from collection field under the field", async function() {
      await osmbcApp.getArticlePage().fillCollectionInput("Wumbi told something about https://productforums.google.com/forum/#!topic/map-maker/Kk6AG2v-kzE \n here: https://www.openstreetmap.org/user/Severák/diary/37681");

      should(await osmbcApp.getArticlePage().getValueFromLinkArea("https://productforums.google.com/forum/#!topic/map-maker/Kk6AG2v-kzE")).eql({
        text: "https://productforums.google.com/forum/# . . . v-kzE",
        warning: false
      });
      should(await osmbcApp.getArticlePage().getValueFromLinkArea("https://www.openstreetmap.org/user/Severák/diary/37681")).eql({
        text: "https://www.openstreetmap.org/user/Sever . . . 37681",
        warning: false
      });
    });
  });

  describe("onchangeMarkdown", function() {
    this.timeout(maxTimer * 3);
    beforeEach(async function() {
      await driver.get(osmbcLink("/article/" + articleId));
    });
    it("should warn on double links", async function() {
      await osmbcApp.getArticlePage().fillMarkdownInput("DE", "https://a.link is referenced tiwce https://a.link");
      const warning = await osmbcApp.getArticlePage().getWarningMessage("DE");
      should(warning).equal("Link https://a.link is used twice in markdown");
    });
    it("should warn if no link is used", async function() {
      await osmbcApp.getArticlePage().fillMarkdownInput("DE", "[](https://notincollection.link) text with no link");
      const warning = await osmbcApp.getArticlePage().getWarningMessage("DE");
      should(warning).equal("Please use a link from collection in article.");
    });
    it("[ART-02] should show HTML in a warning as text", async function() {
      await osmbcApp.getArticlePage().fillMarkdownInput("DE", "[a long link text with <u>HTML</u> in it, too long](https://www.test.de/holla)");
      should(await osmbcApp.getArticlePage().getWarningMessage("DE")).containEql("&lt;u&gt;HTML");

      await osmbcApp.getArticlePage().fillMarkdownInput("DE", "https://www.test.de/<u>x</u> and https://www.test.de/holla");
      should(await osmbcApp.getArticlePage().getWarningMessage("DE")).containEql("https://www.test.de/&lt;u&gt;x&lt;/u");
    });
    it("[Q-SEC-05.2] should take only the address of a language flag into the preview", async function() {
      const address = "data:image/png,x\" onerror=\"window.attack=1";
      const flags = await configModule.getConfigObject("languageflags");
      await flags.setAndSave({ OSMUser: "TheFive" }, {
        version: flags.version,
        yaml: `flagtest: '${address}'\nemoji:\n  flagtest: F\nshortcut:\n`
      });
      await driver.get(osmbcLink("/article/" + articleId));
      await osmbcApp.getArticlePage().fillMarkdownInput("DE", "A flag :flagtest: here");
      const images = await osmbcApp.getArticlePage().getPreviewImages("DE");
      should(images).have.length(1);
      should(images[0].src).startWith("data:image/png,x");
      should(images[0].attributes).eql(["src"]);
    });
    it("[Q-SEC-05.7] should show the description of a category as text", async function() {
      const description = await configModule.getConfigObject("categorydescription");
      await description.setAndSave({ OSMUser: "TheFive" }, {
        version: description.version,
        yaml: "Imports: 'Imports <b>and</b> <img src=x onerror=\"window.attack=1\"> more'\n"
      });
      await driver.get(osmbcLink("/article/" + articleId));
      await osmbcApp.getArticlePage().selectCategory("Imports");
      should(await osmbcApp.getArticlePage().getCategoryHint()).eql("Imports <b>and</b> <img src=x onerror=\"window.attack=1\"> more");
    });
    it("should handle issue '#1063'", async function() {
      await osmbcApp.getArticlePage().fillMarkdownInput("DE", "bevor er die Ergebnisse über JOSM (mit dem [PicLayer](https://www.test.de/holla)-Plugin) auf");
      const warning = await osmbcApp.getArticlePage().getWarningMessage("DE");
      should(warning).equal("Please use a link from collection in article.");
    });
  });

  describe("Comments", function() {
    it("should add and change a comment of an article", async function() {
      await driver.get(osmbcLink("/article/1"));
      const articlePage = osmbcApp.getArticlePage();
      await articlePage.fillCommentInput("Add a test comment");
      await articlePage.clickAddComment();




      let article = await articleModule.findById(1);

      should(article.commentList.length).eql(1);
      should(article.commentList[0].text).eql("Add a test comment");
      should(article.commentList[0].user).eql("TheFive");

      await articlePage.editComment(0, "And Change It");

      article = await articleModule.findById(1);

      should(article.commentList.length).eql(1);
      should(article.commentList[0].text).eql("And Change It");
      should(article.commentList[0].user).eql("TheFive");
    });
  });
  describe("Translate feedback", function() {
    this.timeout(maxTimer);
    it("should replace the menu entry with a done mark after translating", async function() {
      const article = await articleModule.createNewArticle({ blog: "blog", markdownDE: "Text DE" });
      const articlePage = osmbcApp.getArticlePage();
      await articlePage.open(osmbcLink("/article/" + article.id));
      await articlePage.translateWithMenu("DE", "EN", "copy");
      await articlePage.waitMarkdownInputToBe("EN", "Text DE");

      should(await articlePage.getTranslateMenuState("DE", "EN", "copy")).eql({ entryShown: false, doneShown: true });
    });
  });
  describe("Translate", function() {
    this.timeout(maxTimer);
    async function openWithDeepl() {
      const user = await userModule.findOne({ OSMUser: "TheFive" });
      user.translationServices = ["deeplPro"];
      await user.save();
      const article = await articleModule.createNewArticle({ blog: "blog", markdownDE: "Text DE" });
      const articlePage = osmbcApp.getArticlePage();
      await articlePage.open(osmbcLink("/article/" + article.id));
      return articlePage;
    }
    it("[ART-03] should show that the translation runs", async function() {
      nock("https://api.deepl.com").post("/v2/translate").delay(1500)
        .reply(200, { translations: [{ text: "<p>Text EN</p>" }] });
      const articlePage = await openWithDeepl();
      should(await articlePage.getTranslateControl("DE", "EN")).eql({ label: "Translate DE->EN", active: true });
      await articlePage.translateWithMenu("DE", "EN", "deeplPro");
      should(await articlePage.getTranslateControl("DE", "EN")).eql({ label: "Translating …", active: false });
      await articlePage.waitMarkdownInputToBe("EN", "Text EN");
    });
    it("[ART-03.E4] should say at the text field why DeepL failed, and translate on the next try", async function() {
      nock("https://api.deepl.com").post("/v2/translate").reply(456, { message: "Quota exceeded" });
      const articlePage = await openWithDeepl();
      await articlePage.translateWithMenu("DE", "EN", "deeplPro");
      should(await articlePage.waitForTranslationError("EN"))
        .eql("Translation from DE failed: Request failed with status code 456 Quota exceeded");
      should(await articlePage.getMarkdownInput("EN")).eql("");
      should(await articlePage.getTranslateControl("DE", "EN")).eql({ label: "Translate DE->EN", active: true });

      nock("https://api.deepl.com").post("/v2/translate").reply(200, { translations: [{ text: "<p>Text EN</p>" }] });
      await articlePage.translateWithMenu("DE", "EN", "deeplPro");
      await articlePage.waitMarkdownInputToBe("EN", "Text EN");
      should(await articlePage.isTranslationErrorShown("EN")).be.False();
    });
    it("[ART-03.E5] should not take the login page for a translation", async function() {
      const articlePage = await openWithDeepl();
      await driver.manage().deleteAllCookies();
      await articlePage.translateWithMenu("DE", "EN", "deeplPro");
      should(await articlePage.waitForTranslationError("EN")).startWith("Translation from DE failed: ");
      should(await articlePage.getMarkdownInput("EN")).eql("");
    });
    it("should call and translate an article", async function() {
      // The Translate menu lists only the user's configured services.
      // The server runs in this process, so nock catches its call to DeepL
      // (config.test.yaml has a fake DeeplProConfig authKey).
      const user = await userModule.findOne({ OSMUser: "TheFive" });
      user.translationServices = ["deeplPro"];
      await user.save();
      nock("https://api.deepl.com")
        .post("/v2/translate", body => body.source_lang === "DE" && body.target_lang === "EN")
        .reply(200, { translations: [{ detected_source_language: "DE", text: "<p>English <b>text</b></p>" }] });
      const article = await articleModule.findById(articleId);
      article.markdownDE = "Deutscher *Text*";
      await article.save();
      await driver.get(osmbcLink("/article/" + articleId));

      const articlePage = osmbcApp.getArticlePage();
      await articlePage.translateWithMenu("DE", "EN", "deeplPro");
      await articlePage.waitMarkdownInputToBe("EN", "English **text**");
      await articlePage.clickSave();

      const saved = await articleModule.findById(articleId);
      should(saved.markdownEN).eql("English **text**");
      should(saved.markdownDE).eql("Deutscher *Text*");
    });
  });
});

