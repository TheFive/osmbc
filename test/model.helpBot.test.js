import fs from "fs";
import os from "os";
import path from "path";
import should from "should";
import sinon from "sinon";

import initialiseModules from "../util/initialise.js";
import helpBot from "../model/helpBot.js";
import userModule from "../model/user.js";
import { WikiStore } from "../wiki/wikiStore.js";
import { cleanAnswer, systemPrompt } from "../model/helpBotPrompt.js";
import * as helpBotLog from "../model/helpBotLog.js";
import testutil from "./testutil.js";
import config from "../config.js";
import blogModule from "../model/blog.js";
import logModule from "../model/logModule.js";

const silent = { info: () => {}, error: () => {} };

function answer(text, usage) {
  return { stop_reason: "end_turn", content: [{ type: "text", text: text }], usage: usage ?? { input_tokens: 1000, output_tokens: 100 } };
}

describe("model/helpBot", function() {
  this.timeout(this.timeout() * 3);
  let create;
  let wikiDir;
  let user;

  before(async function () {
    await testutil.clearDB();
    await initialiseModules();
    wikiDir = fs.mkdtempSync(path.join(os.tmpdir(), "osmbc-helpbot-wiki-"));
    const store = new WikiStore({ directory: wikiDir, logger: silent });
    await store.savePage("osmbc/blog_views", "---\nhelpbot: true\n---\n# Blog views\n\nThe Review tab shows all texts.\n", { user: "A", baseBlob: "" });
    await store.savePage("osmbc/internal", "---\nhelpbot: true\naccess: full\n---\n# Internal\n\nsecret\n", { user: "A", baseBlob: "" });
    await store.savePage("osmbc/rules", "# Rules\n\nThree reviews.\n", { user: "A", baseBlob: "" });
    helpBot.fortestonly.setWikiStore(store);
  });
  after(function () {
    helpBot.fortestonly.setWikiStore(null);
    fs.rmSync(wikiDir, { recursive: true, force: true });
  });
  beforeEach(async function () {
    create = sinon.stub();
    helpBot.fortestonly.setClient({ messages: { create: create } });
    await testutil.importData({
      blog: [{ name: "WN100", status: "edit", closeEN: true, reviewCommentDE: [{ user: "X", text: "startreview" }] }],
      user: [{ OSMUser: "TestUser", access: "full", langArray: ["DE", "EN"] }],
      clear: true
    });
    user = await userModule.findOne({ OSMUser: "TestUser" });
  });
  afterEach(function () {
    sinon.restore();
  });

  describe("prompt", function() {
    it("should read only pages marked for the bot, never restricted ones", async function () {
      const pages = await helpBot.fortestonly.wikiPagesFor(user);
      should(pages.map((p) => p.id)).eql(["osmbc/blog_views"]);
      should(pages[0].url).endWith("/wiki/osmbc/blog_views");
      should(pages[0].text).not.containEql("helpbot: true");
    });
    it("should read no wiki pages for a denied user", async function () {
      should(await helpBot.fortestonly.wikiPagesFor({ OSMUser: "D", access: "denied" })).eql([]);
    });
    it("should tell the bot the asker's role and the state of the open issues", async function () {
      const text = await helpBot.fortestonly.askerContext(user);
      should(text).containEql("Access: full");
      should(text).containEql("Languages shown to this user: DE, EN");
      should(text).containEql("Issue WN100 (status edit):\n  DE: not closed; review started by an editor\n  EN: closed\n");
      // config.test.yaml: Transition.enabled false
      should(text).containEql("Automatic steps: switched off on this installation");
    });
    it("should tell the bot when and by whom languages were closed and reviewed, without names of persons", async function () {
      await testutil.importData({
        blog: [{ name: "WN101", status: "edit", closeDE: true,
          reviewCommentDE: [{ user: "autoreview-start", text: "startreview", timestamp: "2026-12-13T09:00:00.000Z" },
            { user: "ReviewerA", text: "ok", timestamp: "2026-12-13T11:05:00.000Z" },
            { user: "ReviewerB", text: "fixed a typo", timestamp: "2026-12-13T11:20:00.000Z" }],
          reviewCommentEN: [{ user: "ReviewerC", text: "reviewing...", timestamp: "2026-12-13T10:00:00.000Z" }] }],
        article: [{ blog: "WN101", title: "a", categoryEN: "Mapping", markdownDE: "Text" }],
        clear: true
      });
      const blog = await blogModule.findOne({ name: "WN101" });
      await logModule.log({ oid: blog.id, blog: "WN101", user: "autoclose-review", table: "blog", property: "closeDE", to: true, timestamp: "2026-12-13T11:30:00.000Z" });
      const tz = new Intl.DateTimeFormat().resolvedOptions().timeZone;
      const t = (iso) => helpBot.fortestonly.formatTime(new Date(iso).getTime(), tz);

      const text = await helpBot.fortestonly.askerContext(user);
      should(text).containEql("  DE: closed " + t("2026-12-13T11:30:00.000Z") + " by autoclose-review (automatic); review started " +
        t("2026-12-13T09:00:00.000Z") + " by autoreview-start (automatic); 2 review(s) by different people (" +
        t("2026-12-13T11:05:00.000Z") + ", " + t("2026-12-13T11:20:00.000Z") + ")\n");
      should(text).containEql("  EN: not closed; a personal review is running; close blocked: 1 article is not written yet.");
      should(text).not.containEql("Reviewer");
    });
    it("should tell the bot the window of Auto Close from the configuration", async function () {
      const endDate = new Date(Date.now() + 86400000);
      await testutil.importData({ blog: [{ name: "WN101", status: "edit", endDate: endDate.toISOString() }], clear: true });
      let cron = "*/15 * * * *";
      const getValue = config.getValue;
      sinon.stub(config, "getValue").callsFake(function(key, ...rest) {
        if (key !== "Transition") return getValue.call(config, key, ...rest);
        return { enabled: true, scheduleCron: cron, AutoEditMode: { enabled: false }, AutoLanguageClose: { enabled: true, delayDays: 1, minReviews: 3 } };
      });
      const tz = new Intl.DateTimeFormat().resolvedOptions().timeZone;
      const until = helpBot.fortestonly.formatTime(endDate.getTime() + 86400000 + 3600000, tz);

      let text = await helpBot.fortestonly.askerContext(user);
      should(text).containEql("Auto Close needs 3 review(s) by different people per language");
      should(text).containEql("for WN101 at " + helpBot.fortestonly.formatTime(endDate.getTime() + 86400000, tz) +
        ", checked again every 15 min until " + until);

      // a schedule that is no simple interval
      cron = "0 12 * * 0";
      text = await helpBot.fortestonly.askerContext(user);
      should(text).containEql(", checked again at every scheduler run until " + until);
    });
    it("should put guide, page list and pages into the cached system block", function () {
      const system = systemPrompt({ pages: [{ url: "https://x/wiki/a", text: "Page A" }], withAsker: true });
      should(system[0].text).containEql("<asker> describes the person asking");
      should(system[1].cache_control).eql({ type: "ephemeral" });
      should(system[1].text).containEql("<guide>");
      should(system[1].text).containEql("<wiki_page_list>\nhttps://x/wiki/a\n</wiki_page_list>");
    });
    it("should remove guide section ids from answers", function () {
      should(cleanAnswer("Open the profile (G-0-PROFILE, W-41) and save.")).eql("Open the profile and save.");
      should(cleanAnswer("See G-13-GIVEACCESS for that.")).eql("See for that.");
    });
  });

  describe("ask", function() {
    it("should answer with the footer and send the conversation", async function () {
      create.resolves(answer("Open the **Review** tab (G-8-REVIEWTAB)."));
      const history = [{ role: "user", content: "Hi?" }, { role: "assistant", content: "Hello." }];
      const result = await helpBot.ask(user, "Where do I review?", history);
      should(result.answer).eql("Open the **Review** tab.");
      should(result.footer).eql("-fixme 🤖 (AI = Admittedly Imperfect)");
      should(result.cost).be.above(0);
      const request = create.firstCall.args[0];
      should(request.model).eql("claude-haiku-5-5");
      should(request.messages.length).eql(3);
      should(request.messages[2].content).startWith("<asker>");
      should(request.messages[2].content).endWith("Where do I review?");
      should(request.system[1].text).containEql("The Review tab shows all texts.");
      should(request.system[1].text).not.containEql("secret");
      should(result.id).be.a.String();
    });
    it("[Q-REL-03.11] should answer and warn in the log when the prompt gets too large", async function () {
      const warn = sinon.spy(config.logger, "warn");
      create.resolves(answer("Yes.", { input_tokens: 1000, cache_read_input_tokens: 80000, output_tokens: 10 }));
      const result = await helpBot.ask(user, "Why?");
      should(result.answer).eql("Yes.");
      should(warn.callCount).eql(1);
      should(warn.firstCall.args[0]).containEql("prompt has 81000 tokens");
    });
    it("should refuse an empty question or a broken conversation (400)", async function () {
      await should(helpBot.ask(user, "  ")).be.rejectedWith({ status: 400 });
      await should(helpBot.ask(user, "Why?", [{ role: "assistant", content: "x" }])).be.rejectedWith({ status: 400 });
      await should(helpBot.ask(user, "Why?", [{ role: "user", content: "x" }])).be.rejectedWith({ status: 400 });
      should(create.called).be.false();
    });
    it("[Q-REL-03.7] should explain a used up credit and an invalid key (503)", async function () {
      create.rejects(Object.assign(new Error("400 Your credit balance is too low to access the Anthropic API."), { status: 400 }));
      await should(helpBot.ask(user, "Why?")).be.rejectedWith({ status: 503, message: "The help bot's credit is used up. Please tell an admin." });
      create.rejects(Object.assign(new Error("invalid x-api-key"), { status: 401 }));
      await should(helpBot.ask(user, "Why?")).be.rejectedWith({ status: 503, message: "The help bot's API key is not valid. Please tell an admin." });
      create.rejects(new Error("Connection error."));
      await should(helpBot.ask(user, "Why?")).be.rejectedWith({ status: 503, message: "Claude can't be reached right now. Please try again later." });
    });
  });

  describe("isVisibleFor", function() {
    it("should follow HelpBotConfig.visibleFor", function () {
      should(helpBot.isVisibleFor({ OSMUser: "TestUser", access: "full" })).be.true();
      should(helpBot.isVisibleFor({ OSMUser: "Other", access: "full" })).be.false();
    });
  });
});

