import should from "should";
import sinon from "sinon";

import testutil from "../testutil.js";
import userModule from "../../model/user.js";
import helpBot from "../../model/helpBot.js";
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
