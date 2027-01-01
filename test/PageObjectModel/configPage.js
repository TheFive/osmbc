import { By, until } from "selenium-webdriver";
import util from "../../util/util.js";

import Page from "./page.js";

// Edit page of one admin configuration, /config/:name
export default class ConfigPage extends Page {
  // the form can be longer than the window, and the fixed navbar covers
  // the top of it
  async _click(element) {
    await this._driver.executeScript("arguments[0].scrollIntoView({ block: 'center', behavior: 'instant' });", element);
    await element.click();
  }

  async open(name) {
    await this._driver.get(util.osmbcLink("/config/" + name));
    await this.assertPage();
  }

  async getYaml() {
    return await (await this._driver.findElement(By.id("yaml"))).getAttribute("value");
  }

  async setYaml(text) {
    const field = await this._driver.findElement(By.id("yaml"));
    if (!(await field.isDisplayed())) await this.clickYamlTab();
    await field.clear();
    await field.sendKeys(text);
  }

  async clickOK() {
    await this._click(await this._driver.findElement(By.css("input[name='OK']")));
    await this.waitForPageReload();
    await this.assertPage();
  }

  async getErrors() {
    const items = await this._driver.findElements(By.css("#configErrors li"));
    return await Promise.all(items.map((item) => item.getText()));
  }

  async getWarnings() {
    const items = await this._driver.findElements(By.css("#configWarnings li"));
    return await Promise.all(items.map((item) => item.getText()));
  }

  async isFormTabActive() {
    const buttons = await this._driver.findElements(By.css("#tabFormButton.active"));
    return buttons.length > 0;
  }

  async clickYamlTab() {
    await this._click(await this._driver.findElement(By.id("tabYamlButton")));
    await this._driver.wait(until.elementIsVisible(await this._driver.findElement(By.id("yaml"))), 2000);
  }

  async _formRows() {
    return await this._driver.findElements(By.css("#configFormRoot tbody tr"));
  }

  async getFormHeaders() {
    const heads = await this._driver.findElements(By.css("#configFormRoot thead th"));
    return await Promise.all(heads.map(async (h) => {
      const label = await h.findElements(By.css("span"));
      return label.length > 0 ? await label[0].getText() : "";
    }));
  }

  async countFormRows() {
    return (await this._formRows()).length;
  }

  async _formField(row, column) {
    const rows = await this._formRows();
    const cells = await rows[row].findElements(By.css("td"));
    return await cells[column].findElement(By.css("input,select,textarea,strong"));
  }

  // text of the input (or the checkbox state) in row / column, 0-based
  async getFormValue(row, column) {
    const field = await this._formField(row, column);
    if (await field.getAttribute("type") === "checkbox") return await field.isSelected();
    if (await field.getTagName() === "strong") return await field.getText();
    return await field.getAttribute("value");
  }

  async isFormFieldVisible(row, column) {
    return await (await this._formField(row, column)).isDisplayed();
  }

  async setFormValue(row, column, value) {
    const field = await this._formField(row, column);
    if (await field.getAttribute("type") === "checkbox") {
      if (await field.isSelected() !== value) await this._click(field);
      return;
    }
    if (await field.getTagName() === "select") {
      await this._click(await field.findElement(By.css(`option[value='${value}']`)));
      return;
    }
    await field.clear();
    await field.sendKeys(value);
  }

  async clickFormRowButton(row, title) {
    const rows = await this._formRows();
    await this._click(await rows[row].findElement(By.css(`button[title='${title}']`)));
  }

  async clickAddEntry() {
    await this._click(await this._driver.findElement(By.css("#configFormRoot .configEditorAdd")));
  }

  // save the form, waits for the reload unless the browser check stops it
  async clickSave(options) {
    await this._click(await this._driver.findElement(By.id("configFormOK")));
    if (options && options.expectBlocked) return;
    await this.waitForPageReload();
    await this.assertPage();
  }

  async getFormProblems() {
    const items = await this._driver.findElements(By.css("#configFormProblems li"));
    return await Promise.all(items.map((item) => item.getText()));
  }

  async clickLoadDefault() {
    await this._click(await this._driver.findElement(By.id("loadDefault")));
    await this._driver.wait(until.alertIsPresent(), 2000);
    await (await this._driver.switchTo().alert()).accept();
  }

  async getPreviewTable() {
    return await (await this._driver.findElement(By.css("table#resulttable"))).getText();
  }
}
