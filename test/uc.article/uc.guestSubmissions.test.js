import should from "should";
import nock from "nock";

import testutil from "../testutil.js";
import userModule from "../../model/user.js";
import articleModule from "../../model/article.js";
import blogModule from "../../model/blog.js";
import OsmbcApp from "../PageObjectModel/osmbcApp.js";

const maxTimer = 30000;

// Guest submissions wait in the guest blog until an editor accepts them
// into an issue (with category) or denies them with a comment.
describe("uc.article guest submissions", function() {
  this.timeout(maxTimer);
  let driver;

  beforeEach(async function() {
    nock("https://missingmattermost.example.com/")
      .post(/\/services\/.*/)
      .times(999)
      .reply(200, "ok");
    testutil.startServerSync();
    await testutil.clearDB();
    await userModule.createNewUser({ OSMUser: "TheFive", access: "full", langArray: ["DE", "EN"], email: "a@b.c" });
    await userModule.createNewUser({ OSMUser: "GuestUser", access: "guest", langArray: ["EN"] });
    await blogModule.createNewBlog({ OSMUser: "test" }, { name: "WN1", status: "open" });
    for (const title of ["A new map", "A self made map"]) {
      await articleModule.createNewArticle({ blog: "Guest", categoryEN: "-- no category yet --", title: title, collection: "https://example.com/" + title.length, firstCollector: "GuestUser" });
    }
  });
  afterEach(async function() {
    nock.cleanAll();
    await testutil.safeQuit(driver);
    testutil.stopServer();
  });

  it("should accept and deny guest submissions from the menu on a desktop", async function() {
    driver = await testutil.getNewDriver("TheFive");
    const app = new OsmbcApp(driver);
    await app.openMainPage();
    const mainPage = app.getMainPage();
    should(await mainPage.getGuestSubmissionCount()).eql(2);
    await mainPage.clickGuestSubmissionsMenu();

    const reviewPage = app.getGuestSubmissionsPage();
    should(await reviewPage.getTitles()).eql(["A new map", "A self made map"]);
    await reviewPage.accept("A new map", "WN1", "Mapping");
    should(await reviewPage.getTitles()).eql(["A self made map"]);
    should(await reviewPage.getGuestSubmissionCount()).eql(1);
    await reviewPage.deny("A self made map", "not relevant", "Please add the OSM attribution.");
    should(await reviewPage.getTitles()).eql([]);
    // the menu entry is only there while something waits
    should(await reviewPage.getGuestSubmissionCount()).eql(0);

    const [accepted] = await articleModule.find({ title: "A new map" });
    should(accepted.blog).eql("WN1");
    should(accepted.categoryEN).eql("Mapping");
    const [denied] = await articleModule.find({ title: "A self made map" });
    should(denied.categoryEN).eql("--unpublished--");
    should(denied.commentList.map((c) => c.text)).containEql("@GuestUser Please add the OSM attribution.");
  });

  it("[ART-10] should vote on a waiting submission, the vote goes with it into the issue", async function() {
    driver = await testutil.getNewDriver("TheFive");
    const app = new OsmbcApp(driver);
    await app.openGuestSubmissionsPage();
    const reviewPage = app.getGuestSubmissionsPage();
    const votesOf = async (title) => (await articleModule.find({ title }))[0].votes;
    await reviewPage.typeDenyComment("A new map", "Half a sen");

    await reviewPage.tapVote("A new map", "unpublish");
    should(await reviewPage.getVoteCount("A new map", "unpublish")).eql("1");
    should((await votesOf("A new map")).unpublish).eql(["TheFive"]);
    // the other submission and the typed comment stay as they are
    should(await reviewPage.getVoteCount("A self made map", "unpublish")).eql("");
    should(await reviewPage.getDenyComment("A new map")).eql("Half a sen");

    await reviewPage.tapVote("A new map", "unpublish");
    should(await reviewPage.getVoteCount("A new map", "unpublish")).eql("");
    should((await votesOf("A new map")).unpublish).eql([]);

    await reviewPage.tapVote("A new map", "pro");
    await reviewPage.accept("A new map", "WN1", "Mapping");
    const [accepted] = await articleModule.find({ title: "A new map" });
    should(accepted.blog).eql("WN1");
    should(accepted.votes.pro).eql(["TheFive"]);
  });

  it("should review guest submissions on a phone", async function() {
    driver = await testutil.getNewDriver("TheFive", { device: "phone" });
    const app = new OsmbcApp(driver);
    await app.openGuestSubmissionsPage();
    const reviewPage = app.getGuestSubmissionsPage();
    should(await reviewPage.getTitles()).eql(["A new map", "A self made map"]);
    should(await reviewPage.hasHorizontalScroll()).be.False();
    should(await reviewPage.tapTargetsTooSmall(".osmbc-guest-submission button, .osmbc-guest-submission select, .osmbc-guest-submission .osmbc-vote-label")).eql([]);
    should(await reviewPage.tapTargetsTooClose(".osmbc-guest-submission button, .osmbc-guest-submission select, .osmbc-guest-submission .osmbc-vote-label")).eql([]);
    await reviewPage.tapVote("A self made map", "pro");
    should(await reviewPage.getVoteCount("A self made map", "pro")).eql("1");
    await reviewPage.accept("A self made map", "WN1", "Maps");
    should(await reviewPage.getTitles()).eql(["A new map"]);
  });

  it("should show a guest the next step instead of blog and category", async function() {
    driver = await testutil.getNewDriver("GuestUser", { device: "phone" });
    const app = new OsmbcApp(driver);
    const [article] = await articleModule.find({ title: "A new map" });
    await app.openArticlePage(article.id);
    const articlePage = app.getArticlePage();
    should(await articlePage.isGuestNextStepShown()).be.True();
    should(await articlePage.hasBlogOrCategoryChoice()).be.False();
    should(await articlePage.hasHorizontalScroll()).be.False();
  });

  it("should prefill the editor's comment with the guest, and save no comment if left as is", async function() {
    driver = await testutil.getNewDriver("TheFive");
    const app = new OsmbcApp(driver);
    const [article] = await articleModule.find({ title: "A new map" });
    await app.openArticlePage(article.id);
    const articlePage = app.getArticlePage();
    should(await articlePage.getCommentInput()).eql("@GuestUser ");

    await articlePage.fillTitleInput("A new map of Fulda");
    await articlePage.clickSave();
    let saved = await articleModule.findById(article.id);
    should(saved.title).eql("A new map of Fulda");
    should(saved.commentList || []).eql([]);

    // a typed comment goes with the next save
    await articlePage.fillTitleInput("A new map of Kassel");
    await articlePage.fillCommentInput("@GuestUser Please add the source.");
    await articlePage.clickSave();
    saved = await articleModule.findById(article.id);
    should(saved.commentList.map((c) => c.text)).eql(["@GuestUser Please add the source."]);
  });
});
