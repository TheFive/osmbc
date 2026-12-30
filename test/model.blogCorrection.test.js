import should from "should";
import nock from "nock";

import testutil from "./testutil.js";

import blogModule, { findClosedInCorrection, findRecentCorrections } from "../model/blog.js";
import articleModule from "../model/article.js";
import logModule from "../model/logModule.js";
import { planBlogClose } from "../model/autoBlogClose.js";

const user = { OSMUser: "TheFive" };

async function importBlog(proto, articles) {
  await testutil.importData({ clear: true, blog: [Object.assign({ name: "WN300" }, proto)], article: articles || [] });
  return readBlog();
}

function readBlog() {
  return new Promise((resolve, reject) => blogModule.findOne({ name: "WN300" }, (err, blog) => err ? reject(err) : resolve(blog)));
}

function call(blog, method, ...args) {
  return new Promise((resolve) => blog[method](...args, (err) => resolve(err || null)));
}

function articleIn(blog, data) {
  return articleModule.create(Object.assign({ blog: blog.name, _blog: blog }, data));
}

describe("model/blogCorrection", function() {
  before(function(bddone) {
    nock("https://missingmattermost.example.com/").post(/\/services\/.*/).times(999).reply(200, "ok");
    testutil.clearDB(bddone);
  });
  after(function() {
    nock.cleanAll();
  });

  describe("reopen and close", function() {
    it("should need a reason to reopen a closed language", async function() {
      const blog = await importBlog({ status: "edit", closeDE: true });
      should(await call(blog, "reopenLanguage", "DE", user, "")).have.property("status", 400);
      should(await call(blog, "reopenLanguage", "DE", user, "x".repeat(301))).have.property("status", 400);
      const stored = await readBlog();
      should(stored.closeDE).be.true();
      should.not.exist(stored.corrections);
    });
    it("should keep every correction with its reasons as history", async function() {
      const blog = await importBlog({ status: "edit", closeDE: true }, [{ blog: "WN300", title: "a", markdownDE: "Text", categoryEN: "Mapping" }]);
      should(await call(blog, "reopenLanguage", "DE", user, " Link wrong ")).be.null();
      let stored = await readBlog();
      should(stored.closeDE).be.false();
      should(stored.getLanguageState("DE")).eql("correction");
      should(stored.getOpenCorrection("DE")).containEql({ lang: "DE", openedBy: "TheFive" });
      should(stored.getOpenCorrection("DE").reasons.map((r) => r.text)).eql(["Link wrong"]);

      should(await call(stored, "addCorrectionReason", "DE", { OSMUser: "derFred" }, "Picture missing")).be.null();
      should(await call(stored, "closeLanguage", "DE", user)).be.null();
      stored = await readBlog();
      should(stored.getOpenCorrection("DE")).be.null();
      should(stored.getLanguageState("DE")).eql("closed");

      should(await call(stored, "reopenLanguage", "DE", user, "Typo")).be.null();
      stored = await readBlog();
      const history = stored.getCorrections("DE");
      should(history).have.length(2);
      should(history[0].reasons.map((r) => r.text + "/" + r.user)).eql(["Link wrong/TheFive", "Picture missing/derFred"]);
      should(history[0].closedBy).eql("TheFive");
      should.exist(history[0].closedAt);
      should.not.exist(history[1].closedAt);

      const logs = await new Promise((resolve, reject) => logModule.find({ blog: "WN300", property: "correctionDE" }, { column: "id" }, (err, r) => err ? reject(err) : resolve(r)));
      should(logs.map((l) => l.to)).eql(["Link wrong", "Picture missing", "Typo"]);
    });
    it("should do nothing when the language is not closed", async function() {
      const blog = await importBlog({ status: "edit" });
      should(await call(blog, "reopenLanguage", "DE", user, "why")).be.null();
      should.not.exist((await readBlog()).corrections);
    });
    it("should refuse a further reason without an open correction", async function() {
      const blog = await importBlog({ status: "edit" });
      should(await call(blog, "addCorrectionReason", "DE", user, "why")).have.property("status", 409);
      should(await call(blog, "addCorrectionReason", "XX", user, "why")).have.property("status", 400);
    });
    it("should not close the whole blog while a correction is open", async function() {
      const blog = await importBlog({ status: "edit", corrections: [{ lang: "EN", reasons: [], openedBy: "a", openedAt: "2026-12-01" }] });
      should(blog.getStatusActions()).not.containEql("closeBlog");
      const err = await call(blog, "closeBlog", user);
      should(err.status).eql(409);
      should(err.message).eql("WN300 can not be closed: correction open in EN");
    });
  });

  describe("locks", function() {
    const correctionDE = [{ lang: "DE", reasons: [{ text: "x", user: "a" }], openedBy: "a", openedAt: "2026-12-01" }];
    it("should lock every text and the shared fields of a closed blog without correction", async function() {
      const blog = blogModule.create({ name: "WN300", status: "closed", closeDE: true });
      const article = articleIn(blog, { markdownDE: "Text" });
      should(article.isChangeAllowed("markdownDE")).be.false();
      should(article.isChangeAllowed("markdownEN")).be.false();
      should(article.isChangeAllowed("title")).be.false();
      should(article.isChangeAllowed("collection")).be.false();
      should(blog.isEditable("EN")).be.false();
    });
    it("should open the corrected language and the shared fields of a closed blog", async function() {
      const blog = blogModule.create({ name: "WN300", status: "closed", closeEN: true, corrections: correctionDE });
      const article = articleIn(blog, { markdownDE: "Text", markdownEN: "Text" });
      should(article.isChangeAllowed("markdownDE")).be.true();
      should(article.isChangeAllowed("markdownEN")).be.false();
      should(article.isChangeAllowed("markdownES")).be.false();
      should(article.isChangeAllowed("title")).be.true();
      should(article.isChangeAllowed("collection")).be.true();
      should(article.isChangeAllowed("categoryEN")).be.true();
      should(blog.isEditable("DE")).be.true();
      should(blog.isEditable("EN")).be.false();
    });
    it("should open the shared fields of a blog in edit with closed languages during a correction", async function() {
      const blog = blogModule.create({ name: "WN300", status: "edit", closeEN: true, corrections: correctionDE });
      const article = articleIn(blog, { markdownDE: "Text", markdownEN: "Text" });
      should(article.isChangeAllowed("title")).be.true();
      should(article.isChangeAllowed("markdownEN")).be.false();
    });
  });

  describe("finders and automation", function() {
    it("should find closed blogs with an open correction only", async function() {
      await testutil.importData({
        clear: true,
        blog: [
          { name: "WN301", status: "closed", corrections: [{ lang: "DE", reasons: [], openedAt: "x" }] },
          { name: "WN302", status: "closed", corrections: [{ lang: "DE", reasons: [], openedAt: "x", closedAt: "y" }] },
          { name: "WN303", status: "closed" },
          { name: "WN304", status: "edit", corrections: [{ lang: "DE", reasons: [], openedAt: "x" }] }
        ]
      });
      const blogs = await new Promise((resolve, reject) => findClosedInCorrection((err, r) => err ? reject(err) : resolve(r)));
      should(blogs.map((b) => b.name)).eql(["WN301"]);
    });
    it("should list open corrections first, then the recently closed ones", async function() {
      await testutil.importData({
        clear: true,
        blog: [
          { name: "WN301", status: "closed", corrections: [{ lang: "DE", reasons: [], openedAt: "2026-12-10T10:00:00.000Z" }] },
          {
            name: "WN302",
            status: "edit",
            corrections: [
              { lang: "EN", reasons: [], openedAt: "2026-12-09T10:00:00.000Z", closedAt: "2026-12-10T12:00:00.000Z" },
              { lang: "DE", reasons: [], openedAt: "2026-12-01T10:00:00.000Z", closedAt: "2026-12-02T10:00:00.000Z" },
              { lang: "DE", reasons: [], openedAt: "2026-12-11T09:00:00.000Z" }
            ]
          },
          { name: "WN303", status: "closed" }
        ]
      });
      const list = await new Promise((resolve, reject) => findRecentCorrections(new Date("2026-12-04T00:00:00.000Z"), (err, r) => err ? reject(err) : resolve(r)));
      should(list.map((e) => e.blog + " " + e.correction.lang + (e.correction.closedAt ? " closed" : " open")))
        .eql(["WN302 DE open", "WN301 DE open", "WN302 EN closed"]);
    });
    it("should keep a blog with a correction open in Auto Blog Close", function() {
      const blog = { endDate: "2026-01-01", _usedLanguages: { DE: true, EN: true }, closeEN: true, corrections: [{ lang: "DE", reasons: [], openedAt: "x" }] };
      const plan = planBlogClose(blog, [], {}, { languages: ["DE", "EN"], idleDays: 14 }, Date.parse("2026-12-01"));
      should(plan.correction).eql(["DE"]);
      should(plan.abandoned).eql([]);
      should(plan.close).be.false();
    });
  });
});
