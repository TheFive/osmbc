

import should from "should";
import async from "async";
import fs from "fs";
import path from "path";

import testutil from "./testutil.js";
import logModule from "../model/logModule.js";
import initialiseModules from "../util/initialise.js";
import config from "../config.js";




describe("model/changes", function() {
  before(async function() {
    await testutil.clearDB();
    await initialiseModules();
  });
  context("Change Constructor", function() {
    /* eslint-disable mocha/no-synchronous-tests */
    it("should create a Change object", function() {
      const change = logModule.create({ oid: "Test" });
      should(change.oid).eql("Test");
      should(typeof (change)).eql("object");
      should(change instanceof logModule.Class).be.True();
    });
  });
  context("find", function() {
    beforeEach(function (bddone) {
      testutil.clearDB(bddone);
    });
    it("should find nothing", function (bddone) {
      logModule.find({ table: "usert", oid: 1 }, { column: "oid" }, function(err, result) {
        should.not.exist(err);
        should(result).eql([]);
        bddone();
      });
    });
  });
  context("countLogsForBlog", function() {
    beforeEach(function(bddone) {
      testutil.clearDB(bddone);
    });
    it("should count the different logs", function(bddone) {
      async.parallel([
        function writeLog1a(cb) { logModule.log({ user: "Test1", blog: "Test", oid: "1", property: "field1" }, cb); },
        function writeLog1b(cb) { logModule.log({ user: "Test1", blog: "Test", oid: "1", property: "field1" }, cb); },
        function writeLog2(cb) { logModule.log({ user: "Test1", blog: "Test", oid: "2", property: "field1" }, cb); },
        function writeLog3(cb) { logModule.log({ user: "Test2", blog: "Test", oid: "3", property: "field2" }, cb); },
        function writeLog4(cb) { logModule.log({ user: "Test2", blog: "Test", oid: "4", property: "field3" }, cb); },
        function writeLog5(cb) { logModule.log({ user: "Test2", blog: "Test", oid: "5", property: "field4" }, cb); },
        function writeLog6(cb) { logModule.log({ user: "Test2", blog: "Test", oid: "6", property: "comment1" }, cb); },
        function writeLog7(cb) { logModule.log({ user: "Test2", blog: "Test", oid: "6", property: "comment2" }, cb); },
        function writeLog8(cb) { logModule.log({ user: "Test2", blog: "Test", oid: "7", property: "comment1" }, cb); },
        function writeLog9(cb) { logModule.log({ user: "Test2", blog: "OtherTest", oid: "6", property: "field1" }, cb); }

      ], function(err) {
        should.not.exist(err);
        logModule.countLogsForBlog("Test", function(err, result) {
          should.not.exist(err);
          should(result).eql({ field1: { Test1: 2 }, field2: { Test2: 1 }, field3: { Test2: 1 }, field4: { Test2: 1 }, comment: { Test2: 2 } });
          bddone();
        });
      });
    });
  });
  context("htmlDiffText", function() {
    it("should generate a colored word based diff", function() {
      const change = new logModule.Class({ from: "This is The origin text", to: "And This is the changed text" });
      should(change.htmlDiffText(40)).equal('<span class="osmbc-inserted">And </span>\n<span style="color:grey">…</span>\n<span class="osmbc-deleted">The</span>\n<span class="osmbc-inserted">the</span>\n<span style="color:grey">…</span>\n<span class="osmbc-deleted">origin</span>\n<span class="osmbc-inserted">changed</span>\n<span style="color:grey">…</span>\n');
    });
    it("should handle emptry from", function() {
      const change = new logModule.Class({ to: "And This is the changed text" });
      should(change.htmlDiffText(40)).equal('<span class="osmbc-inserted">And This is the changed text</span>\n');
    });
    it("should handle emptry to", function() {
      const change = new logModule.Class({ from: "And This is the changed text" });
      should(change.htmlDiffText(40)).equal('<span class="osmbc-deleted">And This is the changed text</span>\n');
    });
    it("should handle bool Value", function() {
      const change = new logModule.Class({ to: true });
      should(change.htmlDiffText(40)).equal('<span class="osmbc-inserted">true</span>\n');
    });
    it("should find out only inserted spaces", function() {
      const change = new logModule.Class({ from: "This is The origin text with [markup](www.google.de)", to: "This is The origin text with [markup] (www.go ogle.de)" });
      should(change.htmlDiffText(40)).eql('<span class="osmbc-inserted">ONLY SPACES ADDED</span>');
    });
    it("should find out only deleted spaces", function() {
      const change = new logModule.Class({ to: "This is The origin text with [markup](www.google.de)", from: "This is The origin text with [markup] (www.go ogle.de)" });
      should(change.htmlDiffText(40)).eql('<span class="osmbc-deleted">Only spaces removed</span>');
    });

    it("[ADM-05.1] should call a deleted review comment deleted", function() {
      const proto = { table: "blog", property: "reviewCommentDE", from: "looks good", to: "" };
      const html = '<span class="osmbc-deleted">looks good</span>\n';
      should(logModule.create(proto).htmlDiffText(40)).equal("<span>deleted: </span>" + html);
      should(logModule.create({ ...proto, property: "name" }).htmlDiffText(40)).equal(html);
      // an empty comment of old data: nothing was deleted
      should(logModule.create({ ...proto, from: "Add" }).htmlDiffText(40)).not.containEql("deleted: ");
    });
    it("[tech] should escape HTML in inserted and deleted text", function() {
      const change = new logModule.Class({ from: "old", to: "<img src=\"x\" onerror='alert(1)'> &amp;" });
      const html = change.htmlDiffText(100);
      should(html.replace(/<\/?span[^>]*>/g, "")).not.match(/[<>"']/);
      should(html).containEql("&amp;amp;");
      should(new logModule.Class({ from: "<b>gone</b>" }).htmlDiffText(100)).equal('<span class="osmbc-deleted">&lt;b&gt;gone&lt;/b&gt;</span>\n');
    });
    it("[tech] should count the length limit on the text, not on the escaped HTML", function() {
      const change = new logModule.Class({ to: "<<<<<<" });
      should(change.htmlDiffText(4)).equal('<span class="osmbc-inserted">&lt;&lt;&lt;&lt;</span>\n');
    });
    it("should give a stored change the same text from the cache", function() {
      const proto = { from: "This is The origin text", to: "And This is the changed text" };
      const expected = new logModule.Class(proto).htmlDiffText(40);
      const stored = new logModule.Class({ id: 4711, ...proto });
      should(stored.htmlDiffText(40)).equal(expected);
      should(stored.htmlDiffText(40)).equal(expected);
    });
    it("should not mix up two changes with the same id (restored or test database)", function() {
      const first = new logModule.Class({ id: 4713, from: "one", to: "two" });
      const second = new logModule.Class({ id: 4713, from: "three", to: "four" });
      should(first.htmlDiffText(40)).containEql("two");
      should(second.htmlDiffText(40)).containEql("four");
      should(second.htmlDiffText(40)).not.containEql("two");
    });
    it("should keep cached texts of different lengths apart", function() {
      const stored = new logModule.Class({ id: 4712, from: "This is The origin text", to: "And This is the changed text" });
      const short = stored.htmlDiffText(5);
      const long = stored.htmlDiffText(40);
      should(short).not.equal(long);
      should(stored.htmlDiffText(5)).equal(short);
    });
    it("should find spaces moved to another place as a normal change", function() {
      const change = new logModule.Class({ from: "a b", to: "ab " });
      should(change.htmlDiffText(40)).not.containEql("ONLY SPACES");
      should(change.htmlDiffText(40)).not.containEql("Only spaces");
    });
    it("should find find changes in long text", function() {
      const markdownDE = fs.readFileSync(path.resolve(config.getDirName(), "test", "data", "model.longmarkdownDE.txt"), "UTF8");
      const markdownDE2 = fs.readFileSync(path.resolve(config.getDirName(), "test", "data", "model.longmarkdownDE2.txt"), "UTF8");

      const change = new logModule.Class({ to: markdownDE, from: markdownDE2 });
      should(change.htmlDiffText(40)).eql("Disabled for texts longer than 1500 chars.");
    });
    /* eslint-enable mocha/no-synchronous-tests */
  });
  describe("timestampCondition", function() {
    it("should turn a day, month or year into a time range", async function () {
      should(logModule.timestampCondition("2026-11-21")).eql(["GE:2026-11-21", "<2026-11-22"]);
      should(logModule.timestampCondition("2026-11-30")).eql(["GE:2026-11-30", "<2026-12-01"]);
      should(logModule.timestampCondition("2026-12-31")).eql(["GE:2026-12-31", "<2027-01-01"]);
      should(logModule.timestampCondition("2026-12")).eql(["GE:2026-12", "<2027-01"]);
      should(logModule.timestampCondition("2026")).eql(["GE:2026", "<2027"]);
    });
    it("should keep a prefix match for anything else", async function () {
      should(logModule.timestampCondition("2026-11-21T10")).eql("2026-11-21T10%");
      should(logModule.timestampCondition("2026-1")).eql("2026-1%");
    });
  });
});
