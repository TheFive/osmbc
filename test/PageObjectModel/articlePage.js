import util from "../../util/util.js";

import { By, Key, until } from "selenium-webdriver";


import StandardPage from "./standardPage.js";

class ArticlePage extends StandardPage {
  // eslint-disable-next-line no-useless-constructor
  constructor(driver) {
    super(driver);
  }

  async assertPage() {
    await super.assertPage();
    await this._assertUrlStartsWith(util.osmbcLink("/article"));
  }

  async selectCategory(category) {
    await this.assertPage();
    await (await this._driver.findElement(By.id("categoryEN"))).click();
    await (await this._driver.findElement(By.css(`option[value='${category}']`))).click();
  }

  // marks of the edit form (showModified in article_view.js)
  async isFieldMarkedChanged(fieldId) {
    const classes = await this._driver.findElement(By.id(fieldId)).getAttribute("class");
    return classes.split(" ").includes("osmbc-field-modified");
  }

  async isCategoryMarkedMissing() {
    const classes = await this._driver.findElement(By.id("categoryEN")).getAttribute("class");
    return classes.split(" ").includes("osmbc-field-no-category");
  }

  // background colour as the browser computes it, e.g. "rgba(255, 255, 204, 1)"
  async getFieldColour(fieldId) {
    return this._driver.findElement(By.id(fieldId)).getCssValue("background-color");
  }

  async isSaveEnabled() {
    return this._driver.findElement(By.id("saveButton")).isEnabled();
  }

  async isMarkdownShownMonospace(lang) {
    const font = await this._driver.findElement(By.id("markdown" + lang)).getCssValue("font-family");
    return font === "monospace";
  }

  // unpublish reason (shown for --unpublished-- and the Trash blog)
  async isUnpublishReasonShown() {
    return this._driver.findElement(By.id("unpublishReason")).isDisplayed();
  }

  async selectUnpublishReason(reason, reference) {
    await this.assertPage();
    const select = await this._driver.findElement(By.id("unpublishReason"));
    await this.tap(select);
    await (await select.findElement(By.css(`option[value='${reason}']`))).click();
    const ref = await this._driver.findElement(By.id("unpublishReference"));
    await this.tap(ref);
    await ref.sendKeys(reference);
  }

  // vertical gap in px from the category field down to the unpublish
  // reason field (negative: the reason sits above the category)
  async getUnpublishReasonGapToCategory() {
    return this._driver.executeScript(`
      const category = document.getElementById("categoryEN").getBoundingClientRect();
      const reason = document.getElementById("unpublishReason").getBoundingClientRect();
      return Math.round(reason.top - category.bottom);`);
  }

  // true when the save was stopped because the unpublish reason is missing:
  // the field is marked and its hint is visible
  async isUnpublishReasonMarkedMissing() {
    const select = await this._driver.findElement(By.id("unpublishReason"));
    const marked = (await select.getAttribute("class")).split(" ").includes("is-invalid");
    return marked && await this._driver.findElement(By.id("unpublishReasonMissing")).isDisplayed();
  }

  // Save button (desktop) for a save the page itself stops (e.g. missing
  // unpublish reason): no navigation to wait for
  async clickSaveStaysOnPage() {
    await this.assertPage();
    await this.tap(await this._driver.findElement(By.css("button#saveButton")));
  }

  async getCommentInput() {
    return this._driver.findElement(By.css("textarea#comment")).getAttribute("value");
  }

  async fillTitleInput(text) {
    await this.assertPage();
    const ele =  await this._driver.findElement(By.id("title"));
    const ctrlA = await this.getCtrlA();
    await (ele).sendKeys(ctrlA);
    await (ele).sendKeys(text);
  }

  async fillCommentInput(text) {
    await this.assertPage();
    const ele = await this._driver.findElement(By.css("textarea#comment"));
    await (ele).sendKeys(await this.getCtrlA());
    await (ele).sendKeys(text);
  }

  // opens the edit form of an own comment (the comment area is redrawn)
  async openEditComment(number) {
    await this.assertPage();
    const button = await this._driver.findElement(By.css("#EditComment" + number));
    await this.tap(button);
    await this._waitUntilStale(button, "comment area not redrawn");
  }

  async typeCommentText(text) {
    await this.assertPage();
    const field = await this._driver.findElement(By.id("comment"));
    await this.tap(field);
    await field.sendKeys(text);
  }

  async editComment(number, text) {
    await this.assertPage();
    let ele = await this._driver.findElement(By.css("#EditComment" + number));
    await ele.click();
    ele = await this._driver.findElement(By.css("#editComment"));
    await (ele).sendKeys(await this.getCtrlA());
    await (ele).sendKeys(text);
    const button = await this._driver.findElement(By.xpath("//button[text()='Update']"));
    await this.scrollIntoView(button);

    await button.click();
    await this._waitUntilStale(ele);
    await this._waitForNewPage();
  }