describe("model/helpBotLog", function() {
  let dir;
  before(function () {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "osmbc-helpbot-log-"));
  });
  after(function () {
    helpBotLog.setLogDirectory(undefined);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  function lines() {
    return fs.readdirSync(dir).flatMap((f) => fs.readFileSync(path.join(dir, f), "utf8").trim().split("\n")).map((l) => JSON.parse(l));
  }

  it("should log nothing without logDirectory", function () {
    helpBotLog.setLogDirectory(null);
    should(helpBotLog.isLogging()).be.false();
    should(helpBotLog.logAnswer({ user: "A", question: "q" })).be.a.String();
    should(fs.readdirSync(dir)).eql([]);
  });
  it("should append answers and feedback as JSON lines in a monthly file", function () {
    helpBotLog.setLogDirectory(dir);
    const id = helpBotLog.logAnswer({ user: "A", question: "How?", answer: "So.", wikiPages: ["osmbc/x"] });
    should(helpBotLog.logFeedback("A", { id: id, rating: "down", reasons: ["too long"], comment: " shorter " }, [id])).be.null();
    should(fs.readdirSync(dir)).eql(["helpbot-" + new Date().toISOString().substring(0, 7) + ".jsonl"]);
    const [answerLine, feedbackLine] = lines();
    should(answerLine).containEql({ type: "answer", id: id, user: "A", question: "How?", answer: "So.", wikiPages: ["osmbc/x"] });
    should(feedbackLine).containEql({ type: "feedback", id: id, user: "A", rating: "down", reasons: ["too long"], comment: "shorter" });
  });
  it("should refuse feedback on foreign answers and unknown values", function () {
    helpBotLog.setLogDirectory(dir);
    should(helpBotLog.logFeedback("A", { id: "x", rating: "up" }, ["y"])).have.property("status", 400);
    should(helpBotLog.logFeedback("A", { id: "y", rating: "meh" }, ["y"])).have.property("status", 400);
    should(helpBotLog.logFeedback("A", { id: "y", rating: "down", reasons: ["boring"] }, ["y"])).have.property("status", 400);
    should(helpBotLog.logFeedback("A", { id: "y", rating: "up", comment: "x".repeat(1001) }, ["y"])).have.property("status", 400);
  });
});
