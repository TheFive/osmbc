

import async from "async";
import should from "should";
import nock from "nock";
import sinon from "sinon";

import testutil from "./testutil.js";

import config from "../config.js";
import logModule from "../model/logModule.js";
import blogModule from "../model/blog.js";
import userModule from "../model/user.js";
import { blogTranslationOffer } from "../model/blogTranslate.js";
import articleModule from "../model/article.js";
import pgMap from "../model/pgMap.js";
import blogRenderer from "../render/BlogRenderer.js";
import osmcalLoader from "../model/osmcalLoader.js";
import { ExportLogWriterForTestOnly } from "../notification/exportLogWriter.js";

function toDateKey(value) {
  const d = new Date(value);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}


describe("model/blog", function() {
  before(function (bddone) {
    nock("https://missingmattermost.example.com/")
      .post(/\/services\/.*/)
      .times(999)
      .reply(200, "ok");

    process.env.TZ = "Europe/Amsterdam";
    testutil.clearDB(bddone);
  });
  after(function (bddone) {
    nock.cleanAll();
    bddone();
  });

  describe("createNewBlog", function() {
    beforeEach(function (bddone) {
      testutil.clearDB(bddone);
    });
    it("should createNewArticle with prototype", function(bddone) {
      blogModule.createNewBlog({ OSMUser: "test" }, { name: "test", status: "open" }, function (err, result) {
        should.not.exist(err);
        const id = result.id;
        testutil.getJsonWithId("blog", id, function(err, result) {
          should.not.exist(err);
          should(result.name).equal("test");
          should(result.status).equal("open");
          const start = new Date();
          const end = new Date();
          start.setDate(start.getDate() + 1);
          end.setDate(end.getDate() + 7);


          should(toDateKey(result.startDate)).equal(toDateKey(start));
          should(toDateKey(result.endDate)).equal(toDateKey(end));
          bddone();
        });
      });
    });
    it("should createNewArticle without prototype", function(bddone) {
      blogModule.createNewBlog({ OSMUser: "test" }, function (err, result) {
        should.not.exist(err);
        const id = result.id;
        testutil.getJsonWithId("blog", id, function(err, result) {
          should.not.exist(err);
          should.exist(result);
          should(result.name).equal("WN251");
          bddone();
        });
      });
    });
    it("should createNewArticle with existing WN", function(bddone) {
      blogModule.createNewBlog({ OSMUser: "test" },
        { name: "WN100", endDate: new Date("1.1.2000") },
        function(err, result) {
          should.not.exist(err);
          should.exist(result);
          result.save(function(err) {
            should.not.exist(err);
            blogModule.createNewBlog({ OSMUser: "test" }, function (err, result) {
              should.not.exist(err);
              const id = result.id;
              testutil.getJsonWithId("blog", id, function(err, result) {
                should.not.exist(err);
                should.exist(result);
                should(result.name).equal("WN101");
                should(toDateKey(result.startDate)).eql("2000-01-02");
                should(toDateKey(result.endDate)).eql("2000-01-08");
                bddone();
              });
            });
          });
        });
    });
    it("should create no New Article with ID", function(bddone) {
      blogModule.createNewBlog({ OSMUser: "test" }, { id: 2, name: "test", status: "**" }, function (err) {
        should.exist(err);
        should(err.message).eql("Should not exist proto id");
        bddone();
      });
    });
    it("should use configured BlogDurationDays", function(bddone) {
      const originalGetValue = config.getValue;
      config.getValue = function(key, subkey, options) {
        if (key === "BlogDurationDays") return 10;
        return originalGetValue.call(config, key, subkey, options);
      };

      blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN100", endDate: new Date("1.1.2000") }, function(err, result) {
        should.not.exist(err);
        should.exist(result);
        result.save(function(err2) {
          should.not.exist(err2);
          blogModule.createNewBlog({ OSMUser: "test" }, function(err3, result2) {
            config.getValue = originalGetValue;
            should.not.exist(err3);
            should(toDateKey(result2.startDate)).eql("2000-01-02");
            should(toDateKey(result2.endDate)).eql("2000-01-11");
            bddone();
          });
        });
      });
    });
  });
  describe("fillEventArticle", function() {
    let stub;
    beforeEach(function (bddone) {
      testutil.clearDB(bddone);
    });
    afterEach(function () {
      if (stub) stub.restore();
      stub = null;
    });
    async function fill(missing) {
      stub = sinon.stub(osmcalLoader, "getEventCalendarCb").callsFake(function (lang, start, cb) {
        cb(null, { md: "|Where|What|\n|-|-|\n|Milano|Mapping|\n", missing: missing });
      });
      const blog = await blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN100", status: "edit" });
      const article = await articleModule.createNewArticle({ blog: "WN100", categoryEN: "Upcoming Events", title: "Events" });
      blog._upcomingEvents = article;
      await new Promise((resolve, reject) => blog.fillEventArticle("EN", (err) => err ? reject(err) : resolve()));
      return articleModule.findById(article.id);
    }
    it("should add a comment by OSMCAL when places are missing (Nominatim did not answer)", async function () {
      const article = await fill(["Field mapping", "Stammtisch"]);
      should(article.markdownEN).match(/Milano/);
      should(article.markdownEN).not.match(/Nominatim/);
      should(article.commentList.length).eql(1);
      should(article.commentList[0].user).eql("OSMCAL");
      should(article.commentList[0].text).eql("Calendar: town and flag missing for 2 event(s) (Field mapping, Stammtisch), " +
        "Nominatim did not answer (busy or not reachable). Regenerate the calendar later.");
    });
    it("should add no comment when all places are known", async function () {
      const article = await fill([]);
      should(article.markdownEN).match(/Milano/);
      should(article.commentList || []).eql([]);
    });
  });
  describe("calculateNewBlogDates", function() {
    let originalGetValue = null;
    function useConfig(transition, blogDurationDays) {
      originalGetValue = config.getValue;
      config.getValue = function(key, subkey, options) {
        if (key === "Transition") return transition;
        if (key === "BlogDurationDays" && blogDurationDays !== undefined) return blogDurationDays;
        return originalGetValue.call(config, key, subkey, options);
      };
    }
    afterEach(function() {
      if (originalGetValue) config.getValue = originalGetValue;
      originalGetValue = null;
    });
    function datesAfter(previousEnd) {
      return blogModule.calculateNewBlogDates(new Date(previousEnd).getTime());
    }
    const editThursday = { AutoEditMode: { editAt: { weekday: "THU", hour: 0, minute: 0 } } };

    /* eslint-disable mocha/no-synchronous-tests */
    it("runs from Thursday 00:00 to Wednesday 23:59 with editAt THU 0:00", function() {
      useConfig(editThursday);
      // previous blog ends Wednesday 2026-11-11 23:59 in Europe/Amsterdam
      should(datesAfter("2026-11-11T22:59:00.000Z")).eql({
        startDate: "2026-11-11T23:00:00.000Z",
        endDate: "2026-11-18T22:59:00.000Z"
      });
    });
    it("keeps 23:59 local time across the end of daylight saving time", function() {
      useConfig(editThursday);
      should(datesAfter("2026-10-21T21:59:00.000Z")).eql({
        startDate: "2026-10-21T22:00:00.000Z",
        endDate: "2026-10-28T22:59:00.000Z"
      });
    });
    it("catches up with the weekly rhythm after a shifted end", function() {
      useConfig(editThursday);
      // previous end moved by hand to Monday 10:00, the new blog ends this Wednesday
      should(datesAfter("2026-11-09T09:00:00.000Z")).eql({
        startDate: "2026-11-09T09:01:00.000Z",
        endDate: "2026-11-11T22:59:00.000Z"
      });
      // previous end Wednesday 12:00, less than a day before editAt: end a week later
      should(datesAfter("2026-11-11T11:00:00.000Z").endDate).eql("2026-11-18T22:59:00.000Z");
    });
    it("uses BlogDurationDays without or with an invalid editAt", function() {
      useConfig({ AutoEditMode: { editAt: { weekday: "XYZ" } } }, 7);
      should(datesAfter("2026-11-11T22:59:00.000Z")).eql({
        startDate: "2026-11-12T22:59:00.000Z",
        endDate: "2026-11-18T22:59:00.000Z"
      });
      config.getValue = originalGetValue;
      useConfig({}, 3);
      should(datesAfter("2026-11-11T22:59:00.000Z").endDate).eql("2026-11-14T22:59:00.000Z");
    });
    /* eslint-enable mocha/no-synchronous-tests */
    it("is used by createNewBlog", function(bddone) {
      useConfig(editThursday);
      testutil.clearDB(function(err) {
        should.not.exist(err);
        blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN100", endDate: "2026-11-11T22:59:00.000Z" }, function(err, blog) {
          should.not.exist(err);
          blog.save(function(err) {
            should.not.exist(err);
            blogModule.createNewBlog({ OSMUser: "test" }, function(err, next) {
              should.not.exist(err);
              should(next.name).eql("WN101");
              should(next.startDate).eql("2026-11-11T23:00:00.000Z");
              should(next.endDate).eql("2026-11-18T22:59:00.000Z");
              bddone();
            });
          });
        });
      });
    });
  });
  describe("isEditable", function() {
    /* eslint-disable mocha/no-synchronous-tests */
    it("should be editable if no review or closed state", function() {
      const newBlog = blogModule.create({ id: 2, name: "test", status: "**" });
      should(newBlog.isEditable("DE")).be.True();
    });
    it("should be editable if review state (exported Set)", function() {
      const newBlog = blogModule.create({ id: 2, name: "test", status: "**", reviewCommentDE: ["comment"], exportedDE: true });
      should(newBlog.isEditable("DE")).be.False();
    });
    it("should be editable if no review and closed state", function() {
      const newBlog = blogModule.create({ id: 2, name: "test", status: "**", reviewCommentEN: ["comment"], closeEN: true });
      should(newBlog.isEditable("EN")).be.False();
    });
    it("should be editable if reopened", function() {
      const newBlog = blogModule.create({ id: 2, name: "test", status: "**", reviewCommentDE: ["comment"], closeDE: false });
      should(newBlog.isEditable("DE")).be.True();
    });
    /* eslint-enable mocha/no-synchronous-tests */
    it("should handle an review by error with reopening (with review in WP)", function(cb) {
      // Please ensure, that "DE" is in ReviewInWP in config
      let newBlog = blogModule.create({ name: "test", status: "**" });
      async.series([
        function (cb1) { newBlog.save(cb1); },
        function (cb1) {
          blogModule.findOne({ name: "test" }, function(err, result) { newBlog = result; cb1(err); });
        },
        function (cb1) {
          should(newBlog.isEditable("DE")).be.True();
          newBlog.startReview("DE", { OSMUser: "Test" }, cb1);
        },
        function (cb1) {
          blogModule.find({ name: "test" }, function(err, result) {
            should(result.length).eql(1);
            newBlog = result[0];
            cb1(err);
          });
        },
        function (cb2) {
          should(newBlog.isEditable("DE")).be.True();
          newBlog.closeLanguage("DE", { OSMUser: "Test" }, cb2);
        },
        function (cb1) {
          should(newBlog.isEditable("DE")).be.False();
          blogModule.findOne({ name: "test" }, function(err, result) { newBlog = result; cb1(err); });
        },
        function (cb3) { newBlog.reopenLanguage("DE", { OSMUser: "Test" }, "test correction", cb3); },
        function (cb1) {
          blogModule.findOne({ name: "test" }, function(err, result) { newBlog = result; cb1(err); });
        }
      ], function final(err) {
        should.not.exist(err);
        should(newBlog.isEditable("DE")).be.True();
        should.not.exist(newBlog.reviewCommentDE);
        cb();
      }
      );
    });
    it("should handle reopen Blog with existing reviews with reopening (without review in WP)", function(cb) {
      // Please ensure, that "EN" is not in ReviewInWP in config
      let newBlog = blogModule.create({ name: "test", status: "**" });
      async.series([
        function (cb1) { newBlog.save(cb1); },
        function (cb1) { blogModule.findOne({ name: "test" }, function(err, result) { newBlog = result; cb1(err); }); },
        function (cb1) {
          should(newBlog.isEditable("EN")).be.True();
          newBlog.startReview("EN", { OSMUser: "Test" }, cb1);
        },
        function (cb1) {
          newBlog.addReviewComment("EN", { OSMUser: "Test" }, "I have done a review", cb1);
        },
        function (cb1) { blogModule.findOne({ name: "test" }, function(err, result) { newBlog = result; cb1(err); }); },
        function (cb2) {
          should(newBlog.isEditable("EN")).be.True();
          newBlog.markExported("EN", { OSMUser: "Test" }, cb2);
        },
        function (cb1) {
          should(newBlog.isEditable("EN")).be.False();
          blogModule.findOne({ name: "test" }, function(err, result) { newBlog = result; cb1(err); });
        },
        function (cb1) {
          should(newBlog.isEditable("EN")).be.False();
          blogModule.findOne({ name: "test" }, function(err, result) { newBlog = result; cb1(err); });
        },
        function (cb3) { newBlog.reopenLanguage("EN", { OSMUser: "Test" }, "test correction", cb3); },
        function (cb1) {
          blogModule.findOne({ name: "test" }, function(err, result) { newBlog = result; cb1(err); });
        }
      ], function final(err) {
        should.not.exist(err);
        should(newBlog.isEditable("EN")).be.True();
        should.exist(newBlog.reviewCommentEN);
        cb();
      }
      );
    });
  });
  describe("setAndSave", function() {
    before(function (bddone) {
      testutil.clearDB(bddone);
    });
    it("should set only the one Value in the database", function (bddone) {
      blogModule.createNewBlog({ OSMUser: "test" }, { name: "Title", status: "TEST" }, function(err, newBlog) {
        should.not.exist(err);
        should.exist(newBlog);
        const id = newBlog.id;
        newBlog.name = "New Title";
        newBlog.setAndSaveIncludingState({ OSMUser: "user" }, { status: "edit", field: "test" }, function(err) {
          should.not.exist(err);
          testutil.getJsonWithId("blog", id, function(err, result) {
            should.not.exist(err);
            delete result._meta;
            delete result.categories;
            delete result.startDate;
            delete result.endDate;
            should(result).eql({ id: id, name: "New Title", status: "edit", field: "test", version: 2 });
            logModule.find({ oid: id }, { column: "property" }, function (err, result) {
              should.not.exist(err);
              should.exist(result);
              should(result.length).equal(6);
              for (let i = 0; i < result.length; i++) {
                delete result[i].id;
                delete result[i].timestamp;
              }
              should(result).containEql(logModule.create({ oid: id, blog: "New Title", user: "user", table: "blog", property: "status", from: "TEST", to: "edit" }));
              should(result).containEql(logModule.create({ oid: id, blog: "New Title", user: "user", table: "blog", property: "field", to: "test" }));
              bddone();
            });
          });
        });
      });
    });

    it("should reject an unknown status without writing anything", function (bddone) {
      blogModule.createNewBlog({ OSMUser: "test" }, { name: "BadStatusBlog", status: "edit" }, function(err, newBlog) {
        should.not.exist(err);
        const id = newBlog.id;
        newBlog.setAndSaveIncludingState({ OSMUser: "user" }, { status: "close", name: "Changed" }, function(err) {
          should.exist(err);
          should(err.status).eql(400);
          should(err.message).eql("Unknown blog status >close<, allowed: open, edit, closed, trash");
          testutil.getJsonWithId("blog", id, function(err, result) {
            should.not.exist(err);
            should(result.status).eql("edit");
            should(result.name).eql("BadStatusBlog");
            bddone();
          });
        });
      });
    });
    it("should accept an unchanged legacy status so other fields stay editable", function (bddone) {
      blogModule.createNewBlog({ OSMUser: "test" }, { name: "LegacyStatusBlog", status: "close" }, function(err, newBlog) {
        should.not.exist(err);
        const id = newBlog.id;
        newBlog.setAndSaveIncludingState({ OSMUser: "user" }, { status: "close", name: "Renamed" }, function(err) {
          should.not.exist(err);
          newBlog.setAndSaveIncludingState({ OSMUser: "user" }, { status: "closed" }, function(err) {
            should.not.exist(err);
            testutil.getJsonWithId("blog", id, function(err, result) {
              should.not.exist(err);
              should(result.name).eql("Renamed");
              should(result.status).eql("closed");
              bddone();
            });
          });
        });
      });
    });

    // Optional optimistic-concurrency check via `data.old`, opt-in per key
    // - added for the Blog-Sync-Merger. Backward
    // compatibility with every pre-existing caller (none of which ever set
    // `data.old`) is what the test above already covers; these cover the
    // new opt-in behaviour itself.
    it("should accept a matching data.old and never persist the old key itself", function (bddone) {
      blogModule.createNewBlog({ OSMUser: "test" }, { name: "TeamStringBlog", status: "TEST" }, function(err, newBlog) {
        should.not.exist(err);
        const id = newBlog.id;
        newBlog.setAndSaveIncludingState({ OSMUser: "user" }, { status: "edit", old: { status: "TEST" } }, function(err) {
          should.not.exist(err);
          testutil.getJsonWithId("blog", id, function(err, result) {
            should.not.exist(err);
            should(result.status).eql("edit");
            should(result.old).be.undefined();
            bddone();
          });
        });
      });
    });

    it("should reject with a CONFLICT error when data.old no longer matches the current value, without writing anything", function (bddone) {
      blogModule.createNewBlog({ OSMUser: "test" }, { name: "ConflictBlog", status: "TEST" }, function(err, newBlog) {
        should.not.exist(err);
        const id = newBlog.id;
        newBlog.setAndSaveIncludingState({ OSMUser: "someone-else" }, { status: "closed" }, function(err) {
          should.not.exist(err);
          // newBlog's in-memory status is now "closed"; claim a stale "TEST" old-value
          newBlog.setAndSaveIncludingState({ OSMUser: "user" }, { status: "edit", old: { status: "TEST" } }, function(err) {
            should.exist(err);
            should(err.message).eql("Field status already changed in DB");
            should(err.status).eql(409);
            should(err.detail).eql({ oldValue: "TEST", databaseValue: "closed", newValue: "edit" });
            testutil.getJsonWithId("blog", id, function(err, result) {
              should.not.exist(err);
              should(result.status).eql("closed"); // unchanged by the rejected call
              bddone();
            });
          });
        });
      });
    });

    it("should treat a field that was never set (undefined) as matching an old-value claim of \"\" (no conflict)", function (bddone) {
      blogModule.createNewBlog({ OSMUser: "test" }, { name: "NeverSetFieldBlog", status: "TEST" }, function(err, newBlog) {
        should.not.exist(err);
        const id = newBlog.id;
        should(newBlog.teamStringDE).be.undefined(); // never set, e.g. a legacy blog predating this field
        newBlog.setAndSave({ OSMUser: "user" }, { teamStringDE: "Alice", old: { teamStringDE: "" } }, function(err) {
          should.not.exist(err);
          testutil.getJsonWithId("blog", id, function(err, result) {
            should.not.exist(err);
            should(result.teamStringDE).eql("Alice");
            bddone();
          });
        });
      });
    });

    it("should only check keys the caller actually makes a claim about in data.old, writing the rest unconditionally", function (bddone) {
      blogModule.createNewBlog({ OSMUser: "test" }, { name: "PartialOldBlog", status: "TEST" }, function(err, newBlog) {
        should.not.exist(err);
        const id = newBlog.id;
        newBlog.setAndSaveIncludingState({ OSMUser: "user" }, { status: "edit", teamStringDE: "Alice", old: { status: "TEST" } }, function(err) {
          should.not.exist(err);
          testutil.getJsonWithId("blog", id, function(err, result) {
            should.not.exist(err);
            should(result.status).eql("edit");
            should(result.teamStringDE).eql("Alice");
            bddone();
          });
        });
      });
    });

    // Normally writing "" to a never-set field is a no-op (don't clutter
    // the blog JSON). But an explicit data.old claim for that key means
    // "persist the '' anyway" - the Blog-Sync-Merger needs this to blank
    // teamString<LANG> on old-era blogs ("" makes createTeamString return
    // "", undefined makes it auto-generate a bogus credit).
    it("should persist an explicit empty-string write to a never-set field WHEN data.old claims that key", function (bddone) {
      blogModule.createNewBlog({ OSMUser: "test" }, { name: "BlankViaOldBlog", status: "TEST" }, function(err, newBlog) {
        should.not.exist(err);
        const id = newBlog.id;
        should(newBlog.teamStringDE).be.undefined();
        newBlog.setAndSave({ OSMUser: "user" }, { teamStringDE: "", old: { teamStringDE: "" } }, function(err) {
          should.not.exist(err);
          testutil.getJsonWithId("blog", id, function(err, result) {
            should.not.exist(err);
            should(result.teamStringDE).eql("");
            bddone();
          });
        });
      });
    });

    it("should still skip an empty-string write to a never-set field when there is NO data.old claim for it (unchanged default)", function (bddone) {
      blogModule.createNewBlog({ OSMUser: "test" }, { name: "SkipBlankBlog", status: "TEST" }, function(err, newBlog) {
        should.not.exist(err);
        const id = newBlog.id;
        newBlog.setAndSaveIncludingState({ OSMUser: "user" }, { status: "edit", teamStringDE: "", old: { status: "TEST" } }, function(err) {
          should.not.exist(err);
          testutil.getJsonWithId("blog", id, function(err, result) {
            should.not.exist(err);
            should(result).not.have.property("teamStringDE");
            bddone();
          });
        });
      });
    });
  });
  describe("closeLanguage", function() {
    before(function (bddone) {
      testutil.clearDB(bddone);
      process.env.TZ = "Europe/Amsterdam";
    });

    it("should close the Blog and write a log Message", function (bddone) {
      // without the default (empty) articles, closing needs written articles (#1137)
      blogModule.createNewBlog({ OSMUser: "test" }, { name: "Title", status: "TEST" }, true, function(err, newBlog) {
        should.not.exist(err);
        should.exist(newBlog);
        const id = newBlog.id;
        newBlog.closeLanguage("DE", { OSMUser: "user" }, function(err) {
          should.not.exist(err);
          testutil.getJsonWithId("blog", id, function(err, result) {
            should.not.exist(err);
            delete result._meta;
            delete result.categories;
            delete result.startDate;
            delete result.endDate;
            should(result).eql({ id: id, name: "Title", status: "TEST", closeDE: true, version: 2 });
            logModule.find({ oid: id }, { column: "property" }, function (err, result) {
              should.not.exist(err);
              should.exist(result);
              should(result.length).equal(5);
              for (let i = 0; i < result.length; i++) {
                delete result[i].id;
                delete result[i].timestamp;
              }
              should(result).containEql(logModule.create({ oid: id, blog: "Title", user: "user", table: "blog", property: "closeDE", to: true }));
              bddone();
            });
          });
        });
      });
    });
  });
  describe("closeLanguage with articles not written (#1137)", function() {
    beforeEach(function (bddone) {
      testutil.importData({
        clear: true,
        blog: [{ name: "WN1", status: "edit" }],
        article: [
          { blog: "WN1", title: "a", markdownDE: "Text", markdownEN: "Text" },
          { blog: "WN1", title: "b", markdownDE: "no translation" },
          { blog: "WN1", title: "c", categoryEN: "--unpublished--" },
          { blog: "WN1", title: "d", categoryEN: "-- no category yet --", markdownDE: "Text", markdownEN: "Text" }
        ]
      }, bddone);
    });
    function closeWN1(lang, status, cb) {
      blogModule.findOne({ name: "WN1" }, function(err, blog) {
        should.not.exist(err);
        const done = function(err) {
          blogModule.findOne({ name: "WN1" }, function(err2, reloaded) {
            should.not.exist(err2);
            cb(err, reloaded);
          });
        };
        if (status) return blog.closeLanguage(lang, { OSMUser: "test" }, done);
        blog.reopenLanguage(lang, { OSMUser: "test" }, "test correction", done);
      });
    }
    it("refuses to close a language with an empty article or one without category", function(bddone) {
      closeWN1("EN", true, function(err, blog) {
        should.exist(err);
        should(err.status).eql(409);
        should(err.message).eql("WN1 (EN) can not be closed: 2 articles are not written yet. Write a text or \"no translation\", or give it a category.");
        should(blog.closeEN).be.undefined();
        bddone();
      });
    });
    it("counts no translation as written and ignores --unpublished--", function(bddone) {
      articleModule.findOne({ title: "d" }, function(err, article) {
        should.not.exist(err);
        article.setAndSave({ OSMUser: "test" }, { version: article.version, categoryEN: "Mapping" }, function(err) {
          should.not.exist(err);
          closeWN1("DE", true, function(err, blog) {
            should.not.exist(err);
            should(blog.closeDE).be.true();
            bddone();
          });
        });
      });
    });
    it("refuses to close a language with a broken anchor in a caption (#1130)", function(bddone) {
      articleModule.findOne({ title: "a" }, function(err, article) {
        should.not.exist(err);
        // copied from last week: the anchor still points to WN0
        article.setAndSave({ OSMUser: "test" }, { version: article.version, markdownEN: "Caption [[1](#wn0_" + article.id + ")]" }, function(err) {
          should.not.exist(err);
          articleModule.findOne({ title: "d" }, function(err, d) {
            should.not.exist(err);
            d.setAndSave({ OSMUser: "test" }, { version: d.version, categoryEN: "Mapping", markdownEN: "Text [[1](#wn1_" + article.id + ")]" }, function(err) {
              should.not.exist(err);
              closeWN1("EN", true, function(err, blog) {
                should.exist(err);
                should(err.status).eql(409);
                should(err.message).eql("WN1 (EN) can not be closed: 1 article is not written yet. Write a text or \"no translation\", or give it a category." +
                  " Anchor \"#wn0_" + article.id + "\" points to WN0, not WN1.");
                should(blog.closeEN).be.undefined();
                bddone();
              });
            });
          });
        });
      });
    });
    it("always allows to reopen", function(bddone) {
      blogModule.findOne({ name: "WN1" }, function(err, blog) {
        should.not.exist(err);
        blog.setAndSaveIncludingState({ OSMUser: "test" }, { closeEN: true }, function(err) {
          should.not.exist(err);
          closeWN1("EN", false, function(err, blog) {
            should.not.exist(err);
            should(blog.closeEN).be.false();
            bddone();
          });
        });
      });
    });
  });
  describe("reviewComment", function() {
    beforeEach(function (bddone) {
      testutil.clearDB(bddone);
      process.env.TZ = "Europe/Amsterdam";
    });
    it("should review the Blog and write a log Message", function (bddone) {
      blogModule.createNewBlog({ OSMUser: "test" }, { name: "Title", status: "TEST" }, function(err, newBlog) {
        should.not.exist(err);
        should.exist(newBlog);
        const id = newBlog.id;
        newBlog.addReviewComment("DE", { OSMUser: "user" }, "it is approved.", function(err) {
          should.not.exist(err);
          testutil.getJsonWithId("blog", id, function(err, result) {
            should.not.exist(err);
            delete result._meta;
            delete result.categories;
            delete result.startDate;
            delete result.endDate;
            const now = new Date();
            const t0 = result.reviewCommentDE[0].timestamp;
            const t0diff = ((new Date(t0)).getTime() - now.getTime());
            should(t0diff).be.below(10);

            should(result.reviewCommentDE[0].text).equal("it is approved.");
            should(result.reviewCommentDE[0].user).equal("user");
            delete result.reviewCommentDE;
            should(result).eql({ id: id, name: "Title", status: "TEST", version: 2 });
            logModule.find({ oid: id }, { column: "property" }, function (err, result) {
              should.not.exist(err);
              should.exist(result);
              should(result.length).equal(5);
              for (let i = 0; i < result.length; i++) {
                delete result[i].id;
                delete result[i].timestamp;
              }
              should(result).containEql(logModule.create({ oid: id, blog: "Title", user: "user", table: "blog", property: "reviewCommentDE", to: "it is approved.", from: "Add" }));
              bddone();
            });
          });
        });
      });
    });
    it("[BLOG-07] should edit a review", function (bddone) {
      blogModule.createNewBlog({ OSMUser: "test" }, { name: "Title", status: "TEST" }, function(err, newBlog) {
        should.not.exist(err);
        should.exist(newBlog);
        const id = newBlog.id;
        newBlog.addReviewComment("DE", { OSMUser: "user" }, "it is approved.", function(err) {
          should.not.exist(err);

          blogModule.findById(id, function(err, blog) {
            should.not.exist(err);
            blog.editReviewComment("DE", { OSMUser: "user" }, 0, { text: "is nearly approved." }, function(err) {
              should.not.exist(err);
              testutil.getJsonWithId("blog", id, function(err, result) {
                should.not.exist(err);
                delete result._meta;
                delete result.categories;
                delete result.startDate;
                delete result.endDate;
                const now = new Date();
                const t0 = result.reviewCommentDE[0].timestamp;
                const t0diff = ((new Date(t0)).getTime() - now.getTime());
                should(t0diff).be.below(10);

                should(result.reviewCommentDE[0].text).equal("is nearly approved.");
                should(result.reviewCommentDE[0].user).equal("user");
                delete result.reviewCommentDE;
                should(result).eql({ id: id, name: "Title", status: "TEST", version: 3 });
                logModule.find({ oid: id }, { column: "property" }, function (err, result) {
                  should.not.exist(err);
                  should.exist(result);
                  should(result.length).equal(6);
                  for (let i = 0; i < result.length; i++) {
                    delete result[i].id;
                    delete result[i].timestamp;
                  }
                  should(result).containEql(logModule.create({ oid: id, blog: "Title", user: "user", table: "blog", property: "reviewCommentDE", to: "it is approved.", from: "Add" }));
                  should(result).containEql(logModule.create({ oid: id, blog: "Title", user: "user", table: "blog", property: "reviewCommentDE", to: "is nearly approved.", from: "it is approved." }));
                  bddone();
                });
              });
            });
          });
        });
      });
    });
    describe("rules for review comments", function() {
      const user = { OSMUser: "user" };
      const start = { user: "starter", text: "startreview" };
      const running = { user: "user", text: "reviewing..." };
      const own = { user: "user", text: "own" };
      const other = { user: "other", text: "not mine" };

      async function createBlog(values) {
        return await blogModule.createNewBlog({ OSMUser: "test" }, Object.assign({ name: "Title", status: "edit" }, values));
      }
      function edit(blog, lang, index, change) {
        return new Promise((resolve) => blog.editReviewComment(lang, user, index, change, resolve));
      }
      function add(blog, lang, text) {
        return new Promise((resolve) => blog.addReviewComment(lang, user, text, resolve));
      }
      const storedTexts = async (blog) => (await blogModule.findById(blog.id)).reviewCommentDE.map((c) => c.text);
      const logged = async (blog) => (await logModule.find({ oid: blog.id, property: "reviewCommentDE" })).map((c) => [c.from, c.to]);

      const refusedEdits = [
        { title: "[BLOG-07.E1] a comment of someone else", index: 3, status: 403 },
        { title: "[BLOG-07.E2] a closed language", index: 2, values: { closeDE: true }, status: 409 },
        { title: "[BLOG-07.E3] a marker text", index: 2, text: "reviewing...", status: 400 },
        { title: "[BLOG-07.E4] an index that is no number", index: "abc", status: 400 },
        { title: "[BLOG-07.E4] a broken index", index: "0.5", status: 400 },
        { title: "[BLOG-07.E4] an index past the end", index: "4", status: 400 },
        { title: "[BLOG-07.E4] a negative index", index: "-1", status: 400 },
        { title: "[BLOG-07.E4] the marker of the running review", index: 1, status: 400 },
        { title: "[BLOG-07.E5] a text changed in the meantime", index: 2, old: "older", status: 409 },
        { title: "[BLOG-07.E6] an unknown language", index: 2, lang: "XX", status: 400 }
      ];
      for (const c of refusedEdits) {
        it("should refuse to edit: " + c.title, async function() {
          const blog = await createBlog(Object.assign({ reviewCommentDE: [start, running, own, other] }, c.values));
          const err = await edit(blog, c.lang ?? "DE", c.index, { text: c.text ?? "new", old: c.old });
          should(err.status).eql(c.status);
          should(await storedTexts(blog)).eql(["startreview", "reviewing...", "own", "not mine"]);
          should(await logged(blog)).eql([]);
        });
      }
      it("[BLOG-07.E4] should not let the starter change the start marker", async function() {
        const blog = await createBlog({ reviewCommentDE: [{ user: "user", text: "startreview" }] });
        should((await edit(blog, "DE", 0, { text: "hello" })).status).eql(400);
        should(blog.getClosedReviewCount("DE")).eql(0);
      });
      it("[BLOG-07.1] should delete a comment that is edited to an empty text", async function() {
        const blog = await createBlog({ reviewCommentDE: [start, own, other] });
        should.not.exist(await edit(blog, "DE", 1, { text: " \r\n", old: "own" }));
        should(await storedTexts(blog)).eql(["startreview", "not mine"]);
        should(await logged(blog)).eql([["own", ""]]);
        should(blog.getClosedReviewCount("DE")).eql(1);
      });
      it("[BLOG-07] should accept the old text with the line breaks of a browser", async function() {
        const blog = await createBlog({ reviewCommentDE: [{ user: "user", text: "two\nlines" }] });
        should.not.exist(await edit(blog, "DE", 0, { text: "three", old: "two\r\nlines" }));
        should(await storedTexts(blog)).eql(["three"]);
      });
      it("[BLOG-07] should store and log nothing for an unchanged text", async function() {
        const blog = await createBlog({ reviewCommentDE: [own] });
        should.not.exist(await edit(blog, "DE", 0, { text: "own", old: "own" }));
        should(await logged(blog)).eql([]);
      });

      const refusedComments = [
        { title: "[BLOG-06.E1] a marker text", text: "startreview", status: 400 },
        { title: "[BLOG-06.E2] an empty comment", text: " ", status: 400 },
        { title: "[BLOG-06.E3] a closed language", text: "late", values: { closeDE: true }, status: 409 },
        { title: "[BLOG-06.E4] an unknown language", text: "new", lang: "XX", status: 400 }
      ];
      for (const c of refusedComments) {
        it("should refuse to add: " + c.title, async function() {
          const blog = await createBlog(Object.assign({ reviewCommentDE: [running] }, c.values));
          should((await add(blog, c.lang ?? "DE", c.text)).status).eql(c.status);
          should(await storedTexts(blog)).eql(["reviewing..."]);
          should(await logged(blog)).eql([]);
        });
      }
    });
    it("should reset a review process", function (bddone) {
      blogModule.createNewBlog({ OSMUser: "test" }, { name: "Title", status: "EDIT" }, function(err, newBlog) {
        should.not.exist(err);
        should.exist(newBlog);
        const id = newBlog.id;
        newBlog.addReviewComment("DE", { OSMUser: "user" }, "it is approved.", function(err) {
          should.not.exist(err);

          blogModule.findById(id, function(err, blog) {
            should.not.exist(err);
            should(blog.getStatus("DE")).eql("Review DE");
            blog.deleteAllReviews("DE", { OSMUser: "user2" }, function(err) {
              should.not.exist(err);
              blogModule.findById(id, function(err, blog) {
                should.not.exist(err);
                should(blog.getStatus("DE")).eql("EDIT");
                bddone();
              });
            });
          });
        });
      });
    });
  });
  describe("findById with a database error", function() {
    afterEach(function() { sinon.restore(); });
    it("should call the callback only once, with the error", function(bddone) {
      sinon.stub(pgMap, "findById").callsFake(function(id, module, callback) {
        callback(new Error("db down"));
      });
      const calls = [];
      blogModule.findById(1, function(...args) { calls.push(args); });
      setImmediate(function() {
        should(calls.length).eql(1);
        should(calls[0][0].message).eql("db down");
        bddone();
      });
    });
  });
  describe("findFunctions", function() {
    let idToFindLater;
    before(function (bddone) {
      // Initialise some Test Data for the find functions
      async.series([
        testutil.clearDB,
        function c1(cb) { blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN1", status: "open", startDate: "2015-01-01", endDate: "2016-01-01" }, cb); },
        function c2(cb) { blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN2", status: "open", startDate: "2015-01-01", endDate: "2016-01-01" }, cb); },
        function c3(cb) {
          blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN3", status: "finished", startDate: "2015-01-01", endDate: "2016-01-01" },
            function(err, result) {
              should.not.exist(err);
              idToFindLater = result.id;
              cb(err);
            });
        }

      ], function(err) {
        should.not.exist(err);
        bddone();
      });
    });
    describe("find", function() {
      it("should find multiple objects with sort", function(bddone) {
        blogModule.find({ status: "open" }, { column: "name" }, function(err, result) {
          should.not.exist(err);
          should.exist(result);
          should(result.length).equal(2);
          delete result[0]._meta;
          delete result[0].categories;
          delete result[0].id;
          delete result[0].startDate;
          delete result[0].endDate;
          delete result[1]._meta;
          delete result[1].categories;
          delete result[1].id;
          delete result[1].startDate;
          delete result[1].endDate;
          should(result[0]).eql({ name: "WN1", status: "open", version: 1 });
          should(result[1]).eql({ name: "WN2", status: "open", version: 1 });
          bddone();
        });
      });
    });
    describe("findOne", function() {
      it("should findOne object with sort", function(bddone) {
        blogModule.findOne({ status: "open" }, { column: "name" }, function(err, result) {
          should.not.exist(err);
          should.exist(result);
          delete result._meta;
          delete result.categories;
          delete result.id;
          should(result.name).eql("WN1");
          should(result.status).eql("open");
          should(result.version).eql(1);
          should(toDateKey(result.startDate)).equal("2015-01-01");
          should(toDateKey(result.endDate)).equal("2016-01-01");

          bddone();
        });
      });
    });
    describe("findById", function() {
      it("should find saved Object", function(bddone) {
        blogModule.findById(idToFindLater, function(err, result) {
          should.not.exist(err);
          should.exist(result);
          delete result._meta;
          delete result.categories;
          delete result.id;
          should(result).eql({ name: "WN3", status: "finished", version: 1, startDate: "2015-01-01", endDate: "2016-01-01" });
          bddone();
        });
      });
    });
  });


  describe("runAutoEditMode", function() {
    it("should do nothing if nothing to do", function(bddone) {
      const time = (new Date()).toISOString();
      const dataBefore = {
        blog: [
          { name: "WN1", status: "edit", startDate: "2015-01-01", endDate: time },
          { name: "WN2", status: "edit", startDate: "2015-01-01", endDate: "2016-01-01" },
          { name: "WN3", status: "finished", startDate: "2015-01-01", endDate: "2016-01-01" }]
      };
      const dataAfter = {
        blog: [
          { name: "WN1", status: "edit", startDate: "2015-01-01", endDate: time },
          { name: "WN2", status: "edit", startDate: "2015-01-01", endDate: "2016-01-01" },
          { name: "WN3", status: "finished", startDate: "2015-01-01", endDate: "2016-01-01" },
          { name: "WN4", status: "open", startDate: (new Date("2016-01-02")).toISOString(), endDate: (new Date("2016-01-08")).toISOString() }]
      };
      const testFunction = function testFunction(cb) {
        blogModule.runAutoEditMode(cb);
      };
      testutil.doATest(dataBefore, testFunction, dataAfter, bddone);
    });
    it("should close a blog and create a new", function(bddone) {
      const time = (new Date()).toISOString();
      const dataBefore = {
        blog: [
          { name: "WN1", status: "open", startDate: "2015-01-01", endDate: time },
          { name: "WN2", status: "edit", startDate: "2015-01-01", endDate: "2016-01-01" },
          { name: "WN3", status: "finished", startDate: "2015-01-01", endDate: "2016-01-01" }]
      };
      const dataAfter = {
        blog: [
          { name: "WN1", status: "edit", startDate: "2015-01-01", endDate: time },
          { name: "WN2", status: "edit", startDate: "2015-01-01", endDate: "2016-01-01" },
          { name: "WN3", status: "finished", startDate: "2015-01-01", endDate: "2016-01-01" },
          { name: "WN4", status: "open", startDate: (new Date("2016-01-02")).toISOString(), endDate: (new Date("2016-01-08")).toISOString() }]
      };
      const testFunction = function testFunction(cb) {
        blogModule.runAutoEditMode(cb);
      };
      testutil.doATest(dataBefore, testFunction, dataAfter, bddone);
    });
    it("should close 2 blog and not create new if there is one open and should not be started twice", function(bddone) {
      const time = (new Date()).toISOString();
      const dataBefore = {
        blog: [
          { name: "WN0", status: "open", startDate: "2015-01-01", endDate: time },
          { name: "WN1", status: "open", startDate: "2015-01-01", endDate: time },
          { name: "WN2", status: "open", startDate: "2015-01-01", endDate: "2099-01-01" },
          { name: "WN3", status: "finished", startDate: "2015-01-01", endDate: "2016-01-01" }]
      };
      const dataAfter = {
        blog: [
          { name: "WN0", status: "edit", startDate: "2015-01-01", endDate: time },
          { name: "WN1", status: "edit", startDate: "2015-01-01", endDate: time },
          { name: "WN2", status: "open", startDate: "2015-01-01", endDate: "2099-01-01" },
          { name: "WN3", status: "finished", startDate: "2015-01-01", endDate: "2016-01-01" }]
      };
      const testFunction = function testFunction(cb) {
        async.parallel([
          blogModule.runAutoEditMode,
          blogModule.runAutoEditMode
        ], function (err) {
          should.not.exist(err);
          cb();
        });
      };
      testutil.doATest(dataBefore, testFunction, dataAfter, bddone);
    });
    it("should not close a blog if it is not time", function(bddone) {
      const timein2sec = new Date();
      timein2sec.setTime(timein2sec.getTime() + 2000);
      const time = timein2sec.toISOString();
      const dataBefore = {
        blog: [
          { name: "WN1", status: "open", startDate: "2015-01-01", endDate: time },
          { name: "WN2", status: "edit", startDate: "2015-01-01", endDate: "2016-01-01" },
          { name: "WN3", status: "finished", startDate: "2015-01-01", endDate: "2016-01-01" }]
      };
      const dataAfter = {
        blog: [
          { name: "WN1", status: "open", startDate: "2015-01-01", endDate: time },
          { name: "WN2", status: "edit", startDate: "2015-01-01", endDate: "2016-01-01" },
          { name: "WN3", status: "finished", startDate: "2015-01-01", endDate: "2016-01-01" }]
      };
      const testFunction = function testFunction(cb) {
        blogModule.runAutoEditMode(cb);
      };
      testutil.doATest(dataBefore, testFunction, dataAfter, bddone);
    });
  });
  describe("calculations", function() {
    it("should calculate Time To Close", function(bddone) {
      const time = (new Date()).toISOString();
      let time2 = new Date();
      time2.setDate(time2.getDate() + 3);
      time2 = time2.toISOString();
      const dataBefore = {
        blog: [
          { name: "WN1", status: "open", startDate: "2015-01-01", endDate: time },
          { name: "WN2", status: "edit", startDate: "2015-01-01", endDate: "2016-01-01" },
          { name: "WN3", status: "finished", startDate: "2015-01-01", endDate: "2016-01-01" }],
        change: [
          { oid: 1, blog: "WN1", property: "closeDE", timestamp: time },
          { oid: 1, blog: "WN1", property: "closeEN", timestamp: time2 }
        ]
      };
      const dataAfter = {};
      const testFunction = function testFunction(cb) {
        blogModule.findById(1, function(err, blog) {
          should.not.exist(err);
          blog.calculateTimeToClose(function(err) {
            should.not.exist(err);
            should(blog._timeToClose).eql({ DE: 0, EN: 3 });
            cb();
          });
        });
      };
      testutil.doATest(dataBefore, testFunction, dataAfter, bddone);
    });
  });
  describe("sortArticles", function() {
    /* eslint-disable mocha/no-synchronous-tests */
    it("should not sort without predecessors", function() {
      const input = [{ id: 1 }, { id: 4 }, { id: 3 }];
      const result = blogModule.sortArticles(input);
      should(result).eql([{ id: 1 }, { id: 4 }, { id: 3 }]);
    });
    it("should not sort without predecessors and title", function() {
      const input = [{ id: "1", title: "2" }, { id: "4", title: "1" }, { id: "3", title: "3" }];
      const result = blogModule.sortArticles(input);
      should(result).eql([{ id: "4", title: "1" }, { id: "1", title: "2" }, { id: "3", title: "3" }]);
    });
    it("should sort with predecessors", function() {
      const input = [{ id: 1 }, { id: 4 }, { id: 3, predecessorId: 1 }];
      const result = blogModule.sortArticles(input);
      should(result).eql([{ id: 1 }, { id: 3, predecessorId: 1 }, { id: 4 }]);
    });
    it("should sort with predecessors and title", function() {
      const input = [{ id: 1, title: "2" }, { id: 4, title: "1" }, { id: 3, predecessorId: 1 }];
      const result = blogModule.sortArticles(input);
      should(result).eql([{ id: 4, title: "1" }, { id: 1, title: "2" }, { id: 3, predecessorId: 1 }]);
    });
    it("should place 0 first", function() {
      const input = [{ id: "1" }, { id: "4" }, { id: "3", predecessorId: "0" }];
      const result = blogModule.sortArticles(input);
      should(result).eql([{ id: "3", predecessorId: "0" }, { id: "1" }, { id: "4" }]);
    });
    it("should place 0 first with title", function() {
      const input = [{ id: "1", title: "a" }, { id: "4", title: "b" }, { id: "3", title: "c", predecessorId: "0" }];
      const result = blogModule.sortArticles(input);
      should(result).eql([{ id: "3", title: "c", predecessorId: "0" }, { id: "1", title: "a" }, { id: "4", title: "b" }]);
    });
    it("should sort a longer array", function() {
      const input = [{ id: "1" }, { id: "4" }, { id: "3", predecessorId: "0" }, { id: "5", predecessorId: "8" }, { id: "8", predecessorId: "9" }, { id: "9", predecessorId: "5" }];
      const result = blogModule.sortArticles(input);
      should(result).eql([{ id: "3", predecessorId: "0" }, { id: "1" }, { id: "4" }, { id: "5", predecessorId: "8" }, { id: "9", predecessorId: "5" }, { id: "8", predecessorId: "9" }]);
    });
    it("should sort a longer array based real data", function() {
      const input = [{ id: 11244, predecessorId: 11201 }, { id: 11205, predecessorId: 11209 }, { id: 11201, predecessorId: 11205 }, { id: 11209 }, { id: 11231 }, { id: 11206 }, { id: 11200 }];
      const result = blogModule.sortArticles(input);
      should(result).eql([{ id: 11209 }, { id: 11205, predecessorId: 11209 }, { id: 11201, predecessorId: 11205 }, { id: 11244, predecessorId: 11201 }, { id: 11231 }, { id: 11206 }, { id: 11200 }]);
    });
    /* eslint-enable mocha/no-synchronous-tests */
  });
  describe("getPreviewData disableNotranslation predecessor chain", function() {
    beforeEach(function(bddone) {
      testutil.importData({
        clear: true,
        blog: [{ name: "WN1", status: "edit" }],
        article: [
          { blog: "WN1", id: 1, title: "first", categoryEN: "News", markdownEN: "First article" },
          { blog: "WN1", id: 2, title: "second", categoryEN: "News", predecessorId: 1, markdownEN: "no translation" },
          { blog: "WN1", id: 3, title: "third", categoryEN: "News", predecessorId: 2, markdownEN: "Third article" }
        ]
      }, bddone);
    });
    it("should keep the predecessor chain intact across a removed no translation article", function(bddone) {
      blogModule.findOne({ name: "WN1" }, function(err, blog) {
        should.not.exist(err);
        blog.getPreviewData({ lang: "EN", disableNotranslation: true }, function(err, result) {
          should.not.exist(err);
          const news = result.articles.News;
          should(news.map((a) => String(a.id))).eql(["1", "3"]);
          should(String(news[1].predecessorId)).eql("1");
          bddone();
        });
      });
    });
  });
  describe("copyAllArticles", function () {
    beforeEach(function(bddone) {
      testutil.importData({
        clear: true,
        blog: [{ name: "WN1", status: "edit" }],
        article: [{ blog: "WN1", title: "first", id: 1, markdownDE: "DE Text" },
          { blog: "WN1", title: "first", id: 2, markdownDE: "DE Text", markdownEN: "EN Text" },
          { blog: "WN1", title: "first", id: 3, markdownEN: "EN Text" },
          { blog: "WN1", title: "first", id: 4 }
        ]
      }, bddone);
    });
    it("should copy article and write changelog", function(bddone) {
      blogModule.findOne({ name: "WN1" }, function(err, blog) {
        should.not.exist(err);
        should.exist(blog);
        blog.copyAllArticles({ OSMUser: "Test" }, "DE", "EN", function(err) {
          should.not.exist(err);

          articleModule.find({}, function(err, result) {
            should.not.exist(err);
            should(result.length).eql(4);
            should(result[0].version).eql(2);
            should(result[0].markdownEN).eql("DE Text");
            should(result[1].version).eql(1);
            should(result[1].markdownEN).eql("EN Text");
            should(result[2].version).eql(1);
            should(result[2].markdownEN).eql("EN Text");
            should(result[3].version).eql(1);
            should(result[3].markdownEN).eql(undefined);
            logModule.find({ table: "article" }, function(err, result) {
              should.not.exist(err);
              should(result.length).eql(1);
              should(result[0].blog).eql("WN1");
              should(result[0].user).eql("Test");
              should(result[0].to).eql("DE Text");
              bddone();
            });
          });
        });
      });
    });
    it("should copy article fail when closed", function(bddone) {
      blogModule.findOne({ name: "WN1" }, function(err, blog) {
        should.not.exist(err);
        should.exist(blog);
        // set directly, closeLanguage refuses a language with empty articles (#1137)
        blog.setAndSaveIncludingState({ OSMUser: "Test" }, { closeEN: true }, function(err) {
          should.not.exist(err);
          blog.copyAllArticles({ OSMUser: "Test" }, "DE", "EN", function(err) {
            should.exist(err);
            should(err.message).eql("EN can not be edited");
            bddone();
          });
        });
      });
    });
  });
  describe("translateAllArticles", function () {
    beforeEach(function(bddone) {
      testutil.importData({
        clear: true,
        blog: [{ name: "WN1", status: "edit" }],
        article: [{ blog: "WN1", title: "first", id: 1, markdownDE: "Deutscher *Text*" },
          { blog: "WN1", title: "first", id: 2, markdownDE: "Deutscher *Text*", markdownEN: "English Text already translated." },
          { blog: "WN1", title: "first", id: 3, markdownEN: "English Text, no german one." },
          { blog: "WN1", title: "first", id: 4 }
        ]
      }, bddone);
    });
    it("[BLOG-11] should translate article and write changelog", function(bddone) {
      nock("https://api.deepl.com")
        .post("/v2/translate",
          {
            text: ["<p>Deutscher <em>Text</em></p>\n"],
            source_lang: "DE",
            target_lang: "EN",
            tag_handling: "xml"
          })
        .reply(200, { translations: [{ detected_source_language: "EN", text: "<p>English <b>text</b></p>" }] });
      blogModule.findOne({ name: "WN1" }, function(err, blog) {
        should.not.exist(err);
        should.exist(blog);
        blog.translateAllArticles({ OSMUser: "Test" }, "DE", "EN", "deeplPro", function(err, counts) {
          should.not.exist(err);
          should(counts).eql({ translated: 1, failed: 0 });

          articleModule.find({}, function(err, result) {
            should.not.exist(err);
            should(result.length).eql(4);
            should(result[0].version).eql(2);
            should(result[0].markdownEN).eql("English **text**");
            should(result[1].version).eql(1);
            should(result[1].markdownEN).eql("English Text already translated.");
            should(result[2].version).eql(1);
            should(result[2].markdownEN).eql("English Text, no german one.");
            should(result[3].version).eql(1);
            should(result[3].markdownEN).eql(undefined);
            logModule.find({ table: "article" }, function(err, result) {
              should.not.exist(err);
              should(result.length).eql(1);
              should(result[0].blog).eql("WN1");
              should(result[0].user).eql("deeplPro API Call");
              should(result[0].to).eql("English **text**");
              logModule.find({ table: "blog", property: "translation with deeplPro" }, function(err, result) {
                should.not.exist(err);
                should(result[0].to).eql("DE -> EN");
                bddone();
              });
            });
          });
        });
      });
    });
    it("should copy article fail when closed", function(bddone) {
      blogModule.findOne({ name: "WN1" }, function(err, blog) {
        should.not.exist(err);
        should.exist(blog);
        // set directly, closeLanguage refuses a language with empty articles (#1137)
        blog.setAndSaveIncludingState({ OSMUser: "Test" }, { closeEN: true }, function(err) {
          should.not.exist(err);
          blog.copyAllArticles({ OSMUser: "Test" }, "DE", "EN", function(err) {
            should.exist(err);
            should(err.message).eql("EN can not be edited");
            bddone();
          });
        });
      });
    });
  });

  describe("translate the whole blog", function () {
    const user = { OSMUser: "Test" };
    // promise around the callback API
    function translate(blog, from, to, service) {
      return new Promise((resolve, reject) => {
        blog.translateAllArticles(user, from, to, service, (err, counts) => err ? reject(err) : resolve(counts));
      });
    }
    async function loadBlog(blogData, articles) {
      await testutil.importData({ clear: true, blog: [{ name: "WN1", status: "edit", ...blogData }], article: articles });
      const blog = await blogModule.findOne({ name: "WN1" });
      await new Promise((resolve, reject) => blog.calculateStatus((err) => err ? reject(err) : resolve()));
      return blog;
    }
    const articles = [
      { blog: "WN1", title: "a", id: 1, markdownEN: "Text" },
      { blog: "WN1", title: "b", id: 2, markdownEN: "Text", markdownES: "Texto" },
      { blog: "WN1", title: "c", id: 3, markdownEN: "no translation" },
      { blog: "WN1", title: "d", id: 4 },
      { blog: "WN1", title: "e", id: 5, categoryEN: "Upcoming Events", markdownEN: "Calendar" },
      { blog: "WN1", title: "f", id: 6, categoryEN: "--unpublished--", markdownEN: "Text" },
      { blog: "WN1", title: "g", id: 7, markdownEN: "Text" }
    ];
    afterEach(function() { nock.cleanAll(); });

    it("[BLOG-11] should announce exactly the number of texts it then translates", async function() {
      const blog = await loadBlog({}, articles);
      should(blog.countToTranslate("EN", "ES")).eql(2);
      should(await translate(blog, "EN", "ES", "copy")).eql({ translated: 2, failed: 0 });
      should(await translate(blog, "EN", "ES", "copy")).eql({ translated: 0, failed: 0 });
    });
    it("[BLOG-11.E3] should go on after a failed article and count it", async function() {
      const blog = await loadBlog({}, articles);
      nock("https://api.deepl.com").post("/v2/translate").reply(456, { message: "Quota exceeded" });
      nock("https://api.deepl.com").post("/v2/translate").reply(200, { translations: [{ text: "<p>Texto</p>" }] });
      should(await translate(blog, "EN", "ES", "deeplPro")).eql({ translated: 1, failed: 1 });
      const failed = await articleModule.findById(1);
      should(failed.markdownES).be.undefined();
      should(failed.commentList[0].text).eql("Problem with translation");
    });
    it("[BLOG-11.E2] should refuse a closed target language", async function() {
      const blog = await loadBlog({ closeES: true }, articles);
      await translate(blog, "EN", "ES", "copy").should.be.rejectedWith({ status: 409, message: "ES can not be edited" });
    });
    it("[BLOG-11.E4] should refuse unknown languages and services without a log entry", async function() {
      const blog = await loadBlog({}, articles);
      await translate(blog, "EN", "XX", "copy").should.be.rejectedWith({ status: 400 });
      await translate(blog, "constructor", "ES", "copy").should.be.rejectedWith({ status: 400 });
      await translate(blog, "EN", "EN", "copy").should.be.rejectedWith({ status: 400 });
      await translate(blog, "EN", "ES", "deepl").should.be.rejectedWith({ status: 400 });
      await translate(blog, "EN", "ES", "deeplUsage").should.be.rejectedWith({ status: 400 });
      const entries = await logModule.find({ table: "blog" });
      should(entries.filter((entry) => entry.property.startsWith("translation"))).eql([]);
    });

    const pairsOf = (offer) => offer.groups.map((g) => g.title + ": " + g.pairs.map((p) => p.from + ">" + p.to + " " + p.count).join(", "));
    it("[BLOG-11] should offer the phone language into EN and EN into all active languages", async function() {
      const offer = blogTranslationOffer(await loadBlog({}, articles), ["DE"], ["DE", "EN", "ES"]);
      should(pairsOf(offer)).eql(["Into EN: DE>EN 0", "From EN: EN>DE 3, EN>ES 2"]);
      should(offer.locked).eql([]);
    });
    it("[BLOG-11] should offer only translations from EN if the phone language is EN", async function() {
      const offer = blogTranslationOffer(await loadBlog({}, articles), ["EN"], ["EN", "ES"]);
      should(pairsOf(offer)).eql(["From EN: EN>ES 2"]);
    });
    it("[BLOG-11] should offer a pair without EN in both directions", async function() {
      const offer = blogTranslationOffer(await loadBlog({}, articles), ["ES", "DE"], []);
      should(pairsOf(offer).at(-1)).eql("Between your languages: ES>DE 1, DE>ES 0");
    });
    it("[BLOG-11.E2] should list closed languages instead of offering them", async function() {
      const offer = blogTranslationOffer(await loadBlog({ closeES: true, closeEN: true }, articles), ["DE"], ["EN", "ES"]);
      should(pairsOf(offer)).eql(["From EN: EN>DE 3"]);
      should(offer.locked).eql(["EN", "ES"]);
    });
  });

  describe("createTeamString", function() {
    beforeEach(function(bddone) {
      testutil.importData({
        clear: true,
        blog: [{ name: "WN1", status: "edit" }]
      }, bddone);
    });
    it("excludes wp-reconcile's synthetic migration users (wp-backport, wp-oldimport) from the credit sentence", function(bddone) {
      async.parallel([
        function writeAlice(cb) { logModule.log({ user: "Alice", blog: "WN1", oid: "1", property: "reviewCommentEN" }, cb); },
        function writeBackport(cb) { logModule.log({ user: "wp-backport", blog: "WN1", oid: "2", property: "reviewCommentEN" }, cb); },
        function writeOldimport(cb) { logModule.log({ user: "wp-oldimport", blog: "WN1", oid: "3", property: "reviewCommentEN" }, cb); }
      ], function(err) {
        should.not.exist(err);
        blogModule.findOne({ name: "WN1" }, function(err, blog) {
          should.not.exist(err);
          blog.createTeamString("EN", function(err, result) {
            should.not.exist(err);
            result.should.containEql("Alice");
            result.should.not.containEql("wp-backport");
            result.should.not.containEql("wp-oldimport");
            bddone();
          });
        });
      });
    });
    it("excludes the service users ClaudeAI (First Draft) and DeepL from the credit sentence", async function() {
      for (let i = 0; i < 3; i++) {
        await logModule.log({ user: "Alice", blog: "WN1", oid: String(i), property: "markdownEN" });
        await logModule.log({ user: "ClaudeAI", blog: "WN1", oid: String(i), property: "markdownEN" });
        await logModule.log({ user: "deeplPro API Call", blog: "WN1", oid: String(i), property: "markdownEN" });
      }
      const blog = await blogModule.findOne({ name: "WN1" });
      const result = await new Promise((resolve, reject) => blog.createTeamString("EN", (err, r) => (err) ? reject(err) : resolve(r)));
      result.should.containEql("Alice");
      result.should.not.containEql("ClaudeAI");
      result.should.not.containEql("deeplPro");
    });
    for (const known of [true, false]) {
      it("shows HTML characters in the name of " + (known ? "a user" : "someone who is no user any more") + " as text", async function() {
        const name = "Alice <u>& Bob</u>";
        if (known) await userModule.createNewUser({ OSMUser: name });
        await logModule.log({ user: name, blog: "WN1", oid: "1", property: "reviewCommentEN" });
        const blog = await blogModule.findOne({ name: "WN1" });
        const result = await new Promise((resolve, reject) => blog.createTeamString("EN", (err, r) => (err) ? reject(err) : resolve(r)));
        result.should.containEql("Alice &lt;u&gt;&amp; Bob&lt;/u&gt;");
        result.should.not.containEql("<u>");
      });
    }
    it("URL-encodes spaces in the OSM username instead of leaving them literal in the href", function(bddone) {
      userModule.createNewUser({ OSMUser: "Laura Barroso" }, function(err) {
        should.not.exist(err);
        logModule.log({ user: "Laura Barroso", blog: "WN1", oid: "1", property: "reviewCommentEN" }, function(err) {
          should.not.exist(err);
          blogModule.findOne({ name: "WN1" }, function(err, blog) {
            should.not.exist(err);
            blog.createTeamString("EN", function(err, result) {
              should.not.exist(err);
              result.should.containEql("https://www.openstreetmap.org/user/Laura%20Barroso");
              result.should.not.containEql("https://www.openstreetmap.org/user/Laura Barroso");
              bddone();
            });
          });
        });
      });
    });
    it("excludes any configured apiKeys user (not just the hardcoded wp-backport) from the credit sentence", function(bddone) {
      // config.test.yaml's apiKeys.testapikey.dataadmin maps to "dataAdmin-TestUser" -
      // same mechanism notification/migrationFilter.js already uses to keep
      // API-key-attributed writers out of mail/Slack notifications.
      async.parallel([
        function writeAlice(cb) { logModule.log({ user: "Alice", blog: "WN1", oid: "1", property: "reviewCommentEN" }, cb); },
        function writeDataAdmin(cb) { logModule.log({ user: "dataAdmin-TestUser", blog: "WN1", oid: "2", property: "reviewCommentEN" }, cb); }
      ], function(err) {
        should.not.exist(err);
        blogModule.findOne({ name: "WN1" }, function(err, blog) {
          should.not.exist(err);
          blog.createTeamString("EN", function(err, result) {
            should.not.exist(err);
            result.should.containEql("Alice");
            result.should.not.containEql("dataAdmin-TestUser");
            bddone();
          });
        });
      });
    });
  });

  describe("Helper Functions", function() {
    it("should sanitize Blog Key", async function() {
      should(blogModule.sanitizeBlogKey("WN34887")).eql("WN34887");
      should(blogModule.sanitizeBlogKey("blog34887")).eql("34887");
      should(blogModule.sanitizeBlogKey("blog348\n87")).eql("34887");
      // pseudo blogs of the "Orphaned Article" menu (#1037)
      should(blogModule.sanitizeBlogKey("Trash")).eql("Trash");
      should(blogModule.sanitizeBlogKey("TBC")).eql("TBC");
      should(blogModule.sanitizeBlogKey("Future")).eql("Future");
    });
  });

  describe("findBlogsForOutstandingExport", function() {
    beforeEach(function(bddone) {
      testutil.clearDB(bddone);
    });

    it("should return an empty array when there are no blogs at all", function(bddone) {
      blogModule.findBlogsForOutstandingExport("HugoDownload", ["DE", "EN"], function(err, result) {
        should.not.exist(err);
        should(result).eql([]);
        bddone();
      });
    });

    it("should return a blog that is closed for the language and not yet exported", function(bddone) {
      blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN2000", status: "edit", closeDE: true }, function(err) {
        should.not.exist(err);
        blogModule.findBlogsForOutstandingExport("HugoDownload", ["DE", "EN"], function(err, result) {
          should.not.exist(err);
          should(result.length).equal(1);
          should(result[0].name).equal("WN2000");
          bddone();
        });
      });
    });

    it("should not return a blog already exported under this profile+lang", function(bddone) {
      blogModule.createNewBlog({ OSMUser: "test" }, {
        name: "WN2001",
        status: "closed",
        closeDE: true,
        exportedBy: { HugoDownload: { DE: "2020-01-01T00:00:00.000Z" } }
      }, function(err) {
        should.not.exist(err);
        blogModule.findBlogsForOutstandingExport("HugoDownload", ["DE"], function(err, result) {
          should.not.exist(err);
          should(result).eql([]);
          bddone();
        });
      });
    });

    it("should not return a blog with status open, even if closed for the language", function(bddone) {
      blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN2002", status: "open", closeDE: true }, function(err) {
        should.not.exist(err);
        blogModule.findBlogsForOutstandingExport("HugoDownload", ["DE"], function(err, result) {
          should.not.exist(err);
          should(result).eql([]);
          bddone();
        });
      });
    });

    it("should return only the not-yet-exported blogs among several candidates", function(bddone) {
      async.series([
        function(cb) { blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN2003", status: "edit", closeDE: true }, cb); },
        function(cb) {
          blogModule.createNewBlog({ OSMUser: "test" }, {
            name: "WN2004",
            status: "closed",
            closeDE: true,
            exportedBy: { HugoDownload: { DE: "2020-01-01T00:00:00.000Z" } }
          }, cb);
        },
        function(cb) { blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN2005", status: "open", closeDE: true }, cb); }
      ], function(err) {
        should.not.exist(err);
        blogModule.findBlogsForOutstandingExport("HugoDownload", ["DE"], function(err, result) {
          should.not.exist(err);
          should(result.length).equal(1);
          should(result[0].name).equal("WN2003");
          bddone();
        });
      });
    });

    describe("minBlogNumber / maxBlogNumber", function() {
      beforeEach(function(bddone) {
        async.series([
          function(cb) { blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN2010", status: "edit", closeDE: true }, cb); },
          function(cb) { blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN2020", status: "edit", closeDE: true }, cb); },
          function(cb) { blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN2030", status: "edit", closeDE: true }, cb); }
        ], bddone);
      });

      it("should only return blogs within [minBlogNumber, maxBlogNumber]", function(bddone) {
        blogModule.findBlogsForOutstandingExport("HugoDownload", ["DE"], { minBlogNumber: 2015, maxBlogNumber: 2025 }, function(err, result) {
          should.not.exist(err);
          should(result.length).equal(1);
          should(result[0].name).equal("WN2020");
          bddone();
        });
      });

      it("should only apply minBlogNumber when maxBlogNumber is omitted", function(bddone) {
        blogModule.findBlogsForOutstandingExport("HugoDownload", ["DE"], { minBlogNumber: 2020 }, function(err, result) {
          should.not.exist(err);
          const names = result.map((b) => b.name).sort();
          should(names).eql(["WN2020", "WN2030"]);
          bddone();
        });
      });

      it("should only apply maxBlogNumber when minBlogNumber is omitted", function(bddone) {
        blogModule.findBlogsForOutstandingExport("HugoDownload", ["DE"], { maxBlogNumber: 2020 }, function(err, result) {
          should.not.exist(err);
          const names = result.map((b) => b.name).sort();
          should(names).eql(["WN2010", "WN2020"]);
          bddone();
        });
      });

      it("should return all outstanding blogs when no range is given (backward compatible)", function(bddone) {
        blogModule.findBlogsForOutstandingExport("HugoDownload", ["DE"], function(err, result) {
          should.not.exist(err);
          should(result.length).equal(3);
          bddone();
        });
      });
    });
  });

  describe("buildOutstandingExportZip", function() {
    afterEach(function() {
      sinon.restore();
    });

    beforeEach(function(bddone) {
      testutil.importData({
        clear: true,
        blog: [
          { name: "WN2200", status: "edit", categories: [{ EN: "Mapping", DE: "Mapping" }], closeDE: true },
          { name: "WN2201", status: "edit", categories: [{ EN: "Mapping", DE: "Mapping" }], closeDE: true }
        ],
        article: [
          { blog: "WN2200", title: "Article one", markdownDE: "* Article one DE", category: "Mapping" },
          { blog: "WN2201", title: "Article two", markdownDE: "* Article two DE", category: "Mapping" }
        ]
      }, bddone);
    });

    it("should reject a profile without pathTemplate", function(bddone) {
      blogModule.buildOutstandingExportZip("OsmbcDownload", ["DE"], function(err) {
        should.exist(err);
        should(err.message).containEql("pathTemplate");
        bddone();
      });
    });

    it("should skip a blog that fails to render but still export the others", function(bddone) {
      const originalCreateRenderer = blogRenderer.createRenderer;
      sinon.stub(blogRenderer, "createRenderer").callsFake(function(type, blog, options) {
        if (blog.name === "WN2200") throw new Error("Simulated render failure");
        return originalCreateRenderer(type, blog, options);
      });

      blogModule.buildOutstandingExportZip("HugoDownload", ["DE"], function(err, result) {
        should.not.exist(err);
        should.exist(result.archive);
        should(result.failures.length).equal(1);
        should(result.failures[0].blog.name).equal("WN2200");
        should(result.failures[0].lang).equal("DE");
        should(result.toMark.length).equal(1);
        should(result.toMark[0].blog.name).equal("WN2201");
        bddone();
      });
    });

    it("should continue past a failing language of one blog to both other languages and the next blog", function(bddone) {
      testutil.importData({
        clear: true,
        blog: [
          { name: "WN256", status: "edit", categories: [{ EN: "Mapping", DE: "Mapping" }], closeDE: true, closeEN: true },
          { name: "WN255", status: "edit", categories: [{ EN: "Mapping", DE: "Mapping" }], closeDE: true }
        ],
        article: [
          { blog: "WN256", title: "Article 256", markdownDE: "* Article 256 DE", markdownEN: "* Article 256 EN", category: "Mapping" },
          { blog: "WN255", title: "Article 255", markdownDE: "* Article 255 DE", category: "Mapping" }
        ]
      }, function(err) {
        should.not.exist(err);

        // Only WN256/EN fails to render - WN256/DE (processed first) and
        // WN255/DE (the next blog) must still make it through.
        const originalCreateRenderer = blogRenderer.createRenderer;
        sinon.stub(blogRenderer, "createRenderer").callsFake(function(type, blog, options) {
          const realRenderer = originalCreateRenderer(type, blog, options);
          return {
            renderBlog(lang, data) {
              if (blog.name === "WN256" && lang === "EN") {
                throw new Error("Simulated render failure for WN256/EN");
              }
              return realRenderer.renderBlog(lang, data);
            }
          };
        });

        blogModule.buildOutstandingExportZip("HugoDownload", ["DE", "EN"], function(err, result) {
          should.not.exist(err);
          should.exist(result.archive);

          should(result.failures.length).equal(1);
          should(result.failures[0].blog.name).equal("WN256");
          should(result.failures[0].lang).equal("EN");

          const marked = result.toMark.map((m) => `${m.blog.name}:${m.lang}`).sort();
          should(marked).eql(["WN255:DE", "WN256:DE"]);
          bddone();
        });
      });
    });
  });

  describe("findBlogsClosedSince", function() {
    beforeEach(function(bddone) {
      testutil.clearDB(bddone);
    });

    it("should return an empty array when there are no blogs at all", function(bddone) {
      blogModule.findBlogsClosedSince("2020-01-01", ["DE", "EN"], function(err, result) {
        should.not.exist(err);
        should(result).eql([]);
        bddone();
      });
    });

    it("should return a blog closed on/after since", function(bddone) {
      blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN2400", status: "edit" }, true, function(err, blog) {
        should.not.exist(err);
        blog.closeLanguage("DE", { OSMUser: "test" }, function(err) {
          should.not.exist(err);
          blogModule.findBlogsClosedSince("2020-01-01", ["DE", "EN"], function(err, result) {
            should.not.exist(err);
            should(result.length).equal(1);
            should(result[0].blog.name).equal("WN2400");
            should(result[0].langs).eql(["DE"]);
            bddone();
          });
        });
      });
    });

    it("should not return a blog whose only matching close event lies before since", function(bddone) {
      blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN2401", status: "edit", closeDE: true }, function(err, blog) {
        should.not.exist(err);
        logModule.log({
          oid: blog.id, blog: blog.name, table: "blog", property: "closeDE", to: true, timestamp: new Date("2019-01-01")
        }, function(err) {
          should.not.exist(err);
          blogModule.findBlogsClosedSince("2020-01-01", ["DE"], function(err, result) {
            should.not.exist(err);
            should(result).eql([]);
            bddone();
          });
        });
      });
    });

    it("should drop a language that was closed since `since` but has been reopened again", function(bddone) {
      blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN2402", status: "edit" }, true, function(err, blog) {
        should.not.exist(err);
        async.series([
          function(cb) { blog.closeLanguage("DE", { OSMUser: "test" }, cb); },
          function(cb) {
            blogModule.findOne({ name: "WN2402" }, function(err, freshBlog) {
              if (err) return cb(err);
              freshBlog.reopenLanguage("DE", { OSMUser: "test" }, "test correction", cb);
            });
          }
        ], function(err) {
          should.not.exist(err);
          blogModule.findBlogsClosedSince("2020-01-01", ["DE"], function(err, result) {
            should.not.exist(err);
            should(result).eql([]);
            bddone();
          });
        });
      });
    });

    it("should only include the requested langs, even if another lang was also closed since `since`", function(bddone) {
      blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN2403", status: "edit" }, true, function(err, blog) {
        should.not.exist(err);
        async.series([
          function(cb) { blog.closeLanguage("DE", { OSMUser: "test" }, cb); },
          function(cb) {
            blogModule.findOne({ name: "WN2403" }, function(err, freshBlog) {
              if (err) return cb(err);
              freshBlog.closeLanguage("EN", { OSMUser: "test" }, cb);
            });
          }
        ], function(err) {
          should.not.exist(err);
          blogModule.findBlogsClosedSince("2020-01-01", ["DE"], function(err, result) {
            should.not.exist(err);
            should(result.length).equal(1);
            should(result[0].langs).eql(["DE"]);
            bddone();
          });
        });
      });
    });

    it("should not require or touch exportedBy", function(bddone) {
      blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN2404", status: "edit" }, true, function(err, blog) {
        should.not.exist(err);
        blog.closeLanguage("DE", { OSMUser: "test" }, function(err) {
          should.not.exist(err);
          blogModule.findBlogsClosedSince("2020-01-01", ["DE"], function(err, result) {
            should.not.exist(err);
            should(result.length).equal(1);
            blogModule.findOne({ name: "WN2404" }, function(err, freshBlog) {
              should.not.exist(err);
              should(freshBlog.exportedBy).be.undefined();
              bddone();
            });
          });
        });
      });
    });

    describe("minBlogNumber / maxBlogNumber", function() {
      beforeEach(function(bddone) {
        async.series([
          function(cb) {
            blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN2410", status: "edit" }, true, function(err, blog) {
              if (err) return cb(err);
              blog.closeLanguage("DE", { OSMUser: "test" }, cb);
            });
          },
          function(cb) {
            blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN2420", status: "edit" }, true, function(err, blog) {
              if (err) return cb(err);
              blog.closeLanguage("DE", { OSMUser: "test" }, cb);
            });
          },
          function(cb) {
            blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN2430", status: "edit" }, true, function(err, blog) {
              if (err) return cb(err);
              blog.closeLanguage("DE", { OSMUser: "test" }, cb);
            });
          }
        ], bddone);
      });

      it("should only return blogs within [minBlogNumber, maxBlogNumber]", function(bddone) {
        blogModule.findBlogsClosedSince("2020-01-01", ["DE"], { minBlogNumber: 2415, maxBlogNumber: 2425 }, function(err, result) {
          should.not.exist(err);
          should(result.length).equal(1);
          should(result[0].blog.name).equal("WN2420");
          bddone();
        });
      });
    });
  });

  describe("buildClosedSinceExportZip", function() {
    beforeEach(function(bddone) {
      testutil.importData({
        clear: true,
        blog: [
          { name: "WN2500", status: "edit", categories: [{ EN: "Mapping", DE: "Mapping" }] }
        ],
        article: [
          { blog: "WN2500", title: "Article one", markdownDE: "* Article one DE", category: "Mapping" }
        ]
      }, bddone);
    });

    it("should reject a profile without pathTemplate", function(bddone) {
      blogModule.buildClosedSinceExportZip("OsmbcDownload", "2020-01-01", ["DE"], function(err) {
        should.exist(err);
        should(err.message).containEql("pathTemplate");
        bddone();
      });
    });

    it("should render the blog closed since the given date and not touch exportedBy", function(bddone) {
      blogModule.findOne({ name: "WN2500" }, function(err, blog) {
        should.not.exist(err);
        blog.closeLanguage("DE", { OSMUser: "test" }, function(err) {
          should.not.exist(err);
          blogModule.buildClosedSinceExportZip("HugoDownload", "2020-01-01", ["DE"], function(err, result) {
            should.not.exist(err);
            should.exist(result.archive);
            should(result.toMark.length).equal(1);
            should(result.toMark[0].blog.name).equal("WN2500");
            blogModule.findOne({ name: "WN2500" }, function(err, freshBlog) {
              should.not.exist(err);
              should(freshBlog.exportedBy).be.undefined();
              bddone();
            });
          });
        });
      });
    });
  });

  describe("markAsExported", function() {
    afterEach(function() {
      sinon.restore();
    });

    beforeEach(function(bddone) {
      testutil.clearDB(bddone);
    });

    it("should set the marker without creating a Postgres changes-log entry", function(bddone) {
      blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN2300", status: "closed", closeDE: true }, function(err, blog) {
        should.not.exist(err);
        blog.markAsExported({ OSMUser: "apikey:hugoPipeline" }, "HugoDownload", "DE", function(err) {
          should.not.exist(err);
          testutil.getJsonWithId("blog", blog.id, function(err, result) {
            should.not.exist(err);
            should.exist(result.exportedBy.HugoDownload.DE);
            // Goes through setAndSave like every mutation, but
            // LogModuleReceiver is wrapped in a FilterReceiver (see
            // notification/messageCenter.js) that skips exportedBy-only
            // changes, so editors never see this in the blog history tab.
            logModule.find({ oid: blog.id, property: "exportedBy" }, function(err, result) {
              should.not.exist(err);
              should(result.length).equal(0);
              bddone();
            });
          });
        });
      });
    });

    it("should write an entry to the text export log, attributing the given user", function(bddone) {
      const infoStub = sinon.stub(ExportLogWriterForTestOnly.logger, "info");
      blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN2301", status: "closed", closeDE: true }, function(err, blog) {
        should.not.exist(err);
        blog.markAsExported({ OSMUser: "apikey:hugoPipeline" }, "HugoDownload", "DE", function(err) {
          should.not.exist(err);
          should(infoStub.calledOnce).be.True();
          const logEntry = infoStub.getCall(0).args[0];
          should(logEntry.user).equal("apikey:hugoPipeline");
          should(logEntry.blog).equal("WN2301");
          should(logEntry.exportProfile).equal("HugoDownload");
          should(logEntry.lang).equal("DE");
          bddone();
        });
      });
    });
  });

  describe("exportedBy marker reset", function() {
    beforeEach(function(bddone) {
      testutil.clearDB(bddone);
    });

    it("should clear the exportedBy marker for a language when it is reopened via reopenLanguage", function(bddone) {
      blogModule.createNewBlog({ OSMUser: "test" }, {
        name: "WN2100",
        status: "edit",
        closeDE: true,
        closeEN: true,
        exportedBy: {
          HugoDownload: { DE: "2020-01-01T00:00:00.000Z", EN: "2020-01-01T00:00:00.000Z" }
        }
      }, function(err, blog) {
        should.not.exist(err);
        blog.reopenLanguage("DE", { OSMUser: "user" }, "test correction", function(err) {
          should.not.exist(err);
          testutil.getJsonWithId("blog", blog.id, function(err, result) {
            should.not.exist(err);
            should(result.exportedBy.HugoDownload).not.have.property("DE");
            should(result.exportedBy.HugoDownload.EN).equal("2020-01-01T00:00:00.000Z");
            bddone();
          });
        });
      });
    });

    it("should clear all exportedBy markers when the blog status changes to edit", function(bddone) {
      blogModule.createNewBlog({ OSMUser: "test" }, {
        name: "WN2101",
        status: "closed",
        exportedBy: {
          HugoDownload: { DE: "2020-01-01T00:00:00.000Z", EN: "2020-01-01T00:00:00.000Z" }
        }
      }, function(err, blog) {
        should.not.exist(err);
        blog.setAndSaveIncludingState({ OSMUser: "user" }, { status: "edit" }, function(err) {
          should.not.exist(err);
          testutil.getJsonWithId("blog", blog.id, function(err, result) {
            should.not.exist(err);
            should(result.exportedBy).eql({});
            bddone();
          });
        });
      });
    });
  });
});
