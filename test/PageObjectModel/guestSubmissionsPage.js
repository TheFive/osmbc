"use strict;";

import { By } from "selenium-webdriver";

import StandardPage from "./standardPage.js";

import util from "../../util/util.js";

const osmbcLink = util.osmbcLink;

// Review list of guest submissions (/article/guest): one card per
// submission with Accept (blog + category) and Deny (reason + comment).
class GuestSubmissionsPage extends StandardPage {
  // eslint-disable-next-line no-useless-constructor
  constructor(driver) {
    super(driver);
  }

  async assertPage() {
    await super.assertPage();
    await this._assertUrl(osmbcLink("/article/guest"));
  }

  // titles of the waiting submissions, in the order shown
  async getTitles() {
    await this.assertPage();
    const links = await this._driver.findElements(By.css(".osmbc-guest-submission .card-title a"));
    return Promise.all(links.map((link) => link.getText()));
  }

  async _card(title) {
    return this._driver.findElement(By.xpath(`//div[contains(@class,'osmbc-guest-submission')][.//h2/a[normalize-space()='${title}']]`));
  }

  async _choose(select, value) {
    await this.tap(select);
    await (await select.findElement(By.css(`option[value='${value}']`))).click();
  }

  async _voteLabel(title, vote) {
    return (await this._card(title)).findElement(By.css(`.osmbc-vote-label[title='${vote}']`));
  }

  // votes or takes the own vote back; waits for the redraw
  async tapVote(title, vote) {
    await this.assertPage();
    const label = await this._voteLabel(title, vote);
    await this.tap(label);
    await this._waitUntilStale(label, "vote label not redrawn");
  }

  // number of votes shown on a submission ("" = none)
  async getVoteCount(title, vote) {
    return (await (await this._voteLabel(title, vote)).getText()).trim();
  }

  async typeDenyComment(title, comment) {
    const field = await (await this._card(title)).findElement(By.css("form.osmbc-deny-guest textarea"));
    await this.tap(field);
    await field.sendKeys(comment);
  }

  async getDenyComment(title) {
    return (await this._card(title)).findElement(By.css("form.osmbc-deny-guest textarea")).getAttribute("value");
  }

  async accept(title, blog, category) {
    await this.assertPage();
    const form = await (await this._card(title)).findElement(By.css("form.osmbc-accept-guest"));
    await this._choose(await form.findElement(By.name("blog")), blog);
    await this._choose(await form.findElement(By.name("categoryEN")), category);
    await this._tapAndWaitForNavigation(await form.findElement(By.css("button[type='submit']")));
  }

  async deny(title, reason, comment) {
    await this.assertPage();
    const form = await (await this._card(title)).findElement(By.css("form.osmbc-deny-guest"));
    await this._choose(await form.findElement(By.name("reason")), reason);
    const field = await form.findElement(By.name("comment"));
    await this.tap(field);
    await field.sendKeys(comment);
    await this._tapAndWaitForNavigation(await form.findElement(By.css("button[type='submit']")));
  }
}

export default GuestSubmissionsPage;
