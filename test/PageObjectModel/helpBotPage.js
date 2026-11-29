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

  async startNewConversation() {
    await this.tap(await this._driver.findElement(By.css("#helpBotNew")));
  }
}
