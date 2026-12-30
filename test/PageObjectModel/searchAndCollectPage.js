"use strict;";

import { By, Key, until } from "selenium-webdriver";
import util from "../../util/util.js";

import StandardPage from "./standardPage.js";

const osmbcLink = util.osmbcLink;


export default class SearchAndCollectPage extends StandardPage {
  // eslint-disable-next-line no-useless-constructor
  constructor(driver) {
    super(driver);
  }

  async assertPage() {
    await super.assertPage();
    await this._assertUrlStartsWith([osmbcLink("/article/create"), osmbcLink("/article/search")]);
  }

  // lines are separated with Shift+Enter, as Enter starts the search
  async fillSearch(text) {
    await this.assertPage();
    const ele = await this._driver.findElement(By.id("searchField"));
    await ele.sendKeys(await this.getCtrlA());
    for (const [index, line] of text.split("\n").entries()) {
      if (index > 0) await ele.sendKeys(Key.chord(Key.SHIFT, Key.ENTER));
      await ele.sendKeys(line);
    }
  }

  async fillAndStartSearch(text) {
    await this.fillSearch(text);
    await this._clickAndWaitForNavigation(await this._driver.findElement(By.css("button[name='SearchNow']")));
  }

  async startSearchWithEnter() {
    await this.assertPage();
    const ele = await this._driver.findElement(By.id("searchField"));
    await ele.sendKeys(Key.ENTER);
    await this._waitUntilStale(ele, "Enter did not start the search within 10s");
    await this._waitForNewPage();
  }

  async getSearchText() {
    return this._driver.findElement(By.id("searchField")).getAttribute("value");
  }

  // the whole text of the search field is visible, nothing to scroll
  async isSearchTextFullyVisible() {
    return this._driver.executeScript(`
      const f = document.getElementById("searchField");
      return f.scrollHeight <= f.clientHeight;`);
  }

  // result per link after a search for several links, as
  // { link, state, articles: [titles] }
  async getSearchedLinks() {
    await this.assertPage();
    return this._driver.executeScript(`
      return [...document.querySelectorAll("#searchedLinks > li")].map((li) => ({
        link: li.querySelector(".osmbc-searched-link").textContent,
        state: li.querySelector(".badge").textContent,
        articles: [...li.querySelectorAll(":scope > ul > li > :first-child")].map((a) => a.textContent)
      }));`);
  }

  // titles in the table of found articles
  async getFoundArticleTitles() {
    await this.assertPage();
    return this._driver.executeScript(`
      return [...document.querySelectorAll("tbody td:nth-child(2) > a[href*='/article/']")]
        .filter((a) => !a.closest(".osmbc-found-detail")).map((a) => a.textContent);`);
  }

  async getDuplicateHint() {
    const hints = await this._driver.findElements(By.id("duplicateHint"));
    return (hints.length === 0) ? null : (await hints[0].getText()).trim();
  }

  async getTitle() {
    return this._driver.findElement(By.id("title")).getAttribute("value");
  }

  async getCollection() {
    return this._driver.findElement(By.css("textarea[name='collection']")).getAttribute("value");
  }

  async fillTitleInput(text) {
    await this.assertPage();
    const ele = await this._driver.findElement(By.id("title"));
    await (ele).sendKeys(await this.getCtrlA());
    await (ele).sendKeys(text);
  }

  async fillCollectionInput(text) {
    await this.assertPage();
    const ele =  await this._driver.findElement(By.css("textarea[name='collection']"));
    await (ele).sendKeys(await this.getCtrlA());
    await (ele).sendKeys(text);
  }

  async clearTitle() {
    await this.assertPage();
    const ele = await this._driver.findElement(By.id("title"));
    await ele.sendKeys(await this.getCtrlA());
    await ele.sendKeys(Key.BACK_SPACE);
  }

  // title from the phone keyboard (suggestion, long press paste),
  // without key events
  async appendTitleWithPhoneKeyboard(text) {
    await this.assertPage();
    await this._insertTextLikePhoneKeyboard(await this._driver.findElement(By.id("title")), text);
  }

