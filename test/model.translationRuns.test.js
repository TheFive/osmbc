import should from "should";
import nock from "nock";
import sinon from "sinon";

import testutil from "./testutil.js";
import db from "../model/db.js";
import articleModule from "../model/article.js";
import blogModule from "../model/blog.js";
import configModule from "../model/config.js";
import logModule from "../model/logModule.js";
import translator from "../model/translator.js";
import translationRuns from "../model/translationRuns.js";
import { blogTranslationOffer } from "../model/blogTranslate.js";
import { targetsBySource, translationRulesProblem } from "../model/translationRules.js";

const user = { OSMUser: "Test" };
const articles = [
  { blog: "WN1", title: "a", id: 1, markdownEN: "Text" },
  { blog: "WN1", title: "b", id: 2, markdownEN: "Text", markdownES: "Texto" },
  { blog: "WN1", title: "c", id: 3, markdownEN: "no translation" },
  { blog: "WN1", title: "d", id: 4 },
  { blog: "WN1", title: "e", id: 5, categoryEN: "Upcoming Events", markdownEN: "Calendar" },
  { blog: "WN1", title: "f", id: 6, categoryEN: "--unpublished--", markdownEN: "Text" },
  { blog: "WN1", title: "g", id: 7, markdownEN: "Text" }
];

const query = (sql, params = []) => new Promise((resolve, reject) => {
  db.query(sql, params, (err, result) => err ? reject(err) : resolve(result));
});

async function loadBlog(blogData) {
  await query("delete from translationrun");
  await testutil.importData({ clear: true, blog: [{ name: "WN1", status: "edit", ...blogData }], article: articles });
  const blog = await blogModule.findOne({ name: "WN1" });
  await new Promise((resolve, reject) => blog.calculateStatus((err) => err ? reject(err) : resolve()));
  return blog;
}

async function translate(blog, fromLang, toLang, service = "copy") {
  const { finished } = await translationRuns.start(blog, user, { fromLang, toLang, service });
  return finished;
}