  async fillMarkdownInput(lang, text) {
    await this.assertPage();
    const ele =  await this._driver.findElement(By.id("markdown" + lang));
    await (ele).sendKeys(await this.getCtrlA());
    await (ele).sendKeys(text);
  }

  async fillCollectionInput(text) {
    await this.assertPage();
    const ele =  await this._driver.findElement(By.id("collection"));
    await (ele).sendKeys(await this.getCtrlA());
    await (ele).sendKeys(text);
    await (ele).sendKeys(Key.TAB);
  }

  async getMarkdownInput(lang) {
    const ele =  await this._driver.findElement(By.id("markdown" + lang));
    const text = await ele.getAttribute("value");
    return text;
  }

  async getMarkdownInputHeight(lang) {
    const ele = await this._driver.findElement(By.id("markdown" + lang));
    const rect = await ele.getRect();
    return rect.height;
  }

  // Navbar "Translate" menu, entry "Translate <from>-><to>" of the given
  // service (only listed for the services in the user's translationServices).
  async translateWithMenu(fromLang, toLang, service) {
    await this.assertPage();
    await (await this._driver.findElement(By.id("articleTranslateMenu"))).click();
    const entry = await this._driver.findElement(By.xpath(
      `//ul[@id='articleTranslationDropdown']//li[normalize-space(text())='Use ${service}:']` +
      `//a[contains(concat(' ', normalize-space(@class), ' '), ' translate${fromLang}${toLang} ')]`
    ));
    await this._driver.wait(until.elementIsVisible(entry), 2000);
    await entry.click();
  }

  async waitMarkdownInputToBe(lang, text) {
    const ele =  await this._driver.findElement(By.id("markdown" + lang));
    // Sample for a fluent wait with selenium
    await this._driver.wait(async function() {
      const textFromField = await ele.getAttribute("value").catch(() => null);
      return textFromField === text;
    }, 10000, 500);
  }



  async clickSave() {
    await this.assertPage();
    const saveButton = await this._driver.findElement(By.css("button#saveButton"));
    await this._clickAndWaitForNavigation(saveButton);
  }

  async clickNoTranslationButton() {
    await this.assertPage();
    const noTranslationButton = await this._driver.findElement(By.css("button#noTranslationButton"));
    await this._clickAndWaitForNavigation(noTranslationButton);
  }

  async clickAddComment() {
    await this.assertPage();

    const addCommentButton = await this._driver.findElement(By.css("button[name='AddComment']"));
    // Scroll the comment section into view to ensure the button is clickable
    await this.scrollIntoView(addCommentButton);
    await this._waitForBootstrapOverlaysToDisappear();
    await this._clickAndWaitForNavigation(addCommentButton);
  }

  async selectAndPasteTextInMarkdown(lang, from, to, text) {
    this.assertPage();
    const ele = await this._driver.findElement(By.css(`#markdown${lang}`));
    await this.selectTextInField(ele, from, to);
    await (ele).sendKeys(text);
    await (ele).sendKeys(Key.TAB);
    await (this._driver.wait(until.elementIsEnabled(ele)));
  }

  async getValueFromLinkArea(link) {
    this.assertPage();
    const ele = await this._driver.findElement(By.css(`div#linkArea a.badge[href='${link}']`));
    const value = await ele.getText();
    const cssClass = await ele.getAttribute("class");
    const hasWarningClass = /(?:^|\s)(?:badge-danger|text-bg-danger)(?:\s|$)/.test(cssClass || "");
    return { text: value, warning: hasWarningClass };
  }

  // how the link check marks a link in the preview: "broken", "uncheckable" or "none"
  async getPreviewLinkMark(lang, link) {
    await this.waitForLinkCheck();
    const cssClass = await (await this._driver.findElement(By.css(`#preview${lang} a[href='${link}']`))).getAttribute("class");
    if (/osmbc-nonexist/.test(cssClass)) return "broken";
    if (/osmbc-link-uncheckable/.test(cssClass)) return "uncheckable";
    return "none";
  }

  // Small screens (mobile mode): one language, the second one on demand,
  // Save in the bar at the bottom, insert buttons at the collection links.

  // type at the end of the text, keeping what is there
  async appendMarkdownInput(lang, text) {
    await this.assertPage();
    await this._driver.findElement(By.id("markdown" + lang)).sendKeys(text);
  }

  // append text with the phone keyboard (suggestion, long press paste),
  // without key events; field: "markdownDE", "collection", "title" ...
  async appendWithPhoneKeyboard(field, text) {
    await this.assertPage();
    await this._insertTextLikePhoneKeyboard(await this._driver.findElement(By.id(field)), text);
  }

  async getPreviewText(lang) {
    return this._driver.findElement(By.id("preview" + lang)).getText();
  }

  async getCollectionLinksText() {
    return this._driver.findElement(By.id("linkArea")).getText();
  }

  async isMarkdownShown(lang) {
    return this._driver.findElement(By.id("markdown" + lang)).isDisplayed();
  }

