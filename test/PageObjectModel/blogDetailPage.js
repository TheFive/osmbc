"use strict;";

import { By, until } from "selenium-webdriver";
import util from "../../util/util.js";

import StandardPage from "./standardPage.js";

class BlogDetailPage extends StandardPage {
  // eslint-disable-next-line no-useless-constructor
  constructor(driver) {
    super(driver);
  }

  async assertPage() {
    await super.assertPage();
    await this._assertUrlStartsWith(util.osmbcLink("/blog/edit"));
  }

  async clickEdit() {
    await this.assertPage();
    await this._clickAndWaitForNavigation(await this._driver.findElement(By.id("edit")));
  }

  // "View WNxxx": back to the blog page
  async clickViewBlog() {
    await this.assertPage();
    await this._clickAndWaitForNavigation(await this._driver.findElement(By.id("viewBlog")));
  }

  // a status button (startEdit, closeBlog, reopenBlog, ...); answers the
  // confirmation if the button asks, reopenBlog needs options.reason
  async clickStatusAction(blog, action, options = {}) {
    await this.assertPage();
    if (typeof options.reason === "string") {
      await (await this._driver.findElement(By.id("reopenBlogReason_" + blog))).sendKeys(options.reason);
    }
    const button = await this._driver.findElement(By.id("blogStatus_" + action + "_" + blog));
    await button.click();
    if (["closeBlog", "backToCollect", "trashBlog"].includes(action)) {
      await this._driver.wait(until.alertIsPresent(), 2000, "no confirmation asked");
      await (await this._driver.switchTo().alert()).accept();
    }
    await this._waitUntilStale(button, action + " did not lead to a new page within 10s");
    await this._waitForNewPage();
  }

  // status tab: reopen a closed language for a correction
  async reopenLanguage(lang, reason) {
    await this.assertPage();
    await (await this._driver.findElement(By.id("reopenReason" + lang))).sendKeys(reason);
    const button = await this._driver.findElement(By.css(`button[data-lang-status='editlang'][data-lang='${lang}']`));
    await button.click();
    await this._waitUntilStale(button, "Reopen did not reload the page within 10s");
    await this._waitForNewPage();
  }

  // phones: the block of each language with its text, its buttons and
  // whether all of them are inside the screen; [] on a desktop (table)
  async getLanguageCards() {
    await this.assertPage();
    return this._driver.executeScript(() =>
      [...document.querySelectorAll("[id^='languageCard']")].map((card) => {
        const buttons = [...card.querySelectorAll(".btn")];
        const isInside = (box) => box.left >= 0 && box.right <= window.screen.width && box.height >= 43.5;
        return {
          text: card.innerText.replace(/\s+/g, " ").trim(),
          buttons: buttons.map((b) => b.innerText.trim()),
          allInSight: buttons.every((b) => isInside(b.getBoundingClientRect()))
        };
      }));
  }

  // removes all reviews of a language, answers the confirmation
  async deleteReviews(lang) {
    await this.assertPage();
    const button = await this._driver.findElement(By.css(`button[data-lang-status='deleteallreviews'][data-lang='${lang}']`));
    await this.tap(button);
    await this._driver.wait(until.alertIsPresent(), 2000, "no confirmation asked");
    await (await this._driver.switchTo().alert()).accept();
    await this._waitUntilStale(button, "Delete Review did not reload the page within 10s");
    await this._waitForNewPage();
  }

  // text of the notice of an open correction, "" if there is none
  async getCorrectionNotice(lang) {
    await this.assertPage();
    const notices = await this._driver.findElements(By.id("correction" + lang));
    return notices.length > 0 ? notices[0].getText() : "";
  }

  async getStatus() {
    await this.assertPage();
    return (await this._driver.findElement(By.id("blogStatus"))).getText();
  }

  async getStatusReason() {
    await this.assertPage();
    return (await this._driver.findElement(By.id("blogStatusReason"))).getText();
  }

  async clickOK() {
    await this.assertPage();
    const input = await this._driver.findElement(By.css("input[value='OK']"));
    await this._clickAndWaitForNavigation(input);
  }
}

export default BlogDetailPage;
