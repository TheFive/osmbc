"use strict;";

import util from "../../util/util.js";

import { By, until } from "selenium-webdriver";


import StandardPage from "./standardPage.js";

const osmbcLink = util.osmbcLink;

export default class BlogListPage extends StandardPage {
  // eslint-disable-next-line no-useless-constructor
  constructor(driver) {
    super(driver);
  }

  async assertPage() {
    await super.assertPage();
    await this._assertUrlStartsWith(osmbcLink("/blog/list"));
  }

  // the language columns of the table
  async getLanguageColumns() {
    await this.assertPage();
    const heads = await this._driver.findElements(By.css("table thead th"));
    const texts = await Promise.all(heads.map(h => h.getText()));
    return texts.filter(t => /^[A-Z]{2}$/.test(t));
  }

  async hasCloseBlogButton() {
    return (await this._driver.findElements(By.css("button[id^='blogStatus_closeBlog_']"))).length > 0;
  }

  // "Close blog" in the service column, confirmed
  async clickCloseBlog(blog) {
    await this.assertPage();
    const button = await this._driver.findElement(By.id("blogStatus_closeBlog_" + blog));
    await button.click();
    await this._driver.wait(until.alertIsPresent(), 2000, "no confirmation asked");
    await (await this._driver.switchTo().alert()).accept();
    await this._waitUntilStale(button, "Close blog did not lead to a new page within 10s");
    await this._waitForNewPage();
  }

  // names of the shown blogs, in the shown order
  async getBlogNames() {
    await this.assertPage();
    const links = await this._driver.findElements(By.css("table tbody tr td:first-child a"));
    return Promise.all(links.map(link => link.getText()));
  }

  // "Next" below or above the table
  async clickNextPage() {
    await this.assertPage();
    await this._clickAndWaitForNavigation(await this._driver.findElement(By.id("nextPage")));
  }

  async clickPreviousPage() {
    await this.assertPage();
    await this._clickAndWaitForNavigation(await this._driver.findElement(By.id("previousPage")));
  }

  async clickBlogInList(blog) {
    await this.assertPage();
    const blogButton = await this._driver.findElement(By.xpath("//td/a[text()='" + blog + "']"));
    await this._clickAndWaitForNavigation(blogButton);
  }
}