  async getToggleSecondLanguageText() {
    return this._driver.findElement(By.id("toggleSecondLang")).getText();
  }

  async clickToggleSecondLanguage() {
    await this.assertPage();
    await this.tap(await this._driver.findElement(By.id("toggleSecondLang")));
  }

  async isTranslateToSecondLanguageShown() {
    return this._driver.findElement(By.id("translateToSecondLang")).isDisplayed();
  }

  async clickTranslateToSecondLanguage() {
    await this.assertPage();
    await this.tap(await this._driver.findElement(By.id("translateToSecondLang")));
  }

  async clickSaveBar() {
    await this.assertPage();
    await this.tap(await this._driver.findElement(By.id("saveButtonBar")));
  }

  async isSaveBarShown() {
    return this._driver.findElement(By.id("saveButtonBar")).isDisplayed();
  }

  // the first collection link's "+ Link" / "+ translated" button
  async clickInsertLink() {
    await this.assertPage();
    await this.tap(await this._driver.findElement(By.css("#linkArea button.insertLink")));
  }

  async clickInsertTranslatedLink() {
    await this.assertPage();
    await this.tap(await this._driver.findElement(By.css("#linkArea button.insertTranslatedLink")));
  }

  async isInsertLinkShown() {
    return this._driver.findElement(By.css("#linkArea button.insertLink")).isDisplayed();
  }

  // First Draft: shown buttons at the empty text field (small screens)
  async getFirstDraftButtons() {
    const result = [];
    for (const b of await this._driver.findElements(By.css("button.firstDraftItem"))) {
      if (await b.isDisplayed()) result.push((await b.getAttribute("data-lang")) + " " + (await b.getAttribute("data-url")));
    }
    return result;
  }

  async isFirstDraftMenuShown() {
    return (await this._driver.findElements(By.id("articleFirstDraftMenu"))).length > 0;
  }

  async tapFirstDraft(lang) {
    await this.assertPage();
    const button = await this._driver.findElement(By.css(`button.firstDraftItem[data-lang='${lang}']`));
    await this.tap(button);
    await this._driver.wait(async () => (await button.findElements(By.css(".firstDraftDone:not(.d-none), .firstDraftError:not(.d-none)"))).length > 0, 5000, "First Draft did not finish");
  }

  async getMarkdown(lang) {
    return this._driver.findElement(By.id("markdown" + lang)).getAttribute("value");
  }

  async isLanguageFlagsShown() {
    return this._driver.findElement(By.id("languageFlags")).isDisplayed();
  }

  // comment area: shown text and tooltip of every comment time, in order
  async getCommentTimes() {
    await this.assertPage();
    const times = await this._driver.findElements(By.css("#commentArea time[data-comment-time]"));
    const result = [];
    for (const time of times) {
      result.push({ text: await time.getText(), title: await time.getAttribute("title") });
    }
    return result;
  }

  // comment area: number of comments marked unread (envelope)
  async countUnreadComments() {
    return (await this._driver.findElements(By.css("#commentArea button[aria-label='Mark as read']"))).length;
  }

  async clickMarkFirstUnreadCommentRead() {
    await this.assertPage();
    const envelope = await this._driver.findElement(By.css("#commentArea button[aria-label='Mark as read']"));
    await this.tap(envelope);
    await this._waitUntilStale(envelope, "comment area not redrawn");
  }

  async tapAddComment(text) {
    await this.assertPage();
    const field = await this._driver.findElement(By.id("comment"));
    await this.tap(field);
    await field.sendKeys(text);
    const button = await this._driver.findElement(By.css("button[name='AddComment']"));
    await this.tap(button);
    await this._waitUntilStale(button, "comment area not redrawn");
  }

  // the n-th vote button next to the article's form (0 = first)
  async clickTopVote(n) {
    await this.assertPage();
    const buttons = await this._driver.findElements(By.css("#voteButtons button"));
    await this.tap(buttons[n]);
  }

  // the "⋯" menu of the first collection link (mobile mode): its entries
  async openLinkMenu() {
    await this.assertPage();
    await this.tap(await this._driver.findElement(By.css("#linkArea [data-bs-toggle='dropdown']")));
    const entries = await this._driver.findElements(By.css("#linkArea .dropdown-menu.show .dropdown-item"));
    return Promise.all(entries.map(e => e.getText()));
  }

  // select text in a markdown field, or place the cursor (no "to");
  // from = "end" puts the cursor after the text
  async setMarkdownSelection(lang, from, to) {
    await this._driver.executeScript(`
      const f = document.getElementById("markdown" + arguments[0]);
      const from = (arguments[1] === "end") ? f.value.length : arguments[1];
      f.focus();
      f.setSelectionRange(from, arguments[2] ?? from);`, lang, from, to);
  }

  async getWarningMessage(lang) {
    const ele =  await this._driver.findElement(By.id("text" + lang));
    const text = await ele.getAttribute("innerHTML");
    return text;
  }
}

export default ArticlePage;
