import should from "should";
import nock from "nock";
import MockDate from "mockdate";

import testutil from "./testutil.js";

import config from "../config.js";
import blogModule from "../model/blog.js";
import articleModule from "../model/article.js";
import logModule from "../model/logModule.js";
import { runTransitionSweep, getUpcomingActions, getNextActions, stopTransitionScheduler } from "../model/blogTransitionScheduler.js";

describe("model/blogTransitionScheduler", function() {
  let originalGetValue;

  before(function(done) {
    nock("https://missingmattermost.example.com/")
      .post(/\/services\/.*/)
      .times(999)
      .reply(200, "ok");
    done();
  });

  after(function(done) {
    nock.cleanAll();
    done();
  });

  beforeEach(function(done) {
    process.env.TZ = "Europe/Amsterdam";
    originalGetValue = null;
    testutil.clearDB(done);
  });

  afterEach(function(done) {
    if (originalGetValue) {
      config.getValue = originalGetValue;
      originalGetValue = null;
    }
    done();
  });

  it("closes a language after delay if two reviews exist", function(done) {
    originalGetValue = config.getValue;
    config.getValue = function(key, subkey, options) {
      if (key === "Transition") {
        return {
          enabled: true,
          scheduleCron: "*/1 * * * *",
          runOnStart: true,
          AutoEditMode: {
            enabled: false
          },
          AutoLanguageClose: {
            enabled: true,
            delayDays: 3,
            minReviews: 2,
            blogStatusFilter: ["edit"],
            onlyIfNotExported: true,
            languages: ["DE"],
            actorUser: "autoclose-review"
          }
        };
      }
      return originalGetValue.call(config, key, subkey, options);
    };

    // milliseconds like the rule, setDate() would be off by an hour across a DST change
    const oldDate = new Date(Date.now() - (3 * 24 * 60 + 30) * 60 * 1000);

    const blog = blogModule.create({
      name: "WN900",
      status: "edit",
      endDate: oldDate.toISOString(),
      reviewCommentDE: [
        { user: "reviewerA", text: "ok", timestamp: new Date() },
        { user: "reviewerB", text: "looks good", timestamp: new Date() }
      ]
    });

    blog.save(function(err) {
      should.not.exist(err);
      runTransitionSweep(function(err2) {
        config.getValue = originalGetValue;
        originalGetValue = null;
        should.not.exist(err2);

        blogModule.findOne({ name: "WN900" }, function(err3, updated) {
          should.not.exist(err3);
          should(updated.closeDE).equal(true);
          done();
        });
      });
    });
  });

  it("does not close a language if only one review exists", function(done) {
    originalGetValue = config.getValue;
    config.getValue = function(key, subkey, options) {
      if (key === "Transition") {
        return {
          enabled: true,
          scheduleCron: "*/1 * * * *",
          runOnStart: true,
          AutoEditMode: {
            enabled: false
          },
          AutoLanguageClose: {
            enabled: true,
            delayDays: 3,
            minReviews: 2,
            blogStatusFilter: ["edit"],
            onlyIfNotExported: true,
            languages: ["DE"],
            actorUser: "autoclose-review"
          }
        };
      }
      return originalGetValue.call(config, key, subkey, options);
    };

    const oldDate = new Date();
    oldDate.setDate(oldDate.getDate() - 6);

    const blog = blogModule.create({
      name: "WN901",
      status: "edit",
      endDate: oldDate.toISOString(),
      reviewCommentDE: [
        { user: "reviewerA", text: "ok", timestamp: new Date() }
      ]
    });

    blog.save(function(err) {
      should.not.exist(err);
      runTransitionSweep(function(err2) {
        config.getValue = originalGetValue;
        originalGetValue = null;
        should.not.exist(err2);

        blogModule.findOne({ name: "WN901" }, function(err3, updated) {
          should.not.exist(err3);
          should(updated.closeDE).not.equal(true);
          done();
        });
      });
    });
  });

  it("respects delay in minutes and does not close too early", function(done) {
    originalGetValue = config.getValue;
    config.getValue = function(key, subkey, options) {
      if (key === "Transition") {
        return {
          enabled: true,
          scheduleCron: "*/1 * * * *",
          runOnStart: true,
          AutoEditMode: {
            enabled: false
          },
          AutoLanguageClose: {
            enabled: true,
            delayDays: 15 / 1440,
            minReviews: 2,
            blogStatusFilter: ["edit"],
            onlyIfNotExported: true,
            languages: ["DE"],
            actorUser: "autoclose-review"
          }
        };
      }
      return originalGetValue.call(config, key, subkey, options);
    };

    const oldDate = new Date();
    oldDate.setMinutes(oldDate.getMinutes() - 10);

    const blog = blogModule.create({
      name: "WN902",
      status: "edit",
      endDate: oldDate.toISOString(),
      reviewCommentDE: [
        { user: "reviewerA", text: "ok", timestamp: new Date() },
        { user: "reviewerB", text: "looks good", timestamp: new Date() }
      ]
    });

    blog.save(function(err) {
      should.not.exist(err);
      runTransitionSweep(function(err2) {
        config.getValue = originalGetValue;
        originalGetValue = null;
        should.not.exist(err2);

        blogModule.findOne({ name: "WN902" }, function(err3, updated) {
          should.not.exist(err3);
          should(updated.closeDE).not.equal(true);
          done();
        });
      });
    });
  });

  describe("AutoTranslate", function() {
    function useTransitionConfig(autoTranslate, autoLanguageClose, autoEditEnabled) {
      originalGetValue = config.getValue;
      config.getValue = function(key, subkey, options) {
        if (key === "Transition") {
          return {
            enabled: true,
            scheduleCron: "*/1 * * * *",
            runOnStart: true,
            AutoEditMode: { enabled: autoEditEnabled === true },
            AutoLanguageClose: autoLanguageClose || { enabled: false },
            AutoTranslate: Object.assign({
              enabled: true,
              sourceLanguage: "EN",
              service: "deeplPro",
              languages: "ALL",
              previousBlogs: 2,
              blogStatusFilter: ["edit"],
              delayDays: 3,
              actorUser: "autotranslate"
            }, autoTranslate)
          };
        }
        return originalGetValue.call(config, key, subkey, options);
      };
    }
    function dueEndDate() {
      // milliseconds like the rule, setDate() would be off by an hour across a DST change
      return new Date(Date.now() - (3 * 24 * 60 + 30) * 60 * 1000).toISOString();
    }
    function importBlogs(blogs, articles, cb) {
      testutil.importData({
        clear: true,
        blog: blogs,
        article: articles || [{ blog: "WN101", title: "a", markdownEN: "English *Text*" }]
      }, cb);
    }
    function nockDeepl(targetLang, times) {
      return nock("https://api.deepl.com")
        .post("/v2/translate", (body) => body.target_lang === targetLang && body.source_lang === "EN")
        .times(times || 1)
        .reply(200, { translations: [{ text: "<p>Translated</p>" }] });
    }
    function sweepAndFindArticles(cb) {
      runTransitionSweep(function(err) {
        should.not.exist(err);
        articleModule.find({}, { column: "id" }, cb);
      });
    }
    afterEach(function() {
      nock.abortPendingRequests();
      nock.cleanAll();
      nock("https://missingmattermost.example.com/")
        .post(/\/services\/.*/)
        .times(999)
        .reply(200, "ok");
    });

    it("translates a language closed in the previous blog and logs the actor user", function(done) {
      useTransitionConfig({});
      const deepl = nockDeepl("DE");
      importBlogs([
        { name: "WN100", status: "closed", closeDE: true },
        { name: "WN101", status: "edit", endDate: dueEndDate() }
      ], [
        { blog: "WN101", title: "a", markdownEN: "English *Text*" },
        { blog: "WN101", title: "b", markdownEN: "English", markdownDE: "Schon da" },
        { blog: "WN101", title: "c", markdownEN: "no translation" },
        { blog: "WN101", title: "d", markdownEN: "English", categoryEN: "--unpublished--" }
      ], function(err) {
        should.not.exist(err);
        sweepAndFindArticles(function(err, articles) {
          should.not.exist(err);
          should(deepl.isDone()).be.true();
          should(articles[0].markdownDE).eql("Translated");
          should(articles[1].markdownDE).eql("Schon da");
          should(articles[2].markdownDE).eql(undefined);
          should(articles[3].markdownDE).eql(undefined);
          // other languages were not closed in a previous blog
          should(articles[0].markdownFR).eql(undefined);
          should(articles[0].markdownES).eql(undefined);
          logModule.find({ table: "blog", property: "translation with deeplPro" }, function(err, logs) {
            should.not.exist(err);
            should(logs.length).eql(1);
            should(logs[0].user).eql("autotranslate");
            should(logs[0].to).eql("EN -> DE");
            done();
          });
        });
      });
    });

    it("translates only once per language although the sweep repeats within the window", function(done) {
      useTransitionConfig({});
      const deepl = nockDeepl("DE");
      importBlogs([
        { name: "WN100", status: "closed", closeDE: true },
        { name: "WN101", status: "edit", endDate: dueEndDate() }
      ], null, function(err) {
        should.not.exist(err);
        runTransitionSweep(function(err) {
          should.not.exist(err);
          should(deepl.isDone()).be.true();
          // an editor empties the translation, the next sweep must not translate again
          articleModule.findOne({ blog: "WN101" }, function(err, article) {
            should.not.exist(err);
            article.setAndSave({ OSMUser: "editor" }, { version: article.version, markdownDE: "" }, function(err) {
              should.not.exist(err);
              runTransitionSweep(function(err) {
                should.not.exist(err);
                logModule.find({ table: "blog", property: "translation with deeplPro" }, function(err, logs) {
                  should.not.exist(err);
                  should(logs.length).eql(1);
                  logModule.find({ table: "blog", property: "autoTranslated" }, function(err, markerLogs) {
                    should.not.exist(err);
                    should(markerLogs.length).eql(0);
                    blogModule.findOne({ name: "WN101" }, function(err, blog) {
                      should.not.exist(err);
                      should(Object.keys(blog.autoTranslated)).eql(["DE"]);
                      getUpcomingActions(function(err, upcoming) {
                        should.not.exist(err);
                        should(upcoming.autoTranslate.blogs[0].translate).eql([]);
                        should(upcoming.autoTranslate.blogs[0].translated).eql(["DE"]);
                        done();
                      });
                    });
                  });
                });
              });
            });
          });
        });
      });
    });

    it("looks two blogs back with previousBlogs 2", function(done) {
      useTransitionConfig({ previousBlogs: 2 });
      const deepl = nockDeepl("DE");
      importBlogs([
        { name: "WN99", status: "closed", closeDE: true },
        { name: "WN100", status: "closed" },
        { name: "WN101", status: "edit", endDate: dueEndDate() }
      ], null, function(err) {
        should.not.exist(err);
        sweepAndFindArticles(function(err, articles) {
          should.not.exist(err);
          should(deepl.isDone()).be.true();
          should(articles[0].markdownDE).eql("Translated");
          done();
        });
      });
    });

    it("looks only one blog back with previousBlogs 1", function(done) {
      useTransitionConfig({ previousBlogs: 1 });
      importBlogs([
        { name: "WN99", status: "closed", closeDE: true },
        { name: "WN100", status: "closed" },
        { name: "WN101", status: "edit", endDate: dueEndDate() }
      ], null, function(err) {
        should.not.exist(err);
        sweepAndFindArticles(function(err, articles) {
          should.not.exist(err);
          should(articles[0].markdownDE).eql(undefined);
          should(articles[0].version).eql(1);
          done();
        });
      });
    });

    it("skips a language that is already closed in the current blog", function(done) {
      useTransitionConfig({});
      importBlogs([
        { name: "WN100", status: "closed", closeDE: true },
        { name: "WN101", status: "edit", endDate: dueEndDate(), closeDE: true }
      ], null, function(err) {
        should.not.exist(err);
        sweepAndFindArticles(function(err, articles) {
          should.not.exist(err);
          should(articles[0].markdownDE).eql(undefined);
          should(articles[0].version).eql(1);
          done();
        });
      });
    });

    it("does nothing outside the time window", function(done) {
      useTransitionConfig({});
      const oldDate = new Date();
      oldDate.setDate(oldDate.getDate() - 6);
      importBlogs([
        { name: "WN100", status: "closed", closeDE: true },
        { name: "WN101", status: "edit", endDate: oldDate.toISOString() }
      ], null, function(err) {
        should.not.exist(err);
        sweepAndFindArticles(function(err, articles) {
          should.not.exist(err);
          should(articles[0].markdownDE).eql(undefined);
          should(articles[0].version).eql(1);
          done();
        });
      });
    });

    it("does nothing without a valid source language", function(done) {
      useTransitionConfig({ sourceLanguage: "XX" });
      importBlogs([
        { name: "WN100", status: "closed", closeDE: true },
        { name: "WN101", status: "edit", endDate: dueEndDate() }
      ], null, function(err) {
        should.not.exist(err);
        sweepAndFindArticles(function(err, articles) {
          should.not.exist(err);
          should(articles[0].markdownDE).eql(undefined);
          should(articles[0].version).eql(1);
          done();
        });
      });
    });

    it("does nothing when disabled", function(done) {
      useTransitionConfig({ enabled: false });
      importBlogs([
        { name: "WN100", status: "closed", closeDE: true },
        { name: "WN101", status: "edit", endDate: dueEndDate() }
      ], null, function(err) {
        should.not.exist(err);
        sweepAndFindArticles(function(err, articles) {
          should.not.exist(err);
          should(articles[0].markdownDE).eql(undefined);
          done();
        });
      });
    });

    it("translates before the language close of the same sweep", function(done) {
      useTransitionConfig({}, {
        enabled: true,
        delayDays: 3,
        minReviews: 1,
        blogStatusFilter: ["edit"],
        onlyIfNotExported: true,
        languages: ["DE"],
        actorUser: "autoclose-review"
      });
      const deepl = nockDeepl("DE");
      importBlogs([
        { name: "WN100", status: "closed", closeDE: true },
        {
          name: "WN101",
          status: "edit",
          endDate: dueEndDate(),
          reviewCommentDE: [{ user: "reviewerA", text: "ok", timestamp: new Date() }]
        }
      ], null, function(err) {
        should.not.exist(err);
        sweepAndFindArticles(function(err, articles) {
          should.not.exist(err);
          should(deepl.isDone()).be.true();
          should(articles[0].markdownDE).eql("Translated");
          blogModule.findOne({ name: "WN101" }, function(err, blog) {
            should.not.exist(err);
            should(blog.closeDE).eql(true);
            done();
          });
        });
      });
    });

    describe("getUpcomingActions", function() {
      const closeConfig = {
        enabled: true,
        delayDays: 2,
        minReviews: 2,
        blogStatusFilter: ["edit"],
        onlyIfNotExported: true,
        languages: ["DE", "FR"]
      };
      function inDays(days) {
        const date = new Date();
        date.setDate(date.getDate() + days);
        return date.toISOString();
      }
      const reviews = [
        { user: "reviewerA", text: "ok", timestamp: new Date() },
        { user: "reviewerB", text: "ok", timestamp: new Date() }
      ];

      it("lists translate, skipped and done languages and close candidates without changing anything", function(done) {
        useTransitionConfig({}, closeConfig);
        const endDate = inDays(1);
        importBlogs([
          { name: "WN100", status: "closed", closeDE: true },
          { name: "WN101", status: "edit", endDate: endDate, "closePT-PT": true, reviewCommentDE: reviews }
        ], null, function(err) {
          should.not.exist(err);
          getUpcomingActions(function(err, upcoming) {
            should.not.exist(err);
            should(upcoming.enabled).be.true();
            should(upcoming.timezone).be.a.String();
            should(upcoming.autoEdit).eql({ enabled: false, blogs: [] });
            const endTs = new Date(endDate).getTime();
            should(upcoming.autoTranslate).eql({
              enabled: true,
              sourceLanguage: "EN",
              previousBlogs: 2,
              problem: null,
              blogs: [{ name: "WN101", ts: endTs + 3 * 86400000, translate: ["DE"], inactive: ["FR", "ES"], translated: [], done: ["PT-PT"] }]
            });
            should(upcoming.autoLanguageClose).eql({
              enabled: true,
              minReviews: 2,
              // no recheck: checked at every sweep ("*/1 * * * *") for one hour
              blogs: [{ name: "WN101", ts: endTs + 2 * 86400000, untilTs: endTs + 2 * 86400000 + 3600000, everyMinutes: 1, close: [],
                waiting: [],
                // the only article has no German or French text yet, so both are blocked (#1137)
                blocked: [{ lang: "DE", reviews: 2, problems: ["1 article is not written yet. Write a text or \"no translation\", or give it a category."] }, { lang: "FR", reviews: 0, problems: ["1 article is not written yet. Write a text or \"no translation\", or give it a category."] }],
                done: [],
                correction: [] }]
            });
            blogModule.findOne({ name: "WN101" }, function(err, blog) {
              should.not.exist(err);
              should(blog.version).eql(1);
              should(blog.closeDE).not.equal(true);
              articleModule.find({}, function(err, articles) {
                should.not.exist(err);
                should(articles[0].version).eql(1);
                done();
              });
            });
          });
        });
      });

      it("getNextActions lists only the next blog and time per rule, sorted by time", function(done) {
        useTransitionConfig({}, closeConfig, true);
        const endDate101 = inDays(1);
        const endDate102 = inDays(8);
        importBlogs([
          { name: "WN100", status: "closed", closeDE: true },
          { name: "WN101", status: "edit", endDate: endDate101 },
          { name: "WN102", status: "open", endDate: endDate102 }
        ], null, function(err) {
          should.not.exist(err);
          getNextActions(function(err, next) {
            should.not.exist(err);
            should(next.enabled).be.true();
            should(next.timezone).be.a.String();
            const end101 = new Date(endDate101).getTime();
            should(next.actions).eql([
              { rule: "close", name: "WN101", ts: end101 + 2 * 86400000, untilTs: end101 + 2 * 86400000 + 3600000, everyMinutes: 1 },
              { rule: "translate", name: "WN101", ts: end101 + 3 * 86400000 },
              { rule: "edit", name: "WN102", ts: new Date(endDate102).getTime() }
            ]);
            done();
          });
        });
      });

      it("getNextActions returns no actions with transitions off", function(done) {
        originalGetValue = config.getValue;
        config.getValue = function(key, subkey, options) {
          if (key === "Transition") return { enabled: false };
          return originalGetValue.call(config, key, subkey, options);
        };
        getNextActions(function(err, next) {
          should.not.exist(err);
          should(next.enabled).be.false();
          should(next.actions).eql([]);
          done();
        });
      });

      it("predicts open blogs as edit blogs only when Auto Edit is on", function(done) {
        useTransitionConfig({}, null, true);
        const endDate = inDays(2);
        importBlogs([
          { name: "WN100", status: "closed", closeDE: true },
          { name: "WN101", status: "open", endDate: endDate }
        ], null, function(err) {
          should.not.exist(err);
          getUpcomingActions(function(err, upcoming) {
            should.not.exist(err);
            const endTs = new Date(endDate).getTime();
            should(upcoming.autoEdit.blogs).eql([{ name: "WN101", ts: endTs, overdue: false, newBlogEndTs: new Date(blogModule.calculateNewBlogDates(endTs).endDate).getTime() }]);
            should(upcoming.autoTranslate.blogs.map((b) => b.name)).eql(["WN101"]);
            should(upcoming.autoLanguageClose).eql({ enabled: false, minReviews: 2, blogs: [] });
            config.getValue = originalGetValue;
            useTransitionConfig({}, null, false);
            getUpcomingActions(function(err, upcoming) {
              should.not.exist(err);
              should(upcoming.autoEdit).eql({ enabled: false, blogs: [] });
              should(upcoming.autoTranslate.blogs).eql([]);
              done();
            });
          });
        });
      });

      it("leaves out blogs whose window has passed", function(done) {
        useTransitionConfig({}, closeConfig);
        importBlogs([
          { name: "WN100", status: "closed", closeDE: true },
          { name: "WN101", status: "edit", endDate: inDays(-6) }
        ], null, function(err) {
          should.not.exist(err);
          getUpcomingActions(function(err, upcoming) {
            should.not.exist(err);
            should(upcoming.autoTranslate.blogs).eql([]);
            should(upcoming.autoLanguageClose.blogs).eql([]);
            done();
          });
        });
      });

      it("reports a configuration problem of Auto Translate", function(done) {
        useTransitionConfig({ sourceLanguage: "XX" });
        importBlogs([{ name: "WN101", status: "edit", endDate: inDays(1) }], null, function(err) {
          should.not.exist(err);
          getUpcomingActions(function(err, upcoming) {
            should.not.exist(err);
            should(upcoming.autoTranslate.problem).match(/sourceLanguage/);
            should(upcoming.autoTranslate.blogs).eql([]);
            done();
          });
        });
      });

      it("returns only the switch when transitions are off", function(done) {
        originalGetValue = config.getValue;
        config.getValue = function(key, subkey, options) {
          if (key === "Transition") return { enabled: false };
          return originalGetValue.call(config, key, subkey, options);
        };
        getUpcomingActions(function(err, upcoming) {
          should.not.exist(err);
          should(upcoming.enabled).be.false();
          should(Object.keys(upcoming)).eql(["enabled", "timezone"]);
          done();
        });
      });
    });
  });

  describe("AutoReviewStart and recheck", function() {
    // the blog ends Sunday 2026-11-08 23:59 in Europe/Amsterdam (UTC+1)
    const END_DATE = "2026-11-08T22:59:00.000Z";
    // Monday 2026-11-09, local time hh:mm
    function monday(hhmm) {
      const [h, m] = hhmm.split(":").map(Number);
      return Date.UTC(2026, 10, 9, h - 1, m);
    }
    const reviewDefaults = {
      enabled: true,
      languages: ["DE", "FR"],
      reviewStartAt: { weekday: "MON", hour: 9, minute: 0 }
    };
    const closeDefaults = {
      enabled: true,
      minReviews: 2,
      languages: ["DE", "FR"],
      closeAt: { weekday: "MON", hour: 12, minute: 0 }
    };
    function useConfig(review, close, translate) {
      originalGetValue = config.getValue;
      config.getValue = function(key, subkey, options) {
        if (key === "Transition") {
          return {
            enabled: true,
            AutoEditMode: { enabled: false },
            AutoReviewStart: review === null ? { enabled: false } : Object.assign({}, reviewDefaults, review),
            AutoLanguageClose: close === null ? { enabled: false } : Object.assign({}, closeDefaults, close),
            AutoTranslate: translate || { enabled: false }
          };
        }
        return originalGetValue.call(config, key, subkey, options);
      };
    }
    function importBlog(articles, blogFields, cb) {
      testutil.importData({
        clear: true,
        blog: [Object.assign({ name: "WN101", status: "edit", endDate: END_DATE }, blogFields)],
        article: articles
      }, cb);
    }
    // run one sweep per given local Monday time, then read the blog
    function sweepAt(times, cb) {
      eachTime(times.slice(), function(err) {
        should.not.exist(err);
        blogModule.findOne({ name: "WN101" }, cb);
      });
    }
    function eachTime(times, cb) {
      if (times.length === 0) return cb();
      const time = times.shift();
      MockDate.set(typeof time === "number" ? time : monday(time));
      runTransitionSweep(function(err) {
        if (err) return cb(err);
        eachTime(times, cb);
      });
    }
    function setArticle(title, data, cb) {
      articleModule.findOne({ title: title }, function(err, article) {
        should.not.exist(err);
        const change = Object.assign({ version: article.version }, data);
        article.setAndSave({ OSMUser: "editor" }, change, cb);
      });
    }
    const written = [
      { blog: "WN101", title: "a", markdownDE: "Text", markdownFR: "" },
      { blog: "WN101", title: "b", markdownDE: "no translation", markdownFR: "Texte" },
      { blog: "WN101", title: "c", categoryEN: "--unpublished--" }
    ];

    beforeEach(function(done) {
      stopTransitionScheduler(done);
    });
    afterEach(function() {
      MockDate.reset();
    });

    it("starts the review of a language whose articles are all written", function(done) {
      useConfig({}, null);
      importBlog(written, {}, function(err) {
        should.not.exist(err);
        sweepAt(["09:00"], function(err, blog) {
          should.not.exist(err);
          should(blog.reviewCommentDE.length).eql(1);
          should(blog.reviewCommentDE[0].user).eql("autoreview-start");
          should(blog.reviewCommentDE[0].text).eql("startreview");
          // article a has no French text yet
          should(blog.reviewCommentFR).eql(undefined);
          done();
        });
      });
    });

    it("waits for an article without category", function(done) {
      useConfig({}, null);
      importBlog([{ blog: "WN101", title: "a", markdownDE: "Text", categoryEN: "-- no category yet --" }], {}, function(err) {
        should.not.exist(err);
        sweepAt(["09:00"], function(err, blog) {
          should.not.exist(err);
          should(blog.reviewCommentDE).eql(undefined);
          done();
        });
      });
    });

    it("counts a machine translation as written unless acceptAutoTranslated is false", function(done) {
      const articles = [{ blog: "WN101", title: "a", markdownDE: "Maschine", author: { markdownDE: "deeplPro API Call" } }];
      useConfig({}, null);
      importBlog(articles, {}, function(err) {
        should.not.exist(err);
        sweepAt(["09:00"], function(err, blog) {
          should.not.exist(err);
          should(blog.reviewCommentDE.length).eql(1);
          config.getValue = originalGetValue;
          useConfig({ acceptAutoTranslated: false }, null);
          stopTransitionScheduler();
          importBlog(articles, {}, function(err) {
            should.not.exist(err);
            sweepAt(["09:00"], function(err, blog) {
              should.not.exist(err);
              should(blog.reviewCommentDE).eql(undefined);
              done();
            });
          });
        });
      });
    });

    it("does not start a language with only no translation articles", function(done) {
      useConfig({ languages: ["FR"] }, null);
      importBlog([{ blog: "WN101", title: "a", markdownDE: "Text", markdownFR: "no translation" }], {}, function(err) {
        should.not.exist(err);
        sweepAt(["09:00"], function(err, blog) {
          should.not.exist(err);
          should(blog.reviewCommentFR).eql(undefined);
          done();
        });
      });
    });

    it("leaves closed, exported and started languages alone", function(done) {
      useConfig({}, null);
      const started = [{ user: "someone", text: "startreview", timestamp: new Date() }];
      importBlog([{ blog: "WN101", title: "a", markdownDE: "Text", markdownFR: "Texte" }],
        { closeDE: true, reviewCommentFR: started }, function(err) {
          should.not.exist(err);
          sweepAt(["09:00"], function(err, blog) {
            should.not.exist(err);
            should(blog.reviewCommentDE).eql(undefined);
            should(blog.reviewCommentFR.length).eql(1);
            should(blog.reviewCommentFR[0].user).eql("someone");
            done();
          });
        });
    });

    it("does nothing outside the one hour window without recheck", function(done) {
      useConfig({}, null);
      importBlog(written, {}, function(err) {
        should.not.exist(err);
        sweepAt(["08:59", "10:01"], function(err, blog) {
          should.not.exist(err);
          should(blog.reviewCommentDE).eql(undefined);
          done();
        });
      });
    });

    it("rechecks once per slot until the Auto Close time", function(done) {
      useConfig({ recheck: { everyMinutes: 60, until: "AutoLanguageClose" } }, {});
      importBlog(written, {}, function(err) {
        should.not.exist(err);
        sweepAt(["09:00"], function(err, blog) {
          should.not.exist(err);
          should(blog.reviewCommentFR).eql(undefined);
          setArticle("a", { markdownFR: "Texte" }, function(err) {
            should.not.exist(err);
            // slot 09:00-10:00 already ran
            sweepAt(["09:30"], function(err, blog) {
              should.not.exist(err);
              should(blog.reviewCommentFR).eql(undefined);
              sweepAt(["10:00"], function(err, blog) {
                should.not.exist(err);
                should(blog.reviewCommentFR[0].user).eql("autoreview-start");
                done();
              });
            });
          });
        });
      });
    });

    it("stops the recheck at the Auto Close time", function(done) {
      useConfig({ recheck: { everyMinutes: 60, until: "AutoLanguageClose" } }, {});
      importBlog([{ blog: "WN101", title: "a", markdownDE: "Text" }], {}, function(err) {
        should.not.exist(err);
        sweepAt(["09:00", "11:00"], function(err, blog) {
          should.not.exist(err);
          should(blog.reviewCommentFR).eql(undefined);
          setArticle("a", { markdownFR: "Texte" }, function(err) {
            should.not.exist(err);
            sweepAt(["12:00", "13:00"], function(err, blog) {
              should.not.exist(err);
              should(blog.reviewCommentFR).eql(undefined);
              done();
            });
          });
        });
      });
    });

    it("ignores an invalid recheck", function(done) {
      useConfig({ recheck: { everyMinutes: 0, until: "AutoLanguageClose" } }, {});
      importBlog(written, {}, function(err) {
        should.not.exist(err);
        sweepAt(["11:00"], function(err, blog) {
          should.not.exist(err);
          should(blog.reviewCommentDE).eql(undefined);
          done();
        });
      });
    });

    it("starts the review after the translation of the same sweep", function(done) {
      useConfig({ languages: ["DE"] }, null, {
        enabled: true,
        sourceLanguage: "EN",
        languages: ["DE"],
        translateAt: { weekday: "MON", hour: 9, minute: 0 }
      });
      const deepl = nock("https://api.deepl.com")
        .post("/v2/translate")
        .reply(200, { translations: [{ text: "<p>Übersetzt</p>" }] });
      testutil.importData({
        clear: true,
        blog: [
          { name: "WN100", status: "closed", closeDE: true },
          { name: "WN101", status: "edit", endDate: END_DATE }
        ],
        article: [{ blog: "WN101", title: "a", markdownEN: "English" }]
      }, function(err) {
        should.not.exist(err);
        sweepAt(["09:00"], function(err, blog) {
          should.not.exist(err);
          should(deepl.isDone()).be.true();
          should(blog.reviewCommentDE[0].user).eql("autoreview-start");
          done();
        });
      });
    });

    it("closes hourly from 12:00 to 24:00 with an Auto Close recheck", function(done) {
      useConfig(null, { recheck: { everyMinutes: 60, until: { weekday: "MON", hour: 24 } } });
      const oneReview = [{ user: "reviewerA", text: "ok", timestamp: new Date() }];
      importBlog([{ blog: "WN101", title: "a", markdownDE: "Text" }], { reviewCommentDE: oneReview }, function(err) {
        should.not.exist(err);
        sweepAt(["12:00", "15:00"], function(err, blog) {
          should.not.exist(err);
          should(blog.closeDE).not.equal(true);
          blog.addReviewComment("DE", { OSMUser: "reviewerB" }, "ok", function(err) {
            should.not.exist(err);
            sweepAt(["15:30"], function(err, blog) {
              should.not.exist(err);
              should(blog.closeDE).not.equal(true);
              sweepAt(["16:00"], function(err, blog) {
                should.not.exist(err);
                should(blog.closeDE).equal(true);
                done();
              });
            });
          });
        });
      });
    });

    it("ends the Auto Close recheck at 24:00", function(done) {
      useConfig(null, { recheck: { everyMinutes: 60, until: { weekday: "MON", hour: 24 } } });
      const reviews = [
        { user: "reviewerA", text: "ok", timestamp: new Date() },
        { user: "reviewerB", text: "ok", timestamp: new Date() }
      ];
      importBlog([{ blog: "WN101", title: "a", markdownDE: "Text" }], { reviewCommentDE: reviews }, function(err) {
        should.not.exist(err);
        // Tuesday 00:00 local
        sweepAt([monday("24:00")], function(err, blog) {
          should.not.exist(err);
          should(blog.closeDE).not.equal(true);
          sweepAt(["23:59"], function(err, blog) {
            should.not.exist(err);
            should(blog.closeDE).equal(true);
            done();
          });
        });
      });
    });

    it("does not auto close a language with an article not written (#1137)", function(done) {
      useConfig(null, { closeAt: { weekday: "MON", hour: 12 } });
      const reviews = [
        { user: "reviewerA", text: "ok", timestamp: new Date() },
        { user: "reviewerB", text: "ok", timestamp: new Date() }
      ];
      importBlog([
        { blog: "WN101", title: "a", markdownDE: "Text", markdownFR: "Texte" },
        { blog: "WN101", title: "b", markdownDE: "no translation" },
        { blog: "WN101", title: "c", categoryEN: "--unpublished--" }
      ], { reviewCommentDE: reviews, reviewCommentFR: reviews }, function(err) {
        should.not.exist(err);
        MockDate.set(monday("12:00"));
        getUpcomingActions(function(err, upcoming) {
          should.not.exist(err);
          should(upcoming.autoLanguageClose.blogs[0].close).eql(["DE"]);
          should(upcoming.autoLanguageClose.blogs[0].blocked).eql([{ lang: "FR", reviews: 2, problems: ["1 article is not written yet. Write a text or \"no translation\", or give it a category."] }]);
          sweepAt(["12:00"], function(err, blog) {
            should.not.exist(err);
            should(blog.closeDE).equal(true);
            should(blog.closeFR).not.equal(true);
            // the French team is told once why (#1130), not in the change history
            should(Object.keys(blog.closeBlockedNotified)).eql(["FR"]);
            const notifiedAt = blog.closeBlockedNotified.FR;
            sweepAt(["12:30"], function(err, blog) {
              should.not.exist(err);
              should(blog.closeBlockedNotified.FR).eql(notifiedAt);
              logModule.find({ property: "closeBlockedNotified" }, function(err, logs) {
                should.not.exist(err);
                should(logs).eql([]);
                done();
              });
            });
          });
        });
      });
    });

    it("reports only blocked languages with enough reviews, also for broken anchors (#1130)", function(done) {
      useConfig(null, { closeAt: { weekday: "MON", hour: 12 }, languages: ["DE", "FR", "ES"] });
      const reviews = [
        { user: "reviewerA", text: "ok", timestamp: new Date() },
        { user: "reviewerB", text: "ok", timestamp: new Date() }
      ];
      importBlog([
        // German caption copied from last week, the anchor still points to WN100
        { blog: "WN101", title: "a", markdownDE: "Bild [[1](#wn100_1)]", markdownFR: "Texte" }
      ], { reviewCommentDE: reviews, reviewCommentFR: reviews }, function(err) {
        should.not.exist(err);
        sweepAt(["12:00"], function(err, blog) {
          should.not.exist(err);
          should(blog.closeFR).equal(true);
          should(blog.closeDE).not.equal(true);
          // ES has no text and no reviews: no team at work, nobody to tell
          should(Object.keys(blog.closeBlockedNotified)).eql(["DE"]);
          done();
        });
      });
    });

    it("previews start, waiting and the next recheck without changing anything", function(done) {
      useConfig({ recheck: { everyMinutes: 60, until: "AutoLanguageClose" } }, {});
      importBlog(written, {}, function(err) {
        should.not.exist(err);
        MockDate.set(monday("09:30"));
        getUpcomingActions(function(err, upcoming) {
          should.not.exist(err);
          should(upcoming.autoReviewStart).eql({
            enabled: true,
            acceptAutoTranslated: true,
            blogs: [{
              name: "WN101",
              ts: monday("09:00"),
              nextTs: monday("10:00"),
              untilTs: monday("12:00"),
              everyMinutes: 60,
              start: ["DE"],
              waiting: [{ lang: "FR", unedited: 1, autoTranslated: 0, written: 1 }],
              done: []
            }]
          });
          blogModule.findOne({ name: "WN101" }, function(err, blog) {
            should.not.exist(err);
            should(blog.reviewCommentDE).eql(undefined);
            done();
          });
        });
      });
    });
  });
});
