"use strict;";

import { By, until } from "selenium-webdriver";

import StandardPage from "./standardPage.js";
import util from "../../util/util.js";

const osmbcLink = util.osmbcLink;


class MainPage extends StandardPage {
  // eslint-disable-next-line no-useless-constructor
  constructor(driver) {
    super(driver);
  }

  async isPage() {
    return (await this._checkUrl(osmbcLink("/index")));
  }

  async assertPage() {
    await super.assertPage();
    await this._assertUrl([osmbcLink("/index"), osmbcLink("/")]);
  }

  // start page status table: "<blog> <lang>" of every language reopened
  // for a correction (wrench badge)
  async getCorrectionBadges() {
    await this.assertPage();
    const badges = await this._driver.findElements(By.css(".blog-status-table .osmbc-label-correctionblog"));
    return Promise.all(badges.map((badge) => badge.getAttribute("aria-label")));
  }

  async getFirstHeader() {
    await this.assertPage();
    const header = await this._driver.findElement(By.css("h2.d-none.d-sm-block"));
    return await header.getText();
  }

  async clickLinkToAdminPage() {
    await this.assertPage();
    const link = await this._driver.findElement(By.id("adminlink"));
    await this._clickAndWaitForNavigation(link);
  }

  async hasLinkToAdminPage() {
    await this.assertPage();
    try {
      const link = await this._driver.findElement(By.id("adminlink"));
      if (link) return true;
      return false;
    } catch (err) {
      return false;
    }
  }


  async getMailAlertText() {
    await this.assertPage();
    const mailalert = await this._driver.findElement(By.css("#mailalert"));
    return await mailalert.getText();
  }

  async clickBlogInList(blog) {
    await this.assertPage();
    const blogButton = await this._driver.findElement(By.xpath("//td/a[text()='" + blog + "']"));
    await this._clickAndWaitForNavigation(blogButton);
  }

  async clickBlogList() {
    await this.assertPage();
    await this._clickAndWaitForNavigation(await this._driver.findElement(By.xpath("//a[text()='(more)']")));
  }

  // small screens: the badge legend is folded
  async isBadgeLegendShown() {
    return (await this._driver.findElement(By.css(".table.w-auto"))).isDisplayed();
  }

  async clickBadgeLegend() {
    await this.assertPage();
    await this.tap(await this._driver.findElement(By.css("a.osmbc-legend-toggle")));
    await this._driver.wait(until.elementIsVisible(await this._driver.findElement(By.id("badgeLegend"))), 3000, "legend did not open");
  }

  // height of each language row of the status table, by language
  async getStatusRowHeights() {
    return this._driver.executeScript(`
      const result = {};
      document.querySelectorAll(".blog-status-table tr.blog-status-row").forEach(tr => {
        result[tr.querySelector(".blog-status-lang-head").textContent.trim()] = Math.round(tr.getBoundingClientRect().height);
      });
      return result;`);
  }

  // the link to the unwritten articles of a blog and language in the status table
  async clickUnwrittenArticles(blog, lang) {
    await this.assertPage();
    await this.tap(await this._driver.findElement(By.css(`.blog-status-table a[href$='blog=${blog}&unwrittenLang=${lang}']`)));
  }

  async waitForInitialisation() {
    await this._driver.wait(until.elementLocated(By.css("a#adminlink")), 5000);
    await this.assertPage();
  }
}
export default MainPage;
