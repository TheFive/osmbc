import should from "should";
import nock from "nock";

import testutil from "./testutil.js";
import initialiseModules from "../util/initialise.js";
import articleModule from "../model/article.js";
import blogModule from "../model/blog.js";
import { describeConflict } from "../model/articleConflict.js";

const ME = { OSMUser: "TheFive", access: "full" };
const OTHER = { OSMUser: "derFred", access: "full" };
const DEEPL = { OSMUser: "deeplPro API Call", access: "full" };

describe("model/articleConflict", function() {
  let id;

  before(async function() {
    nock("https://missingmattermost.example.com/").post(/\/services\/.*/).times(999).reply(200, "ok");
    await testutil.clearDB();
    await initialiseModules();
  });
  after(function() { nock.cleanAll(); });

  beforeEach(async function() {
    await testutil.clearDB();
    await blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN1", status: "edit" });
    const article = await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Mapping", title: "Title", markdownDE: "Alt" });
    id = article.id;
  });

  // resolves with the error of the model, null if it saved
  async function attempt(method, user, data) {
    const article = await articleModule.findById(id);
    return new Promise((resolve) => article[method](user, data, (err) => resolve(err || null)));
  }
  async function change(user, data, old) {
    should(await attempt("setAndSave", user, { ...data, old })).be.null();
  }
  async function describeFailed(method, data) {
    const err = await attempt(method, ME, data);
    should(err.status).eql(409);
    return describeConflict(await articleModule.findById(id), err.conflict, ME);
  }

  it("[ART-20.E1] should name who changed the text and show both texts", async function() {
    await change(OTHER, { markdownDE: "Von derFred" }, { markdownDE: "Alt" });
    const conflict = await describeFailed("setAndSave", { markdownDE: "Meins", old: { markdownDE: "Alt" } });
    should(conflict.names).eql("DE text");
    should(conflict.situation).eql("merge");
    should(conflict.fields.length).eql(1);
    should(conflict.fields[0]).containEql({ saved: "Von derFred", own: "Meins", changedBy: "derFred", byUser: false });
    should(new Date(conflict.fields[0].changedAt).getTime()).be.above(0);
  });
  it("[ART-20.E1] should list all changed fields, the other unsaved values and the comment", async function() {
    await change(OTHER, { markdownDE: "Von derFred", title: "Neu" }, { markdownDE: "Alt", title: "Title" });
    const conflict = await describeFailed("setAndSave", {
      title: "Mein Titel",
      markdownDE: "Meins",
      collection: "https://example.com",
      addComment: "mein Kommentar",
      old: { title: "Title", markdownDE: "Alt", collection: "" }
    });
    should(conflict.names).eql("title and DE text");
    should(conflict.unsaved).eql([{ name: "collection", own: "https://example.com" }]);
    should(conflict.comment).eql("mein Kommentar");
    should((await articleModule.findById(id)).commentList).be.undefined();
  });
  it("[ART-20.1] should tell that the user changed the text", async function() {
    await change(ME, { markdownDE: "Im anderen Tab" }, { markdownDE: "Alt" });
    const conflict = await describeFailed("setAndSave", { markdownDE: "Meins", old: { markdownDE: "Alt" } });
    should(conflict.situation).eql("self");
  });
  it("[ART-20.2] should tell that there is nothing to do for the same text", async function() {
    await change(OTHER, { markdownDE: "Gleich\nlang" }, { markdownDE: "Alt" });
    const conflict = await describeFailed("setAndSave", { markdownDE: "Gleich\r\nlang ", old: { markdownDE: "Alt" } });
    should(conflict.situation).eql("same");
  });
  it("[ART-20.2] should not say nothing to do if another field was not saved", async function() {
    await change(OTHER, { markdownDE: "Gleich" }, { markdownDE: "Alt" });
    const conflict = await describeFailed("setAndSave", { markdownDE: "Gleich", title: "Neu", old: { markdownDE: "Alt", title: "Title" } });
    should(conflict.situation).eql("merge");
  });
  it("[ART-20.E3] should tell whether the text was edited or translated again", async function() {
    await change(DEEPL, { markdownDE: "Maschine" }, { markdownDE: "Alt" });
    let conflict = await describeFailed("reviewChanges", { markdownDE: "Alt" });
    should(conflict.situation).eql("retranslated");
    should(conflict.fields[0].byTranslator).be.True();

    // confirming a text is no change of it
    should(await attempt("reviewChanges", OTHER, { markdownDE: "Maschine" })).be.null();
    conflict = await describeFailed("reviewChanges", { markdownDE: "Alt" });
    should(conflict.situation).eql("checked");
    should(conflict.fields[0].changedBy).eql(DEEPL.OSMUser);
  });
  it("[ART-20.E1] should show the title of a predecessor", async function() {
    const first = await articleModule.createNewArticle({ blog: "WN1", categoryEN: "Mapping", title: "Der erste" });
    const conflict = await describeConflict(await articleModule.findById(id), {
      fields: [{ field: "predecessorId", oldValue: "", databaseValue: String(first.id), newValue: "0" }], unsaved: {}
    }, ME);
    should(conflict.fields[0]).containEql({ name: "predecessor", saved: "Der erste", own: "First", changedBy: null });
  });
});
