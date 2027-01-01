



import should from "should";
import { readFileSync } from "fs";
import { resolve } from "path";
import config from "../../config.js";
import userModule from "../../model/user.js";
import configModule from "../../model/config.js";
import { guestCollectHint } from "../../model/guestCollectHint.js";

import testutil from "../testutil.js";
import OsmbcApp from "../PageObjectModel/osmbcApp.js";
import util from "../../util/util.js";

import { By } from "selenium-webdriver";

const osmbcLink = util.osmbcLink;




const maxTimer = 50000;


describe("uc/config", function() {
  this.timeout(maxTimer);
  let driver = null;

  beforeEach(async function() {
    await testutil.clearDB();
    await userModule.createNewUser({ OSMUser: "TheFive", access: "full", language: "DE" });
    testutil.startServerSync();
    driver = await testutil.getNewDriver("TheFive");
  });
  afterEach(async function() {
    await testutil.safeQuit(driver);
    testutil.stopServer();
  });
  it("should not save wrong yaml and keep the input", async function() {
    const configPage = new OsmbcApp(driver).getConfigPage();
    await configPage.open("calendartranslation");
    should(await configPage.getPreviewTable()).eql("Wo Was Wann Land\nMunich OpenStreetMap Default Meeting online 2015-12-15 Germany");
    const wrongYaml = '"town":\n  "DE": "WW"\n"title":\n  "DE": "WA"\n"date":\n  "DE": "WNN"\n  "country":\n  "DE": "LL"';
    await configPage.setYaml(wrongYaml);
    await configPage.clickOK();
    should(await configPage.getErrors()).eql(["Not saved:", "Line 8, column 4: duplicated mapping key"]);
    should(await configPage.getYaml()).eql(wrongYaml);
    // preview still shows the stored state
    should(await configPage.getPreviewTable()).eql("Wo Was Wann Land\nMunich OpenStreetMap Default Meeting online 2015-12-15 Germany");
  });

  it("should not overwrite a change saved in the meantime", async function() {
    const configPage = new OsmbcApp(driver).getConfigPage();
    await configPage.open("calendartranslation");
    const cf = await configModule.getConfigObject("calendartranslation");
    await cf.setAndSave({ OSMUser: "Other" }, { version: cf.version, yaml: '"town":\n  "DE": "Other"' });
    await configPage.setYaml('"town":\n  "DE": "Mine"');
    await configPage.clickOK();
    should((await configPage.getErrors())[0]).startWith("Not saved: someone else changed this configuration");
    should(await configPage.getYaml()).eql('"town":\n  "DE": "Mine"');
    should(configModule.getConfig("calendartranslation").town).eql({ DE: "Other" });
  });

  it("should open and save calendartranslation", async function() {
    const configPage = new OsmbcApp(driver).getConfigPage();
    await configPage.open("calendartranslation");
    should(await configPage.getPreviewTable()).eql("Wo Was Wann Land\nMunich OpenStreetMap Default Meeting online 2015-12-15 Germany");
    await configPage.setYaml('"town":\n  "DE": "WW"\n"title":\n  "DE": "WA"\n"date":\n  "DE": "WNN"\n"country":\n  "DE": "LL"');
    await configPage.clickOK();
    should(await configPage.getErrors()).eql([]);
    should(await configPage.getPreviewTable()).eql("WW WA WNN LL\nMunich OpenStreetMap Default Meeting online 2015-12-15 Germany");
  });
  it("should open and save eventsfilter", async function() {
    await driver.get(osmbcLink("/config/eventsfilter"));
    const textElement = await driver.findElement(By.css("table#resulttable"));
    should(await textElement.getText()).eql("Value DE\ndaysAfterBlogStart 4\nduration 14\nbig_duration 21\nus");
  });

  it("[ADM-02] should render languageflags preview images for https, wp-content and legacy wp-uploads paths", async function() {
    const cf = await configModule.getConfigObject("languageflags");
    await cf.setAndSave({ OSMUser: "TheFive" }, {
      version: cf.version,
      yaml: "test_https: https://example.org/xx.svg\ntest_content: /wp-content/uploads/2024/01/xx.svg\ntest_uploads: /wp-uploads/2016/01/xx.svg\n"
    });
    await driver.get(osmbcLink("/config/languageflags"));
    const images = await driver.findElements(By.css("img.img-thumbnail"));
    const srcs = await Promise.all(images.map((img) => img.getAttribute("src")));
    should(srcs).containEql("https://example.org/xx.svg");
    should(srcs).containEql("https://weeklyosm.eu/wp-content/uploads/2024/01/xx.svg");
    should(srcs).containEql("https://weeklyosm.eu/wp-content/uploads/2016/01/xx.svg");
  });

  it("[ADM-02] should render /images/ emoji config values as preview images (#1197)", async function() {
    const lf = await configModule.getConfigObject("languageflags");
    await lf.setAndSave({ OSMUser: "TheFive" }, {
      version: lf.version,
      yaml: "emoji:\n  test_images: /images/language-icons/xx.svg\nshortcut:\n  test_images: \":-)\"\n"
    });
    await driver.get(osmbcLink("/config/languageflags"));
    const images = await driver.findElements(By.css("img"));
    const srcs = await Promise.all(images.map((img) => img.getAttribute("src")));
    should(srcs.some((src) => src.endsWith("/images/language-icons/xx.svg"))).be.true();
  });

  it("[ADM-02] should render languageflags emoji preview without crashing on a null emoji value", async function() {
    const lf = await configModule.getConfigObject("languageflags");
    await lf.setAndSave({ OSMUser: "TheFive" }, {
      version: lf.version,
      yaml: "emoji:\n  test_null:\nshortcut:\n"
    });
    await driver.get(osmbcLink("/config/languageflags"));
    const source = await driver.getPageSource();
    should(source).not.containEql("Cannot read properties of null");
    should(source).containEql("Emoji´s Preview");
  });

  it("[ADM-02] should render languageflags preview without crashing on a null flag value", async function() {
    const cf = await configModule.getConfigObject("languageflags");
    await cf.setAndSave({ OSMUser: "TheFive" }, {
      version: cf.version,
      yaml: "test_null:\n"
    });
    await driver.get(osmbcLink("/config/languageflags"));
    const source = await driver.getPageSource();
    should(source).not.containEql("Cannot read properties of null");
    should(source).containEql("Flag Preview");
    const keys = await Promise.all((await driver.findElements(By.css(".col-sm-2 span"))).map((s) => s.getText()));
    should(keys).containEql("test_null");
  });

  it("should render slacknotification preview without crashing on a null channel or null entry", async function() {
    const cf = await configModule.getConfigObject("slacknotification");
    // setAndSave rejects a missing channel, store it like old data
    cf.yaml = cf.yaml + "\n- slack: osmde\n  channel:\n\n- \n";
    await new Promise((resolve, reject) => cf.save((err) => err ? reject(err) : resolve()));
    await driver.get(osmbcLink("/config/slacknotification"));
    const source = await driver.getPageSource();
    should(source).not.containEql("Cannot read properties of null");
    should(source).containEql("(invalid entry)");
  });

  it("should show the article notification keys of each channel (#1170)", async function() {
    const cf = await configModule.getConfigObject("slacknotification");
    await cf.setAndSave({ OSMUser: "TheFive" }, {
      version: cf.version,
      yaml: "- slack: osmde\n  channel: \"#guests\"\n  notifyNewCollection: guest\n  notifyCollectionChange: guest\n  notifyGuestTextChange: true\n" +
        "- slack: osmde\n  channel: \"#editors\"\n  notifyNewCollection: editor\n"
    });
    await driver.get(osmbcLink("/config/slacknotification"));
    const rows = await driver.findElements(By.css("#resulttable tbody tr"));
    should(rows.length).eql(2);
    const cells = async (row) => Promise.all((await row.findElements(By.css("td"))).map(td => td.getText()));
    should((await cells(rows[0])).slice(0, 5)).eql(["osmde", "#guests", "guest", "guest", "true"]);
    should((await cells(rows[1])).slice(0, 5)).eql(["osmde", "#editors", "editor", "(as New Submissions)", ""]);
  });

  it("should render the site header without crashing on a null helpmenu entry", async function() {
    const cf = await configModule.getConfigObject("helpmenu");
    await cf.setAndSave({ OSMUser: "TheFive" }, {
      version: cf.version,
      yaml: cf.yaml + "\n- \n"
    });
    await driver.get(osmbcLink("/osmbc.html"));
    const source = await driver.getPageSource();
    should(source).not.containEql("Cannot read properties of null");
    should(await driver.findElement(By.id("helpDropdown"))).ok();
  });

  describe("form editor", function() {
    it("should edit votes in the form and keep keys the form does not know", async function() {
      const cf = await configModule.getConfigObject("votes");
      await cf.setAndSave({ OSMUser: "TheFive" }, { version: cf.version, yaml: cf.yaml.replace("- name: pro\n", "- name: pro\n  weight: 3\n") });
      const configPage = new OsmbcApp(driver).getConfigPage();
      await configPage.open("votes");
      should(await configPage.getWarnings()).eql(['Entry 1: "weight" is not used by OSMBC']);
      should(await configPage.isFormTabActive()).be.true();
      should(await configPage.countFormRows()).eql(4);
      should(await configPage.getFormValue(0, 0)).eql("pro");
      should(await configPage.getFormValue(0, 3)).be.true();
      should(await configPage.getFormValue(2, 3)).be.false();

      await configPage.setFormValue(3, 5, "Do it now");
      await configPage.clickAddEntry();
      await configPage.setFormValue(4, 0, "new");
      await configPage.setFormValue(4, 3, true);
      await configPage.clickFormRowButton(4, "Move up");
      await configPage.clickSave();

      should(await configPage.getErrors()).eql([]);
      const votes = configModule.getConfig("votes");
      should(votes.map(v => v.name)).eql(["pro", "unpublish", "fav", "new", "doit"]);
      should(votes[0].weight).eql(3);
      should(votes[3]).eql({ name: "new", displayAtTop: true });
      should(votes[4]).eql({ name: "doit", description: "Do it now" });
      // fields left empty are not written
      should((await configModule.getConfigObject("votes")).yaml).not.containEql("color");
    });

    it("should keep the form input when the server rejects it", async function() {
      const before = (await configModule.getConfigObject("slacknotification")).yaml;
      const configPage = new OsmbcApp(driver).getConfigPage();
      await configPage.open("slacknotification");
      await configPage.setFormValue(0, 1, "osmbcarticle");
      await configPage.clickSave();
      should(await configPage.getErrors()).eql(["Not saved:", "Entry 1, channel: must start with #"]);
      should(await configPage.isFormTabActive()).be.true();
      should(await configPage.getFormValue(0, 1)).eql("osmbcarticle");
      should((await configModule.getConfigObject("slacknotification")).yaml).eql(before);
    });

    it("[ADM-02] should set whose changes a channel reports, not set stays not set", async function() {
      const cf = await configModule.getConfigObject("slacknotification");
      await cf.setAndSave({ OSMUser: "TheFive" }, {
        version: cf.version,
        yaml: "- slack: osmde\n  channel: \"#a\"\n  notifyNewCollection: true\n- slack: osmde\n  channel: \"#b\"\n  notifyNewCollection: guest\n"
      });
      const configPage = new OsmbcApp(driver).getConfigPage();
      await configPage.open("slacknotification");
      should(await configPage.getFormValue(0, 2)).eql("true");
      should(await configPage.getFormValue(1, 2)).eql("guest");
      should(await configPage.getFormValue(0, 3)).eql("");
      await configPage.setFormValue(0, 2, "editor");
      await configPage.setFormValue(1, 3, "false");
      await configPage.clickSave();
      should(await configPage.getErrors()).eql([]);
      should(configModule.getConfig("slacknotification")).eql([
        { slack: "osmde", channel: "#a", notifyNewCollection: "editor" },
        { slack: "osmde", channel: "#b", notifyNewCollection: "guest", notifyCollectionChange: false }
      ]);
    });

    it("[ADM-02] should edit the translations offered by Translate Blog", async function() {
      const configPage = new OsmbcApp(driver).getConfigPage();
      await configPage.open("blogtranslation");
      should(await configPage.countFormRows()).eql(1);
      should(await configPage.getFormValue(0, 0)).eql("active");
      await configPage.setFormValue(0, 1, "EN");
      await configPage.clickAddEntry();
      await configPage.setFormValue(1, 0, "EN");
      await configPage.setFormValue(1, 1, "DE, ES");
      await configPage.clickFormRowButton(1, "Move up");
      await configPage.clickSave();
      should(await configPage.getErrors()).eql([]);
      const saved = [{ from: "EN", to: ["DE", "ES"] }, { from: "active", to: "EN" }];
      should(configModule.getConfig("blogtranslation")).eql(saved);
      should(await configPage.getFormValue(0, 1)).eql("DE, ES");

      // an unknown language is refused, the input stays
      await configPage.setFormValue(0, 1, "DE, XX");
      await configPage.clickSave();
      should((await configPage.getErrors())[1]).startWith("blogtranslation, entry 1");
      should(await configPage.getFormValue(0, 1)).eql("DE, XX");
      should(configModule.getConfig("blogtranslation")).eql(saved);
    });

    it("[ADM-02] should switch the hint for guests off by emptying all texts", async function() {
      const configPage = new OsmbcApp(driver).getConfigPage();
      await configPage.open("guestcollecthint");
      for (let row = 0; row < await configPage.countFormRows(); row++) await configPage.setFormValue(row, 1, "");
      await configPage.clickSave();
      should(await configPage.getErrors()).eql([]);
      should(configModule.getConfig("guestcollecthint")).eql({});
      should(guestCollectHint("DE")).eql("");
    });

    it("[ADM-02] should edit links, headings and dividers of the help menu", async function() {
      const yaml = "- [OSMBC, header]\n- [\"Vision & Rules, all\", ~/wiki/rules]\n- '---'\n- [Changes, https://example.org/c]\n";
      const cf = await configModule.getConfigObject("helpmenu");
      await cf.setAndSave({ OSMUser: "TheFive" }, { version: cf.version, yaml });
      const configPage = new OsmbcApp(driver).getConfigPage();
      await configPage.open("helpmenu");
      should(await Promise.all([0, 1, 2, 3].map((row) => configPage.getFormValue(row, 0)))).eql(["heading", "link", "divider", "link"]);
      should(await configPage.isFormFieldVisible(0, 1)).be.true();
      should(await configPage.isFormFieldVisible(0, 2)).be.false();
      should(await configPage.isFormFieldVisible(2, 1)).be.false();

      // a new link without address is refused, the input stays
      await configPage.clickAddEntry();
      await configPage.setFormValue(4, 1, "More");
      await configPage.clickSave();
      should((await configPage.getErrors())[1]).startWith("Entry 5: must be a link");
      should(await configPage.getFormValue(4, 1)).eql("More");

      await configPage.setFormValue(4, 0, "heading");
      should(await configPage.isFormFieldVisible(4, 2)).be.false();
      await configPage.clickFormRowButton(4, "Move up");
      await configPage.clickSave();
      should(await configPage.getErrors()).eql([]);
      should(await configPage.getYaml()).eql("- [OSMBC, header]\n- ['Vision & Rules, all', ~/wiki/rules]\n- ---\n- [More, header]\n- [Changes, https://example.org/c]\n");
      should(configModule.getConfig("helpmenu")).eql([["OSMBC", "header"], ["Vision & Rules, all", "~/wiki/rules"], "---", ["More", "header"], ["Changes", "https://example.org/c"]]);
    });

    it("should not send a form with a key used twice", async function() {
      const configPage = new OsmbcApp(driver).getConfigPage();
      await configPage.open("categorydescription");
      const firstKey = await configPage.getFormValue(0, 0);
      await configPage.setFormValue(1, 0, firstKey);
      await configPage.clickSave({ expectBlocked: true });
      should(await configPage.getFormProblems()).eql([`Category (EN) "${firstKey}" is used twice`]);
    });

    it("[ADM-02.E2] should refuse a wrong country code and drop the old switch for flags", async function() {
      const ef = await configModule.getConfigObject("eventsfilter");
      await ef.setAndSave({ OSMUser: "TheFive" }, { version: ef.version, yaml: "DE:\n  duration: 14\n  enableCountryFlags: true\n" });
      const configPage = new OsmbcApp(driver).getConfigPage();
      await configPage.open("eventsfilter");
      await configPage.setFormValue(0, 4, "USA");
      await configPage.clickSave();
      should(await configPage.getErrors()).eql(["Not saved:", "DE, excludeCountries: must be two-letter country codes like us or gb, not USA"]);
      await configPage.setFormValue(0, 4, "US, gb");
      await configPage.clickSave();
      should(await configPage.getErrors()).eql([]);
      should(configModule.getConfig("eventsfilter")).eql({ DE: { duration: 14, excludeCountries: "US, gb" } });
    });

    it("should edit translations in the language grid", async function() {
      const before = configModule.getConfig("calendartranslation");
      const configPage = new OsmbcApp(driver).getConfigPage();
      await configPage.open("calendartranslation");
      const headers = await configPage.getFormHeaders();
      const de = headers.indexOf("DE");
      should(de).above(0);
      should(await configPage.getFormValue(0, 0)).eql("town");
      await configPage.setFormValue(0, de, "Ort");
      await configPage.clickSave();
      should(await configPage.getErrors()).eql([]);
      const after = configModule.getConfig("calendartranslation");
      should(after.town.DE).eql("Ort");
      should(after.town.EN).eql(before.town.EN);
      should(after.locationNoTranslation).eql(before.locationNoTranslation);
    });

    it("should load the default into the YAML editor", async function() {
      const configPage = new OsmbcApp(driver).getConfigPage();
      await configPage.open("votes");
      await configPage.setYaml("- name: x");
      await configPage.clickLoadDefault();
      should(await configPage.getYaml()).eql(readFileSync(resolve(config.getDirName(), "data", "votes.yaml"), "utf8"));
    });
  });
});