describe("model/translationRuns", function() {
  before(async function() { await testutil.clearDB(); });
  afterEach(function() {
    sinon.restore();
    nock.cleanAll();
  });

  it("[BLOG-11] should announce exactly the number of texts it then translates", async function() {
    const blog = await loadBlog();
    should(blog.countToTranslate("EN", "ES")).eql(2);
    should(await translate(blog, "EN", "ES")).have.properties({ state: "done", translated: 2, failed: 0 });
    should(await translate(blog, "EN", "ES")).have.properties({ state: "done", translated: 0, failed: 0 });
  });

  it("[BLOG-11.1] should keep the last run with user, time and result", async function() {
    const blog = await loadBlog();
    await translate(blog, "EN", "ES");
    await translate(blog, "EN", "ES");
    const runs = await translationRuns.lastRuns("WN1");
    should(runs.length).eql(1);
    should(runs[0]).have.properties({ fromLang: "EN", toLang: "ES", service: "copy", user: "Test", state: "done", translated: 0 });
    should(new Date(runs[0].finishedAt).getTime()).be.approximately(Date.now(), 10000);
  });

  it("[BLOG-11.1] should keep the run of the automatic translation too", async function() {
    const blog = await loadBlog();
    const err = await new Promise((resolve) =>
      translationRuns.runAndWait(blog, { OSMUser: "autotranslate" }, { fromLang: "EN", toLang: "ES", service: "copy" }, resolve));
    should(err).not.be.ok();
    should((await translationRuns.lastRuns("WN1"))[0]).have.properties({ user: "autotranslate", state: "done", translated: 2 });
  });

  it("[BLOG-11] should work on one language of a blog after the other", async function() {
    let atOnce = 0;
    let most = 0;
    sinon.stub(translator.copy, "translate").callsFake((options, callback) => {
      most = Math.max(most, ++atOnce);
      setTimeout(() => { atOnce--; callback(null, options.text); }, 5);
    });
    const blog = await loadBlog();
    const results = await Promise.all(["DE", "ES", "FR"].map((lang) => translate(blog, "EN", lang)));
    should(results.map((r) => r.translated)).eql([3, 2, 3]);
    should(most).eql(1);
  });

  it("[BLOG-11.E3] should go on after a failed article and keep the reason", async function() {
    const blog = await loadBlog();
    nock("https://api.deepl.com").post("/v2/translate").reply(456, { message: "Quota exceeded" });
    nock("https://api.deepl.com").post("/v2/translate").reply(200, { translations: [{ text: "<p>Texto</p>" }] });
    should(await translate(blog, "EN", "ES", "deeplPro")).have.properties({ state: "done", translated: 1, failed: 1 });
    const [run] = await translationRuns.lastRuns("WN1");
    should(run.problems.length).eql(1);
    should(run.problems[0]).have.properties({ articleId: "1", title: "a" });
    run.problems[0].message.should.containEql("Quota exceeded");
    run.problems[0].message.should.not.containEql("undefined");
    should((await articleModule.findById(1)).commentList[0].text).eql("Problem with translation");
  });

  it("[BLOG-11.E2] should refuse a closed target language", async function() {
    const blog = await loadBlog({ closeES: true });
    await translate(blog, "EN", "ES").should.be.rejectedWith({ status: 409, message: "ES can not be edited" });
  });

  it("[BLOG-11.E2] should keep why a waiting run was stopped", async function() {
    const blog = await loadBlog();
    const first = translate(blog, "EN", "DE");
    const second = translate(blog, "EN", "ES");
    sinon.stub(blogModule, "findOne").resolves(new blogModule.Class({ name: "WN1", status: "edit", closeDE: true, closeES: true }));
    await Promise.all([first, second]);
    const run = (await translationRuns.lastRuns("WN1")).find((r) => r.toLang === "ES");
    should(run).have.properties({ state: "stopped", message: "ES can not be edited" });
  });

  it("[BLOG-11.E4] should refuse unknown languages and services without a trace", async function() {
    const blog = await loadBlog();
    await translate(blog, "EN", "XX").should.be.rejectedWith({ status: 400 });
    await translate(blog, "constructor", "ES").should.be.rejectedWith({ status: 400 });
    await translate(blog, "EN", "EN").should.be.rejectedWith({ status: 400 });
    await translate(blog, "EN", "ES", "deepl").should.be.rejectedWith({ status: 400 });
    await translate(blog, "EN", "ES", "deeplUsage").should.be.rejectedWith({ status: 400 });
    const entries = await logModule.find({ table: "blog" });
    should(entries.filter((entry) => entry.property.startsWith("translation"))).eql([]);
  });

  it("[BLOG-11.E5] should show a run without a sign of life as interrupted and allow a new one", async function() {
    const blog = await loadBlog();
    await translate(blog, "EN", "ES");
    const old = JSON.stringify({ state: "running", heartbeatAt: new Date(Date.now() - 10 * 60 * 1000).toISOString() });
    await query("update translationrun set data = data || $1", [old]);
    should((await translationRuns.lastRuns("WN1"))[0].state).eql("interrupted");
    should((await translate(blog, "EN", "ES")).state).eql("done");
  });

  it("[BLOG-11.E6] should keep the text of an editor who saves during the translation", async function() {
    const blog = await loadBlog();
    let first = true;
    sinon.stub(translator.copy, "translate").callsFake(async (options, callback) => {
      if (first) {
        first = false;
        const article = await articleModule.findById(1);
        article.markdownES = "by hand";
        await article.save();
      }
      callback(null, options.text);
    });
    should(await translate(blog, "EN", "ES")).have.properties({ translated: 1, failed: 0 });
    should((await articleModule.findById(1)).markdownES).eql("by hand");
  });

  it("[BLOG-11.E6] should translate although an editor saves another field meanwhile", async function() {
    const blog = await loadBlog();
    sinon.stub(translator.copy, "translate").callsFake(async (options, callback) => {
      const article = await articleModule.findById(1);
      article.title = "new title " + article.version;
      await article.save();
      callback(null, options.text);
    });
    should(await translate(blog, "EN", "ES")).have.properties({ translated: 2, failed: 0 });
    const article = await articleModule.findById(1);
    should(article.markdownES).eql("Text");
    article.title.should.startWith("new title");
  });

  it("[BLOG-11.E7] should refuse the same pair while it is being translated", async function() {
    const blog = await loadBlog();
    // the first run waits in its first text until the second start was answered
    let goOn;
    const secondAnswered = new Promise((resolve) => { goOn = resolve; });
    sinon.stub(translator.copy, "translate").callsFake((options, callback) => {
      secondAnswered.then(() => callback(null, options.text));
    });
    const job = { fromLang: "EN", toLang: "ES", service: "copy" };
    const { finished } = await translationRuns.start(blog, user, job);
    try {
      await translationRuns.start(blog, user, job).should.be.rejectedWith({ status: 409 });
    } finally {
      goOn();
    }
    should((await finished).translated).eql(2);
  });

  describe("offered languages", function() {
    const show = (targets) => [...targets].map(([from, langs]) => from + ">" + langs.join(","));

    it("[BLOG-11.2] should offer every translation between active languages by default", function() {
      const rules = configModule.getConfig("blogtranslation");
      should(show(targetsBySource(rules, ["DE", "EN", "ES"]))).eql(["DE>EN,ES", "EN>DE,ES", "ES>DE,EN"]);
    });
    it("[BLOG-11.2] should follow the configuration, the first rule first", function() {
      const viaEnglish = [{ from: "EN", to: "active" }, { from: "active", to: "EN" }];
      should(show(targetsBySource(viaEnglish, ["DE", "EN", "ES"]))).eql(["EN>DE,ES", "DE>EN", "ES>EN"]);
      should(show(targetsBySource([{ from: ["DE", "EN"], to: "FR" }], []))).eql(["DE>FR", "EN>FR"]);
      should(show(targetsBySource([{ from: "PT", to: "BR" }, { from: "PT", to: ["BR", "EN"] }], []))[0]).startWith("PT>").and.containEql("EN");
    });
    it("[BLOG-11.E2] should list closed languages instead of offering them", async function() {
      const blog = await loadBlog({ closeES: true });
      const offer = blogTranslationOffer(blog, new Map([["EN", ["DE", "ES"]], ["DE", ["ES"]]]), []);
      should(offer).eql({ sources: [{ from: "EN", pairs: [{ from: "EN", to: "DE", count: 3, run: null }] }], locked: ["ES"] });
    });
    it("[ADM-02] should refuse a wrong configuration and keep the old one in use", async function() {
      await testutil.clearDB();
      should(translationRulesProblem([{ from: "active", to: "XX" }])).startWith("blogtranslation, entry 1");
      should(translationRulesProblem({ from: "active" })).be.String();
      const before = configModule.getConfig("blogtranslation");
      const object = await configModule.getConfigObject("blogtranslation");
      await object.setAndSave(user, { yaml: "- from: active\n  to: XX" }).should.be.rejectedWith(/entry 1/);
      should(configModule.getConfig("blogtranslation")).eql(before);
      await object.setAndSave(user, { yaml: "- from: active\n  to: EN" });
      should(configModule.getConfig("blogtranslation")).eql([{ from: "active", to: "EN" }]);
      await object.setAndSave(user, { yaml: "- from: active\n  to: active" });
    });
  });
});
