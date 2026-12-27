"use strict;";

import { By, until } from "selenium-webdriver";

import Page from "../../test/PageObjectModel/page.js";

export default class StandardPage extends Page {
  // eslint-disable-next-line no-useless-constructor
  constructor(driver) {
    super(driver);
  }


  async clickBlogMenu(blog) {
    await this.assertPage();
    const blogMenu = await this._driver.findElement(By.css("a[href='/blog/" + blog + "']"));
    await this._clickAndWaitForNavigation(blogMenu);
  }

  async clickInboxMenu(blog) {
    await this.assertPage();
    await this._clickAndWaitForNavigation(await this._driver.findElement(By.id("inbox")));
  }

  // menu entry "Guest Articles": number of waiting guest submissions, 0
  // when the entry is not shown
  async getGuestSubmissionCount() {
    await this.assertPage();
    const entries = await this._driver.findElements(By.css("a#guestSubmissions span.badge"));
    if (entries.length === 0) return 0;
    return parseInt(await entries[0].getAttribute("textContent"), 10);
  }

  async clickGuestSubmissionsMenu() {
    await this.assertPage();
    await this._clickAndWaitForNavigation(await this._driver.findElement(By.id("guestSubmissions")));
  }

  // collect and article page of a guest: hint instead of blog and category
  async isGuestNextStepShown() {
    await this.assertPage();
    const hints = await this._driver.findElements(By.id("guestNextStep"));
    return hints.length > 0 && await hints[0].isDisplayed();
  }

  // whether the page offers a blog or category choice
  async hasBlogOrCategoryChoice() {
    await this.assertPage();
    return (await this._driver.findElements(By.css("select#blog, select#categoryEN"))).length > 0;
  }

  async clickCollect() {
    await this.assertPage();
    const collectButton = await this._driver.findElement(By.css("#collect"));
    await this._clickAndWaitForNavigation(collectButton);
  }

  // small screens: the menu is a side panel
  async _openMenuPanel() {
    await this.tap(await this._driver.findElement(By.css("button.navbar-toggler")));
    // Bootstrap marks the panel .show at the start of its slide-in and drops
    // .showing when it has arrived
    const panel = await this._driver.findElement(By.id("navbarSupportedContent"));
    await this._driver.wait(async () => {
      const cls = await panel.getAttribute("class");
      return cls.includes("show") && !cls.includes("showing");
    }, 3000, "menu panel did not open");
  }

  // small screens: the app name at the top of the menu panel leads home
  async clickHomeInMenu() {
    await this.assertPage();
    await this._openMenuPanel();
    await this._tapAndWaitForNavigation(await this._driver.findElement(By.id("menuHome")));
  }

  // Language menus of the menu bar (mixin langMenu, desktop), position 0 = first

  // the languages shown on the menus, "--" for the menu that adds one
  async getLanguageMenus() {
    await this.assertPage();
    const menus = await this._driver.findElements(By.css("a.nav-link.dropdown-toggle[id^='language']"));
    return Promise.all(menus.map((menu) => menu.getText()));
  }

  async _openLanguageMenu(position) {
    const id = "language" + ((position > 0) ? position + 1 : "");
    await this._driver.findElement(By.css("a.dropdown-toggle#" + id)).click();
  }

  // the languages (and "none") that can be chosen in a menu
  async getLanguageChoices(position) {
    await this.assertPage();
    const entries = await this._driver.findElements(By.css("[data-lang-choice][data-lang-position='" + position + "']"));
    return Promise.all(entries.map((entry) => entry.getAttribute("data-lang-choice")));
  }

  // choose a language in a menu, "none" removes the one shown there
  async chooseLanguage(position, lang) {
    await this.assertPage();
    await this._openLanguageMenu(position);
    const entry = await this._driver.findElement(By.css("[data-lang-choice='" + lang + "'][data-lang-position='" + position + "']"));
    await this._clickAndWaitForNavigation(entry);
  }

