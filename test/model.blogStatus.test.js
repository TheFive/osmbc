import should from "should";
import nock from "nock";

import testutil from "./testutil.js";

import blogModule from "../model/blog.js";
import logModule from "../model/logModule.js";
import { statusActionsFor, checkReason, isStateField, MAX_REASON_LENGTH } from "../model/blogStatus.js";

const user = { OSMUser: "TheFive" };

function createBlog(proto) {
  return new Promise((resolve, reject) => {
    testutil.importData({ clear: true, blog: [Object.assign({ name: "WN300" }, proto)] }, function(err) {
      if (err) return reject(err);
      blogModule.findOne({ name: "WN300" }, (err, blog) => err ? reject(err) : resolve(blog));
    });
  });
}

function call(blog, method, ...args) {
  return new Promise((resolve) => blog[method](...args, (err) => resolve(err || null)));
}

function readBlog() {
  return new Promise((resolve, reject) => blogModule.findOne({ name: "WN300" }, (err, blog) => err ? reject(err) : resolve(blog)));
}

function statusLog() {
  return new Promise((resolve, reject) => logModule.find({ blog: "WN300", table: "blog", property: "status" }, { column: "id" }, (err, logs) => err ? reject(err) : resolve(logs)));
}

describe("model/blogStatus", function() {
  before(function(bddone) {
    nock("https://missingmattermost.example.com/").post(/\/services\/.*/).times(999).reply(200, "ok");
    testutil.clearDB(bddone);
  });
  after(function() {
    nock.cleanAll();
  });

  describe("rules", function() {
    it("should offer the actions of each status", function() {
      should(statusActionsFor({ status: "open" })).eql(["startEdit", "trashBlog"]);
      should(statusActionsFor({ status: "edit" })).eql(["backToCollect", "closeBlog", "trashBlog"]);
      should(statusActionsFor({ status: "closed" })).eql(["reopenBlog", "trashBlog"]);
      should(statusActionsFor({ status: "trash" })).eql(["restoreBlog"]);
      should(statusActionsFor({ status: "help" })).eql(["trashBlog"]);
    });
    it("should check a reason", function() {
      should(checkReason("  Link wrong ")).eql({ error: null, text: "Link wrong" });
      should(checkReason("   ").error.status).eql(400);
      should(checkReason(undefined).error.status).eql(400);
      should(checkReason(["a"]).error.status).eql(400);
      should(checkReason("x".repeat(MAX_REASON_LENGTH + 1)).error.status).eql(400);
      should(checkReason("x".repeat(MAX_REASON_LENGTH)).error).be.null();
    });
    it("should know the state fields", function() {
      should(isStateField("status")).be.true();
      should(isStateField("closeDE")).be.true();
      should(isStateField("exportedEN")).be.true();
      should(isStateField("closeBlockedNotified")).be.false();
      should(isStateField("teamStringDE")).be.false();
    });
  });

  describe("setAndSave", function() {
    it("should refuse to change status, close and exported fields", async function() {
      for (const data of [{ status: "closed" }, { closeDE: true }, { exportedEN: true }, { statusReason: "x" }]) {
        const blog = await createBlog({ status: "edit" });
        const err = await call(blog, "setAndSave", user, Object.assign({ teamStringDE: "Alice" }, data));
        should(err.status).eql(400);
        const stored = await readBlog();
        should(stored.status).eql("edit");
        should.not.exist(stored.teamStringDE);
      }
    });
    it("should ignore a state field sent with its current value", async function() {
      const blog = await createBlog({ status: "edit" });
      should(await call(blog, "setAndSave", user, { status: "edit", teamStringDE: "Alice" })).be.null();
      const stored = await readBlog();
      should(stored.teamStringDE).eql("Alice");
      should(await statusLog()).have.length(0);
    });
  });

  describe("transitions", function() {
    it("should go open -> edit -> open -> edit -> closed and log every step", async function() {
      const blog = await createBlog({ status: "open" });
      should(await call(blog, "startEdit", user)).be.null();
      should(await call(blog, "backToCollect", user)).be.null();
      should(await call(blog, "startEdit", user)).be.null();
      should(await call(blog, "closeBlog", user)).be.null();
      should((await readBlog()).status).eql("closed");
      const steps = (await statusLog()).map((log) => log.from + ">" + log.to);
      should(steps).eql(["open>edit", "edit>open", "open>edit", "edit>closed"]);
    });
    it("should refuse an action that does not fit the status with 409", async function() {
      const blog = await createBlog({ status: "open" });
      for (const method of ["closeBlog", "backToCollect", "restoreBlog"]) {
        const err = await call(blog, method, user);
        should(err.status).eql(409);
      }
      should(await call(blog, "reopenBlog", user, "reason")).have.property("status", 409);
      should((await readBlog()).status).eql("open");
      should(await statusLog()).have.length(0);
    });
    it("should reopen a closed blog only with a reason, keep it until close and clear the export markers", async function() {
      const blog = await createBlog({ status: "closed", closeDE: true, exportedDE: true, exportedBy: { hugo: { DE: "2026-12-01" } } });
      should(await call(blog, "reopenBlog", user, " ")).have.property("status", 400);
      should((await readBlog()).status).eql("closed");

      should(await call(blog, "reopenBlog", user, "Title of WN300 wrong")).be.null();
      let stored = await readBlog();
      should(stored.status).eql("edit");
      should(stored.statusReason).eql("Title of WN300 wrong");
      should(stored.exportedBy).eql({});
      should(stored.closeDE).be.true();
      should(stored.exportedDE).be.true();

      should(await call(stored, "closeBlog", user)).be.null();
      stored = await readBlog();
      should(stored.status).eql("closed");
      should(stored.statusReason).eql("");
    });
    it("should restore a trashed blog to its status before", async function() {
      const blog = await createBlog({ status: "closed" });
      should(await call(blog, "trashBlog", user)).be.null();
      should(await call(blog, "trashBlog", user)).have.property("status", 409);
      let stored = await readBlog();
      should(stored.status).eql("trash");
      should(stored.statusBeforeTrash).eql("closed");
      should(await call(stored, "restoreBlog", user)).be.null();
      stored = await readBlog();
      should(stored.status).eql("closed");
    });
    it("should restore to edit when the status before is not known", async function() {
      const blog = await createBlog({ status: "trash" });
      should(await call(blog, "restoreBlog", user)).be.null();
      should((await readBlog()).status).eql("edit");
    });
  });
});
