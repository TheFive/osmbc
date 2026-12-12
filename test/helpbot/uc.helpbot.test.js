import fs from "fs";
import os from "os";
import path from "path";
import should from "should";
import sinon from "sinon";

import testutil from "../testutil.js";
import userModule from "../../model/user.js";
import helpBot from "../../model/helpBot.js";
import * as helpBotLog from "../../model/helpBotLog.js";
import OsmbcApp from "../PageObjectModel/osmbcApp.js";

function answer(text) {
  return { stop_reason: "end_turn", content: [{ type: "text", text: text }], usage: { input_tokens: 10, output_tokens: 5 } };
}

for (const device of [undefined, "phone"]) {
  describe("uc/helpbot" + (device ? " on a " + device : ""), function() {
    this.timeout(60000);
    let driver;
    let app;
    let create;

    beforeEach(async function() {
      create = sinon.stub();
      helpBot.fortestonly.setClient({ messages: { create: create } });
      await testutil.clearDB();
      await userModule.createNewUser({ OSMUser: "TestUser", access: "full", mainLang: "DE", secondLang: "EN", email: "a@b.c" });
      testutil.startServerSync();
      driver = await testutil.getNewDriver("TestUser", device ? { device } : {});
      app = new OsmbcApp(driver);
    });

    afterEach(async function() {
      await testutil.safeQuit(driver);
      testutil.stopServer();
      sinon.restore();
    });

    it("should hold a conversation and start a new one", async function() {
      create.onFirstCall().resolves(answer("Click **Save** at the top."));
      create.onSecondCall().resolves(answer("Yes, every language has its own field."));
      await app.openHelpBotPage();
      const page = app.getHelpBotPage();
      await page.ask("How do I save my text?");
      await page.ask("Also for German?");
      should(await page.getQuestions()).eql(["How do I save my text?", "Also for German?"]);
      const answers = await page.getAnswers();
      should(answers.length).eql(2);
      should(answers[0]).startWith("Click Save at the top.");
      should(answers[0]).containEql("fixme");
      // the second request carries the first turn
      should(create.secondCall.args[0].messages.length).eql(3);
      if (device) should(await page.hasHorizontalScroll()).be.false();
      if (device) should(await page.tapTargetsTooSmall("#helpBotAsk, #helpBotNew")).eql([]);
      await page.startNewConversation();
      should(await page.getAnswers()).eql([]);
    });

    it("should save feedback on an answer when the field test logs", async function() {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "osmbc-uc-helpbot-"));
      helpBotLog.setLogDirectory(dir);
      try {
        create.resolves(answer("Click **Save** at the top."));
        await app.openHelpBotPage();
        const page = app.getHelpBotPage();
        await page.ask("How do I save my text?");
        await page.giveFeedback(0, "down", ["too long"], "Only the button name, please");
        if (device) should(await page.tapTargetsTooSmall(".osmbc-helpbot-rate, .osmbc-helpbot-send")).eql([]);
        const entries = fs.readdirSync(dir).flatMap((f) => fs.readFileSync(path.join(dir, f), "utf8").trim().split("\n")).map((l) => JSON.parse(l));
        should(entries.map((e) => e.type)).eql(["answer", "feedback"]);
        should(entries[1]).containEql({ user: "TestUser", rating: "down", reasons: ["too long"], comment: "Only the button name, please" });
        should(entries[1].id).eql(entries[0].id);
      } finally {
        helpBotLog.setLogDirectory(undefined);
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });

    it("should show no feedback buttons when nothing is logged", async function() {
      create.resolves(answer("Click Save."));
      await app.openHelpBotPage();
      const page = app.getHelpBotPage();
      await page.ask("How do I save my text?");
      should(await page.hasFeedbackButtons()).be.false();
    });

    it("should keep the question and say why there is no answer", async function() {
      create.rejects(Object.assign(new Error("Your credit balance is too low"), { status: 400 }));
      await app.openHelpBotPage();
      const page = app.getHelpBotPage();
      await page.ask("How do I save my text?");
      should(await page.getError()).eql("The help bot's credit is used up. Please tell an admin.");
      should(await page.getQuestions()).eql([]);
      should(await page.getQuestionFieldText()).eql("How do I save my text?");
    });
  });
}
