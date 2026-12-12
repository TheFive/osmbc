import should from "should";
import nock from "nock";

import testutil from "./testutil.js";

import articleModule from "../model/article.js";
import { getNavbarBlogs, invalidate } from "../model/navbarBlogs.js";

const guest = { OSMUser: "Guest1", access: "guest" };
const editor = { OSMUser: "Editor", access: "full" };

function call(object, method, ...args) {
  return new Promise((resolve) => object[method](...args, (err) => resolve(err || null)));
}

function reload(id) {
  return new Promise((resolve, reject) => articleModule.findById(id, (err, a) => err ? reject(err) : resolve(a)));
}

function openSubmissions() {
  return new Promise((resolve, reject) => articleModule.findOpenGuestSubmissions((err, list) => err ? reject(err) : resolve(list)));
}

// a new article saved by `user` the way the collect page does it
async function submit(user, data) {
  const article = await articleModule.createNewArticle();
  const err = await call(article, "setAndSave", user, Object.assign({ version: article.version, firstCollector: user.OSMUser }, data));
  should(err).be.null();
  return reload(article.id);
}

describe("model/article guest submissions", function() {
  before(function(bddone) {
    nock("https://missingmattermost.example.com/").post(/\/services\/.*/).times(999).reply(200, "ok");
    testutil.clearDB(bddone);
  });
  after(function() {
    nock.cleanAll();
  });
  beforeEach(async function() {
    await testutil.importData({
      clear: true,
      blog: [{ name: "WN1", status: "open" }, { name: "WN2", status: "edit" }, { name: "WN0", status: "closed" }]
    });
  });

  describe("submitting", function() {
    it("should put a guest's new article into the guest blog without category", async function() {
      const article = await submit(guest, { blog: "WN1", categoryEN: "Mapping", title: "A map" });
      should(article.blog).eql("Guest");
      should(article.categoryEN).eql("-- no category yet --");
      should(article.isOpenGuestSubmission()).be.true();
    });
    it("should leave a full user's new article where it was collected", async function() {
      const article = await submit(editor, { blog: "WN1", categoryEN: "Mapping", title: "A map" });
      should(article.blog).eql("WN1");
      should(article.isOpenGuestSubmission()).be.false();
    });
    it("should refuse a guest moving a submission", async function() {
      const article = await submit(guest, { title: "A map" });
      const err = await call(article, "setAndSave", guest, { version: article.version, blog: "WN1" });
      should(err).have.property("status", 403);
      should((await reload(article.id)).blog).eql("Guest");
    });
    it("should refuse a guest setting a category", async function() {
      const article = await submit(guest, { title: "A map" });
      const err = await call(article, "setAndSave", guest, { version: article.version, categoryEN: "Mapping" });
      should(err).have.property("status", 403);
    });
    it("should let a guest change the text of the submission", async function() {
      const article = await submit(guest, { title: "A map" });
      const err = await call(article, "setAndSave", guest, { version: article.version, blog: "Guest", collection: "https://example.com" });
      should(err).be.null();
      should((await reload(article.id)).collection).eql("https://example.com");
    });
  });

  // A guest may open an editor's article when a comment mentions them
  // (Article.isOpenForGuest). The article page offers them title,
  // collection and texts; the model must refuse everything else, whatever
  // a hand-made POST sends.
  describe("a guest changing an article in an issue", function() {
    let article;
    beforeEach(async function() {
      article = await submit(editor, {
        blog: "WN1",
        categoryEN: "Mapping",
        title: "Editor's title",
        predecessorId: "0"
      });
      const err = await call(article, "setAndSave", editor, { version: article.version, addComment: "@Guest1 can you add a link?" });
      should(err).be.null();
      article = await reload(article.id);
      should(article.isOpenForGuest("Guest1")).be.true();
    });

    const allowed = [
      ["title", "Guest's title"],
      ["collection", "https://example.com/more"],
      ["markdownDE", "Text auf Deutsch"],
      ["markdownEN", "English text"]
    ];
    for (const [field, value] of allowed) {
      it(`should let the guest change ${field}`, async function() {
        const err = await call(article, "setAndSave", guest, { version: article.version, [field]: value });
        should(err).be.null();
        should((await reload(article.id))[field]).eql(value);
      });
    }

    const refused = [
      ["blog", "WN2"],
      ["categoryEN", "Events"],
      ["predecessorId", "4711"],
      ["unpublishReason", "duplicate"],
      ["unpublishReference", "see other article"],
      ["commentStatus", "solved"],
      ["firstCollector", "Guest1"],
      ["markdownXX", "text in an unknown language"]
    ];
    for (const [field, value] of refused) {
      it(`should refuse the guest changing ${field} and store nothing`, async function() {
        const err = await call(article, "setAndSave", guest, { version: article.version, title: "Guest's title", [field]: value });
        should(err).have.property("status", 403);
        const stored = await reload(article.id);
        should(stored.title).eql("Editor's title");
        should(stored[field]).eql(article[field]);
      });
    }

    it("should accept unchanged values of fields the guest may not change", async function() {
      const err = await call(article, "setAndSave", guest, {
        version: article.version,
        blog: "WN1",
        categoryEN: "Mapping",
        predecessorId: "0",
        unpublishReason: "",
        title: "Guest's title"
      });
      should(err).be.null();
      should((await reload(article.id)).title).eql("Guest's title");
    });
  });

  describe("accept", function() {
    it("should move a submission into an open blog with the category", async function() {
      const article = await submit(guest, { title: "A map" });
      should(await call(article, "acceptGuestSubmission", editor, { blog: "WN1", categoryEN: "Mapping" })).be.null();
      const stored = await reload(article.id);
      should(stored.blog).eql("WN1");
      should(stored.categoryEN).eql("Mapping");
      should(stored.isOpenGuestSubmission()).be.false();
    });
    it("should accept into a blog in edit", async function() {
      const article = await submit(guest, { title: "A map" });
      should(await call(article, "acceptGuestSubmission", editor, { blog: "WN2", categoryEN: "Mapping" })).be.null();
    });
    it("should refuse a guest, a closed or unknown blog and an unknown category", async function() {
      const article = await submit(guest, { title: "A map" });
      should(await call(article, "acceptGuestSubmission", guest, { blog: "WN1", categoryEN: "Mapping" })).have.property("status", 403);
      should(await call(article, "acceptGuestSubmission", editor, { blog: "WN0", categoryEN: "Mapping" })).have.property("status", 400);
      should(await call(article, "acceptGuestSubmission", editor, { blog: "WN9", categoryEN: "Mapping" })).have.property("status", 400);
      should(await call(article, "acceptGuestSubmission", editor, { blog: "WN1", categoryEN: "Nonsense" })).have.property("status", 400);
      should(await call(article, "acceptGuestSubmission", editor, { blog: "WN1", categoryEN: "--unpublished--" })).have.property("status", 400);
      should(await call(article, "acceptGuestSubmission", editor, {})).have.property("status", 400);
      should((await reload(article.id)).blog).eql("Guest");
    });
    it("should refuse an article that is no open guest submission", async function() {
      const article = await submit(editor, { blog: "WN1", title: "A map" });
      should(await call(article, "acceptGuestSubmission", editor, { blog: "WN2", categoryEN: "Mapping" })).have.property("status", 409);
    });
  });

  describe("deny", function() {
    it("should unpublish with reason and tell the guest in a comment", async function() {
      const article = await submit(guest, { title: "A map" });
      should(await call(article, "denyGuestSubmission", editor, { reason: "not relevant", comment: "No OSM content." })).be.null();
      const stored = await reload(article.id);
      should(stored.blog).eql("Guest");
      should(stored.categoryEN).eql("--unpublished--");
      should(stored.unpublishReason).eql("not relevant");
      const texts = stored.commentList.map((c) => c.text);
      should(texts).containEql("@Guest1 No OSM content.");
      should(stored.isOpenGuestSubmission()).be.false();
      // the guest may still read it and answer
      should(stored.isOpenForGuest("Guest1")).be.true();
    });
    it("should need a known reason and a comment", async function() {
      const article = await submit(guest, { title: "A map" });
      should(await call(article, "denyGuestSubmission", editor, { reason: "boring", comment: "x" })).have.property("status", 400);
      should(await call(article, "denyGuestSubmission", editor, { reason: "old", comment: "  " })).have.property("status", 400);
      should(await call(article, "denyGuestSubmission", guest, { reason: "old", comment: "x" })).have.property("status", 403);
      should((await reload(article.id)).isOpenGuestSubmission()).be.true();
    });
  });

  describe("waiting submissions", function() {
    it("should list and count only submissions waiting for an editor", async function() {
      const waiting = await submit(guest, { title: "first" });
      const denied = await submit(guest, { title: "second" });
      await submit(editor, { blog: "WN1", title: "editor" });
      should(await call(denied, "denyGuestSubmission", editor, { reason: "old", comment: "Too old." })).be.null();

      const list = await openSubmissions();
      should(list.map((a) => a.id)).eql([waiting.id]);

      invalidate();
      const blogs = await new Promise((resolve, reject) => getNavbarBlogs((err, b) => err ? reject(err) : resolve(b)));
      should(blogs.guestSubmissions).eql(1);
    });
    it("should collect mentions in guest submissions for the inbox", async function() {
      const article = await submit(guest, { title: "first" });
      should(await call(article, "setAndSave", guest, { version: article.version, addComment: "Question for @Editor" })).be.null();

      invalidate();
      let blogs = await new Promise((resolve, reject) => getNavbarBlogs((err, b) => err ? reject(err) : resolve(b)));
      should(blogs.guest.name).eql("Guest");
      should(blogs.guest.mentionsFor(editor).userMention.map((a) => a.id)).eql([article.id]);

      // a denied submission is unpublished, its comments count as solved
      // (as for every unpublished article); the guest sees the reason on
      // the start page and the comment in the article
      should(await call(await reload(article.id), "denyGuestSubmission", editor, { reason: "old", comment: "Too old." })).be.null();
      invalidate();
      blogs = await new Promise((resolve, reject) => getNavbarBlogs((err, b) => err ? reject(err) : resolve(b)));
      should(blogs.guest.mentionsFor(editor).userMention).eql([]);
    });
  });
});
