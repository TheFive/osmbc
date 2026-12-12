import { By, Key, until } from "selenium-webdriver";

import StandardPage from "./standardPage.js";
import { cmdCtrl } from "./page.js";

// Help bot chat page (/helpbot). ask() waits until the answer or an error
// is shown, the page never navigates.
export default class HelpBotPage extends StandardPage {
  async assertPage() {
    await super.assertPage();
    await this._driver.wait(until.elementLocated(By.css("#helpBotForm")), 10000, "not the help bot page");
  }

  async ask(question) {
    await this.assertPage();
    const before = await this._count();
    const field = await this._driver.findElement(By.css("#helpBotQuestion"));
    await this.tap(field);
    await field.sendKeys(Key.chord(cmdCtrl, "a"), question);
    await this.tap(await this._driver.findElement(By.css("#helpBotAsk")));
    await this._driver.wait(async () => (await this._count()) > before || (await this.getError()) !== "", 10000, "no answer from the help bot");
    await this._driver.wait(async () => this._driver.executeScript("return !document.getElementById('helpBotAsk').disabled;"), 5000, "ask button stays disabled");
  }

  async _count() {
    return (await this._driver.findElements(By.css(".osmbc-helpbot-answer"))).length;
  }

  async getAnswers() {
    return this._driver.executeScript("return [...document.querySelectorAll('.osmbc-helpbot-answer')].map(e => e.textContent.trim());");
  }

  async getQuestions() {
    return this._driver.executeScript("return [...document.querySelectorAll('.osmbc-helpbot-question')].map(e => e.textContent.trim());");
  }

  async getError() {
    return this._driver.executeScript("const e = document.getElementById('helpBotError'); return e.classList.contains('d-none') ? '' : e.textContent.trim();");
  }

  async getQuestionFieldText() {
    return this._driver.executeScript("return document.getElementById('helpBotQuestion').value;");
  }

  // feedback under answer number `index` (0 = first): rating "up"/"down",
  // reasons (labels) and comment, then send and wait for "Thanks, saved."
  async giveFeedback(index, rating, reasons = [], comment = "") {
    const box = (await this._driver.findElements(By.css(".osmbc-helpbot-feedback")))[index];
    await this.tap(await box.findElement(By.css(`.osmbc-helpbot-rate[data-rating="${rating}"]`)));
    for (const reason of reasons) {
      await this.tap(await box.findElement(By.css(`.osmbc-helpbot-reasons input[value="${reason}"]`)));
    }
    if (comment) {
      const field = await box.findElement(By.css(".osmbc-helpbot-comment"));
      await this.tap(field);
      await field.sendKeys(comment);
    }
    await this.tap(await box.findElement(By.css(".osmbc-helpbot-send")));
    const thanks = await box.findElement(By.css(".osmbc-helpbot-thanks"));
    await this._driver.wait(async () => !(await thanks.getAttribute("class")).includes("d-none"), 5000, "feedback not saved");
  }

  async hasFeedbackButtons() {
    return (await this._driver.findElements(By.css(".osmbc-helpbot-rate"))).length > 0;
  }

  async startNewConversation() {
    await this.tap(await this._driver.findElement(By.css("#helpBotNew")));
  }
}