  // choose the phone language in the header
  async choosePhoneLanguage(lang) {
    await this.assertPage();
    await this.tap(await this._driver.findElement(By.id("mobileLangMenu")));
    await this._tapAndWaitForNavigation(await this._driver.findElement(By.id("mobileLang_" + lang)));
  }

  // the language button of a guest, null if there is none on the screen
  async getGuestLanguage() {
    await this.assertPage();
    const buttons = await this._driver.findElements(By.id("guestLanguage"));
    return (buttons.length === 1 && await buttons[0].isDisplayed()) ? buttons[0].getText() : null;
  }

  // leads to the field "Language" of the profile
  async clickGuestLanguage() {
    await this.assertPage();
    await this._clickAndWaitForNavigation(await this._driver.findElement(By.id("guestLanguage")));
  }

  async clickUserIcon() {
    await this.assertPage();
    await (await this._driver.findElement(By.css("#navbarSupportedContent #userAvatar"))).click();
  }

  // Card "Links to check" (blog and article page, mixin linkCheckCard)

  // waits until every link of the page has a link check result (known with
  // the page or asked for 500 ms after it is shown, osmbc_staff.js)
  async waitForLinkCheck() {
    await this._driver.wait(() => this._driver.executeScript(`
      const urls = Object.keys(collectAllLinks());
      return urls.length > 0 && !!window.cacheLink && urls.every(u => window.cacheLink[u]) && window.jQuery.active === 0;`),
    5000, "link check did not finish");
  }

  // {title, check: [{url, text}], ok: number}; null while the card is hidden
  async getLinkCard() {
    await this.waitForLinkCheck();
    const card = await this._driver.findElement(By.id("linkCheckCard"));
    if (!(await card.isDisplayed())) return null;
    const check = [];
    for (const row of await card.findElements(By.css("[data-link-list='check'] li[data-link-check-row]"))) {
      check.push({ url: await row.getAttribute("data-link-check-row"), text: await row.getText() });
    }
    const ok = (await card.findElements(By.css("[data-link-list='ok'] li[data-link-check-row]"))).length;
    return { title: await (await card.findElement(By.css("[data-link-card-title]"))).getText(), check: check, ok: ok };
  }

  // label of the button that opens / closes the links that are ok
  async getOkLinksToggleText() {
    await this.waitForLinkCheck();
    return (await this._driver.findElement(By.css("#linkCheckCard [data-link-toggle-ok]"))).getText();
  }

  // opens the collapsed list of links that are ok, returns its rows {url, text}
  async showOkLinks() {
    await this.waitForLinkCheck();
    const list = await this._driver.findElement(By.css("#linkCheckCard [data-link-list='ok']"));
    if (!(await list.isDisplayed())) await this.tap(await this._driver.findElement(By.css("#linkCheckCard [data-link-toggle-ok]")));
    const rows = [];
    for (const row of await list.findElements(By.css("li[data-link-check-row]"))) {
      rows.push({ url: await row.getAttribute("data-link-check-row"), text: await row.getText() });
    }
    return rows;
  }

  #linkRow(url) {
    return `#linkCheckCard li[data-link-check-row='${url}']`;
  }

  // "Exists" (true) / "Missing" (false) for a link in the card
  async answerLink(url, exists) {
    await this.tap(await this._driver.findElement(By.css(`${this.#linkRow(url)} button[data-link-answer='${exists}']`)));
    await this._driver.wait(until.elementLocated(By.css(`${this.#linkRow(url)} button[data-link-revoke]`)), 5000, "link not answered");
  }

  // "Undo" of an editor's answer in the card
  async undoLinkAnswer(url) {
    await this.tap(await this._driver.findElement(By.css(`${this.#linkRow(url)} button[data-link-revoke]`)));
    await this._driver.wait(until.elementLocated(By.css(`${this.#linkRow(url)} button[data-link-answer]`)), 5000, "answer not undone");
  }
};
