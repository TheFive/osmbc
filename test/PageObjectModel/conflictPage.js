import { By } from "selenium-webdriver";

import StandardPage from "./standardPage.js";

// Page after a refused save: somebody changed the article in the meantime.
export default class ConflictPage extends StandardPage {
  async #text(id) {
    return (await this._driver.findElement(By.id(id))).getText();
  }

  async getTitle() {
    return this.#text("conflictTitle");
  }

  // who changed it and when
  async getWho() {
    return this.#text("conflictWho");
  }

  // what to do now: "merge", "self", "same", "checked" or "retranslated"
  async getSituation() {
    return (await this._driver.findElement(By.id("conflictTodo"))).getAttribute("data-situation");
  }

  async getTodo() {
    return this.#text("conflictTodo");
  }

  // the n-th changed field: the value stored now and the own one
  async getValues(n = 0) {
    return { saved: await this.#text("savedValue" + n), own: await this.#text("ownValue" + n) };
  }

  // own values of other fields that were not saved either
  async getOtherUnsavedValues() {
    const values = await this._driver.findElements(By.css("[id^='unsavedValue']"));
    return Promise.all(values.map((value) => value.getText()));
  }

  async getUnsavedComment() {
    return this.#text("unsavedComment");
  }

  // taps Copy at the own value of the n-th changed field and returns what the
  // button says afterwards
  async copyOwnValue(n = 0) {
    const button = await this._driver.findElement(By.css(`[data-copy-from='#ownValue${n}']`));
    await this.tap(button);
    await this._driver.wait(async () => (await button.getText()) !== "Copy", 2000, "nothing copied");
    return button.getText();
  }

  async clickOpenArticle() {
    await this._clickAndWaitForNavigation(await this._driver.findElement(By.id("conflictOpenArticle")));
  }

  // back button of the browser; the form still holds what the user typed
  async goBackInBrowser() {
    await this._driver.navigate().back();
  }

  async clickBackToBlog() {
    await this._clickAndWaitForNavigation(await this._driver.findElement(By.id("conflictBack")));
  }
}
