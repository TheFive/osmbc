import should from "should";

import testutil from "./testutil.js";
import initialiseModules from "../util/initialise.js";
import blogModule from "../model/blog.js";
import logModule from "../model/logModule.js";

describe("model/blogFields", function() {
  before(async function() {
    await testutil.clearDB();
    await initialiseModules();
  });
  beforeEach(function(bddone) {
    testutil.importData({
      clear: true,
      blog: [{ name: "WN1", status: "edit", startDate: "2026-01-01T00:00:00.000Z", endDate: "2026-01-07T00:00:00.000Z" },
        { name: "WN2", status: "open" }, { name: "Beginner's Howto", status: "help" }]
    }, bddone);
  });
  async function change(name, data) {
    const blog = await blogModule.findOne({ name: name });
    const err = await new Promise((resolve) => blog.setAndSave({ OSMUser: "Editor" }, data, resolve));
    return { err, stored: await blogModule.findById(blog.id) };
  }

  it("[BLOG-13] should accept harmless names and dates", async function() {
    for (const name of ["WN821 (862 Version)", "_deleted", "Jahresrückblick 2026", "WN1.b-c"]) {
      const { err, stored } = await change("WN1", { name: name, startDate: "2026-01-02", endDate: "2026-01-08T23:59" });
      should.not.exist(err);
      should(stored.name).eql(name);
      should(stored.startDate).eql("2026-01-02");
      await change(name, { name: "WN1" });
    }
  });
  it("[BLOG-13.E1] should refuse a name with other characters and save nothing", async function() {
    for (const name of ["x' or '1'='1", "a\"b", "<b>", "a/b", "", " WN9", "...", "IN(a,b)", "x".repeat(101), ["WN9"], null]) {
      const { err, stored } = await change("WN1", { name: name, endDate: "2026-02-01" });
      should(err.status).eql(400, String(name));
      should(stored.name).eql("WN1");
      should(stored.endDate).eql("2026-01-07T00:00:00.000Z");
    }
    const changes = await new Promise((resolve, reject) => logModule.find({ property: "name" }, { column: "id" }, (err, r) => err ? reject(err) : resolve(r)));
    should(changes.map((c) => c.user)).not.containEql("Editor");
  });
  it("[BLOG-13.E2] should refuse a value that is no date", async function() {
    for (const value of ["no date", "2026-13-45", "", "2026-01-01'; alert(1)", 5]) {
      const { err, stored } = await change("WN1", { startDate: value });
      should(err.status).eql(400, String(value));
      should(stored.startDate).eql("2026-01-01T00:00:00.000Z");
    }
  });
  it("[BLOG-13.E3] should refuse a name that is already used", async function() {
    for (const name of ["WN2", "Trash", "Guest"]) {
      const { err, stored } = await change("WN1", { name: name });
      should(err.status).eql(409, name);
      should(stored.name).eql("WN1");
    }
  });
  it("[BLOG-13.E4] should refuse a team line or picture text that is no text", async function() {
    for (const field of ["teamStringDE", "markdownImage"]) {
      const { err, stored } = await change("WN1", { [field]: { a: 1 } });
      should(err?.status).eql(400, field);
      should.not.exist(stored[field]);
    }
  });
  it("[BLOG-13] should keep an old name and missing dates when other fields change", async function() {
    const old = await blogModule.findOne({ name: "Beginner's Howto" });
    delete old.startDate;
    delete old.endDate;
    await old.save();
    const { err, stored } = await change("Beginner's Howto", { name: "Beginner's Howto", startDate: "", endDate: "", markdownImage: "x" });
    should.not.exist(err);
    should(stored.markdownImage).eql("x");
  });
  it("[BLOG-15] should compute the closing times of a blog with a quote in its name", async function() {
    const blog = await blogModule.findOne({ name: "Beginner's Howto" });
    await new Promise((resolve, reject) => blog.calculateTimeToClose((err) => err ? reject(err) : resolve()));
    should(blog._timeToClose).eql({});
  });
});