  // labels of the buttons at the end of the form, from left to right
  // (wrapped on phones: row by row)
  async getActionLabels() {
    await this.assertPage();
    const buttons = await this._driver.findElements(By.css("#collectActions .btn"));
    return Promise.all(buttons.map((b) => b.getText()));
  }

  // the buttons stand below every visible field of the form
  async areActionsBelowTheFields() {
    await this.assertPage();
    return this._driver.executeScript(`
      const top = document.getElementById("collectActions").getBoundingClientRect().top;
      return [...document.querySelectorAll("form#input input, form#input select, form#input textarea, #firstDraftArea")]
        .filter((e) => e.offsetParent !== null)
        .every((e) => e.getBoundingClientRect().bottom <= top);`);
  }

  async isOKEnabled() {
    return this._driver.findElement(By.css("button#OK")).isEnabled();
  }

  async clickOK() {
    await this.assertPage();
    const okButton = await this._driver.findElement(By.css("button#OK"));
    await this._clickAndWaitForNavigation(okButton);
  }

  // small screens: the search button in the same row as the field
  async isSearchButtonBesideField() {
    await this.assertPage();
    return this._driver.executeScript(`
      const f = document.getElementById("searchField").getBoundingClientRect();
      const b = document.getElementById("searchButton").getBoundingClientRect();
      return b.left >= f.right && b.top < f.bottom;`);
  }

  // First Draft while collecting: the draft field once the draft is there
  async waitForDraft() {
    await this.assertPage();
    const field = await this._driver.findElement(By.id("firstDraftMarkdown"));
    await this._driver.wait(until.elementIsVisible(field), 5000, "no draft shown");
    return field.getAttribute("value");
  }

  async isDraftAreaShown() {
    return (await this._driver.findElements(By.id("firstDraftArea"))).length > 0;
  }

  async isStartDraftShown() {
    return this._driver.findElement(By.id("firstDraftStart")).isDisplayed();
  }

  async clickStartDraft() {
    await this.assertPage();
    await this.tap(await this._driver.findElement(By.id("firstDraftStart")));
  }

  // which model wrote the draft, e.g. "Draft by Claude Haiku 5.5"
  async getDraftModel() {
    return this._driver.findElement(By.id("firstDraftModel")).getText();
  }

  async getDraftPreview() {
    return this._driver.findElement(By.id("firstDraftPreview")).getText();
  }

  async editDraft(text) {
    await this.assertPage();
    const field = await this._driver.findElement(By.id("firstDraftMarkdown"));
    await field.sendKeys(await this.getCtrlA());
    await field.sendKeys(text);
  }

  async clickSaveWithDraft() {
    await this.assertPage();
    await this._tapAndWaitForNavigation(await this._driver.findElement(By.id("OKWithDraft")));
  }

  async clickSaveLinkOnly() {
    await this.assertPage();
    await this._tapAndWaitForNavigation(await this._driver.findElement(By.id("OK")));
  }

  async selectCategory(category) {
    await this.assertPage();
    await this._driver.findElement(By.css(`select#categoryEN option[value='${category}']`)).click();
  }

  // the description of the picked category, as the editor reads it
  async getCategoryHint() {
    return this._driver.findElement(By.id("categoryDisplay")).getText();
  }

  // texts of the category select, as the editor reads them
  async getCategoryOptionTexts() {
    await this.assertPage();
    const options = await this._driver.findElements(By.css("select#categoryEN option"));
    return Promise.all(options.map((o) => o.getAttribute("textContent")));
  }

  // opens or closes the texts of the first found article
  async toggleFirstFoundArticle() {
    await this.tap(await this._driver.findElement(By.css("tr[data-toggle-hidden] td:last-child")));
  }

  async isFirstFoundArticleOpen() {
    return this._driver.findElement(By.css("tr.osmbc-found-detail")).isDisplayed();
  }

  // texts of the found duplicates' detail rows (also while collapsed)
  async getFoundArticleTexts() {
    await this.assertPage();
    const cells = await this._driver.findElements(By.css("tr.osmbc-found-detail td"));
    const texts = await Promise.all(cells.map((c) => c.getAttribute("textContent")));
    return texts.map((t) => t.trim()).filter((t) => t !== "");
  }

  async getOkButton() {
    await this.assertPage();
    return await this._driver.findElement(By.css("button#OK"));
  }
}
