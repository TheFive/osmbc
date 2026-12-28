"use strict;";

import { By, Key } from "selenium-webdriver";
import util from "../../util/util.js";

import Page from "./page.js";

const osmbcLink = util.osmbcLink;
class UserPage extends Page {
  // eslint-disable-next-line no-useless-constructor
  constructor(driver) {
    super(driver);
  }

  async _setSelectValue(selectId, value) {
    // introduced because of the special select with search field for translation services. normal select does not work here
    // (CoPilot)
    const selectElement = await this._driver.findElement(By.id(selectId));
    await this.scrollIntoView(selectElement);
    await this._driver.executeScript(
      "arguments[0].value = arguments[1]; arguments[0].dispatchEvent(new Event('input', { bubbles: true })); arguments[0].dispatchEvent(new Event('change', { bubbles: true }));",
      selectElement,
      value
    );
  }

  async _safeClick(element) {
    //
    await this.scrollIntoView(element);
    try {
      await element.click();
    } catch (error) {
      const message = error && error.message ? error.message : "";
      if (message.includes("element click intercepted") || message.includes("element not interactable")) {
        await this._driver.executeScript("arguments[0].click();", element);
      } else {
        throw error;
      }
    }
  }

  async assertPage() {
    await super.assertPage();
    await this._assertUrlStartsWith(osmbcLink("/usert"));
  }

  async startGuestMode() {
    await this.assertPage();
    const button = await this._driver.findElement(By.id("startGuestMode"));
    await this.scrollIntoView(button);
    await this._clickAndWaitForNavigation(button);
  }

  async endGuestMode() {
    await this.assertPage();
    const button = await this._driver.findElement(By.css('button[form="endGuestMode"]'));
    await this.scrollIntoView(button);
    await this._clickAndWaitForNavigation(button);
  }

  // Enter in the e-mail field submits the profile form
  async submitEMailWithEnter(eMail) {
    await this.assertPage();
    const field = await this._driver.findElement(By.id("email"));
    await field.clear();
    await field.sendKeys(eMail, Key.ENTER);
  }

  async fillOSMUser(userName) {
    await this.assertPage();
    await this._driver.findElement(By.id("OSMUser")).sendKeys(userName);
  }

  async fillEMail(eMail) {
    await this.assertPage();
    await this._driver.findElement(By.id("email")).sendKeys(eMail);
  }

  async fillMdWeeklyAuthor(mdWeeklyAuthor) {
    await this.assertPage();
    await this._driver.findElement(By.id("mdWeeklyAuthor")).sendKeys(mdWeeklyAuthor);
  }

  async selectPrimaryLanguage(lang) {
    await this.assertPage();
    await this._setSelectValue("language", lang);
  }

  // whether the browser jumped to the field "Language" and it is not
  // covered by the menu bar
  async isLanguageFieldInView() {
    await this.assertPage();
    return this._driver.executeScript(`
      const field = document.querySelector("select#language").getBoundingClientRect();
      const nav = document.getElementById("fixedNavbar").getBoundingClientRect();
      return window.location.hash === "#language" && field.top >= nav.bottom && field.bottom <= window.innerHeight;`);
  }

  async selectAccess(access) {
    await this.assertPage();
    await this._setSelectValue("access", access);
  }

  async toggleMailComment(language) {
    await this.assertPage();
    const toggleButton = await this._driver.findElement(By.css("button[data-id='mailComment']"));
    await this._safeClick(toggleButton);
    // xpath looks a little bit crazy. test in chrome javascript console with $x("..xpahtstring..") in the open window
    const item = await this._driver.findElement(By.xpath("//select[@name='mailComment']/../div/div/ul/li/a/span[text()='" + language + "']"));
    await this._safeClick(item);
    // click again to hide the pop up
    await this._safeClick(toggleButton);
  }

  async toggleBlogLanguageStatusChange(language) {
    await this.assertPage();
    const toggleButton = await this._driver.findElement(By.css("button[data-id='mailBlogLanguageStatusChange']"));
    await this._safeClick(toggleButton);
    // xpath looks a little bit crazy. test in chrome javascript console with $x("..xpahtstring..") in the open window
    const item = await this._driver.findElement(By.xpath("//select[@name='mailBlogLanguageStatusChange']/../div/div/ul/li/a/span[text()='" + language + "']"));
    await this._safeClick(item);
    // click again to hide popup
    await this._safeClick(toggleButton);
  }

  // address waiting for its confirmation: "resend" or "delete email"
  async clickWaitingMail(label) {
    await this.assertPage();
    await this._tapAndWaitForNavigation(await this._driver.findElement(By.xpath(`//button[text()='${label}']`)));
  }

  async clickSave() {
    await this.assertPage();
    const saveButton = await this._driver.findElement(By.id("save"));
    await this._safeClick(saveButton);
    await this._waitUntilStale(saveButton);
    await this._waitForNewPage();
  }

  // text of the hint "On OpenStreetMap your name is now …", null without hint
  async getOsmNameChangedHint() {
    await this.assertPage();
    const hints = await this._driver.findElements(By.id("osmNameChanged"));
    if (hints.length === 0) return null;
    return hints[0].getText();
  }

  // confirm and press "Switch to <new name>", wait for the new user's page
  async switchToOsmName() {
    await this.assertPage();
    await this._safeClick(await this._driver.findElement(By.id("confirmOsmNameSwitch")));
    await this._clickAndWaitForNavigation(await this._driver.findElement(By.id("switchOsmName")));
  }

  async getUserName() {
    await this.assertPage();
    // guest profile: the name is shown as text (user_guest.pug)
    const guestName = await this._driver.findElements(By.id("guestOSMUser"));
    if (guestName.length > 0) return guestName[0].getText();
    const ele = await this._driver.findElement(By.xpath("//h1[1]"));
    const text = await ele.getText();
    return text.substring(16, 99);
  }
}

export default UserPage;
