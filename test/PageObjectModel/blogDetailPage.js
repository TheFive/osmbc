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
