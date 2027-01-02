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

  // Previous / Next through the articles of the issue; null if not shown
  async getArticlePosition() {
    const found = await this._driver.findElements(By.id("articlePosition"));
    if (found.length === 0) return null;
    // the blog link is a flex box on phones: getText adds a line break
    return (await found[0].getText()).replace(/\n/g, "");
  }

  async clickNextArticle() {
    await this.assertPage();
    await this._tapAndWaitForNavigation(await this._driver.findElement(By.id("nextArticle")));
  }

  async clickPreviousArticle() {
    await this.assertPage();
    await this._tapAndWaitForNavigation(await this._driver.findElement(By.id("previousArticle")));
  }

  // the blog name between Previous and Next
  async clickBlogLink() {
    await this.assertPage();
    await this._tapAndWaitForNavigation(await this._driver.findElement(By.id("articleBlog")));
  }

  // Previous, position and Next side by side, not wrapped
  async isNavigationOnOneLine() {
    return this._driver.executeScript(`
      const middle = ["previousArticle", "articlePosition", "nextArticle"].map(function (id) {
        const r = document.getElementById(id).getBoundingClientRect();
        return r.top + r.height / 2;
      });
      return Math.max(...middle) - Math.min(...middle) < 5;`);
  }

  async isNextArticleActive() {
    return (await this._driver.findElement(By.id("nextArticle")).getTagName()) === "a";
  }

  async getTitleInput() {
    return this._driver.findElement(By.id("title")).getAttribute("value");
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

  // "no translation to rest" (hidden with visibility while something is unsaved)
  async isNoTranslationButtonShown() {
    return this._driver.findElement(By.id("noTranslationButton")).isDisplayed();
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
    const entry = await this._translateMenuEntry(fromLang, toLang, service, "translate");
    await this._driver.wait(until.elementIsVisible(entry), 2000);
    await entry.click();
  }

  // entry of the Translate menu below "Use <service>:"; kind "translate"
  // is the clickable entry, "translateDone" its done mark
  async _translateMenuEntry(fromLang, toLang, service, kind) {
    return this._driver.findElement(By.xpath(
      `//ul[@id='articleTranslationDropdown']//li[normalize-space(text())='Use ${service}:']` +
      `//a[contains(concat(' ', normalize-space(@class), ' '), ' ${kind}${fromLang}${toLang} ')]`
    ));
  }

  // State of the menu entry "Translate <from>-><to>" of `service` after a
  // click: the entry is replaced by a done mark.
  async getTranslateMenuState(fromLang, toLang, service) {
    const shown = async (kind) => {
      const entry = await this._translateMenuEntry(fromLang, toLang, service, kind);
      return !(await entry.getAttribute("class")).split(" ").includes("d-none");
    };
    return { entryShown: await shown("translate"), doneShown: await shown("translateDone") };
  }

  // A control of this language pair (menu entry, phone button): its label,
  // and whether it can be clicked
  async getTranslateControl(fromLang, toLang) {
    return this._driver.executeScript(`
      const control = document.querySelector(".translate" + arguments[0] + arguments[1]);
      const label = [...control.children].find((part) => !part.classList.contains("d-none"));
      return { label: label.textContent.trim(), active: !control.classList.contains("disabled") };`, fromLang, toLang);
  }

  // phones: "Translate from XX" above the empty text field
  async clickTranslateFrom(fromLang, toLang) {
    await this.tap(await this._driver.findElement(By.css(`button.translate${fromLang}${toLang}`)));
  }

  // the reason shown at the text field of `lang`
  async waitForTranslationError(lang) {
    const message = await this._driver.findElement(By.id("translateError" + lang));
    await this._driver.wait(until.elementIsVisible(message), 5000);
    return (await message.getText()).replace(/\s+/g, " ");
  }

  async isTranslationErrorShown(lang) {
    return this._driver.findElement(By.id("translateError" + lang)).isDisplayed();
  }

  // Runs the page script's own URL test (isURL in article_view.js).
  async isURLForPageScript(text) {
    return this._driver.executeScript("return isURL(arguments[0]);", text);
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

  // "last Version": back to the article as it is stored
  async clickLastVersion() {
    await this.assertPage();
    await this._clickAndWaitForNavigation(await this._driver.findElement(By.id("cancelButton")));
  }

  async clickGenerateCalendar(lang) {
    await this.tap(await this._driver.findElement(By.css(`[data-calendar-lang="${lang}"]`)));
  }

  // clicks "WORTLIGA Analyse" and returns the text it would send to the
  // other site; the form is not sent
  async clickTextAnalysis() {
    await this._driver.executeScript(`
      document.getElementById("textanalyseform").submit = function() {
        window.sentToAnalysis = document.getElementById("textanalysefield").value;
      };`);
    await this.tap(await this._driver.findElement(By.css("[data-text-analysis]")));
    return this._driver.executeScript("return window.sentToAnalysis;");
  }

  // a click on a flag copies it; returns the message
  async clickFlag(id) {
    await this.tap(await this._driver.findElement(By.css(`#languageFlags img[id="${id}"]`)));
    const alert = await this._driver.wait(until.alertIsPresent(), 5000);
    const text = await alert.getText();
    await alert.accept();
    return text;
  }

  // the text a flag carries when it is dragged
  async getDraggedFlagText(id) {
    return this._driver.executeScript(`
      const transfer = new DataTransfer();
      document.getElementById(arguments[0]).dispatchEvent(new DragEvent("dragstart", { dataTransfer: transfer, bubbles: true }));
      return transfer.getData("text");`, id);
  }

  async getTranslationServicesLink() {
    const link = await this._driver.findElement(By.xpath("//a[text()='Configure your Translation services']"));
    return link.getAttribute("href");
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
    await this.assertPage();
    const ele = await this._driver.findElement(By.css(`#markdown${lang}`));
    await this.selectTextInField(ele, from, to);
    await (ele).sendKeys(text);
    await (ele).sendKeys(Key.TAB);
    await (this._driver.wait(until.elementIsEnabled(ele)));
  }

  async getValueFromLinkArea(link) {
    await this.assertPage();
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

  // type at the end of the text, keeping what is there; the field is
  // scrolled to the middle of the screen first, as a user would
  async appendMarkdownInput(lang, text) {
    await this.assertPage();
    const field = await this._driver.findElement(By.id("markdown" + lang));
    await this._driver.executeScript("arguments[0].scrollIntoView({ block: 'center', behavior: 'instant' });", field);
    await field.sendKeys(text);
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

  // the pictures in the preview: their addresses, and whether one of them
  // has more attributes than that
  async getPreviewImages(lang) {
    const images = await this._driver.findElements(By.css(`#preview${lang} img`));
    return Promise.all(images.map(async (image) => ({
      src: await image.getAttribute("src"),
      attributes: await this._driver.executeScript("return arguments[0].getAttributeNames();", image)
    })));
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

  // double click on Save (desktop) or Save in the bar (phone); returns with
  // the next page loaded
  async doubleClickSave(buttonId = "saveButton") {
    const button = await this._driver.findElement(By.id(buttonId));
    await this._driver.executeScript(`const button = arguments[0];
      button.click();
      setTimeout(() => button.click(), 60);`, button);
    await this._waitUntilStale(button, "Save did not lead to a new page");
    await this._waitForNewPage();
  }

  // Save in the bar at the bottom of a phone screen. Returns when the saved
  // article is shown again. No scrolling first: the bar is fixed at the
  // bottom, so the click also fails if the bar is covered or off screen.
  async clickSaveBar() {
    await this.assertPage();
    await this._clickAndWaitForNavigation(await this._driver.findElement(By.id("saveButtonBar")));
  }

  // Save in the bar for a save the page itself stops (e.g. missing
  // unpublish reason): no navigation to wait for
  async clickSaveBarStaysOnPage() {
    await this.assertPage();
    await this._driver.findElement(By.id("saveButtonBar")).click();
  }

  async isSaveBarShown() {
    return this._driver.findElement(By.id("saveButtonBar")).isDisplayed();
  }

  // true if the save bar is shown and sits at the very bottom of the screen
  async isSaveBarAtBottomOfScreen() {
    return this._driver.executeScript(`
      const bar = document.querySelector(".osmbc-save-bar").getBoundingClientRect();
      return bar.height > 0 && Math.abs(bar.bottom - window.innerHeight) < 2;`);
  }

  // phones: blog, category and predecessor as text, line by line;
  // null when the page shows the fields instead
  async getPlacementText() {
    const summary = await this._driver.findElements(By.id("placementSummary"));
    if (summary.length === 0 || !(await summary[0].isDisplayed())) return null;
    return (await summary[0].getText()).split("\n");
  }

  async arePlacementFieldsShown() {
    return this._driver.findElement(By.id("categoryEN")).isDisplayed();
  }

  async canEditPlacement() {
    return (await this._driver.findElements(By.id("editPlacement"))).length > 0;
  }

  // the blog name in that text, a link in special blogs
  async clickPlacementBlog() {
    await this._tapAndWaitForNavigation(await this._driver.findElement(By.id("placementBlog")));
  }

  // the pencil next to the text
  async clickEditPlacement() {
    await this.tap(await this._driver.findElement(By.id("editPlacement")));
  }

  // Everything to type in or tap from the blog down to the collection, for
  // tapTargetsTooSmall / tapTargetsTooClose
  getFormControlSelector() {
    return "#editPlacement, #placementBlog, #blog, #categoryEN, #predecessorId, #voteButtons button, #duplicateWarning a, #saveButton, #cancelButton, #title, #collection";
  }

  // the hint above the form, null without it
  async getDuplicateWarning() {
    const warning = await this._driver.findElements(By.id("duplicateWarning"));
    return warning.length === 0 ? null : (await warning[0].getText()).replace(/\s+/g, " ").trim();
  }

  // the link in that hint, jumps to the list at the end of the page
  async clickDuplicateWarning() {
    await this.tap(await this._driver.findElement(By.css("#duplicateWarning a")));
  }

  // the heading of the list is on the screen, not covered by the menu bar
  async waitForDuplicateListInView() {
    await this._driver.wait(() => this._driver.executeScript(`
      const box = document.querySelector("#doublettes h2").getBoundingClientRect();
      const top = document.elementFromPoint(box.left + 5, box.top + 2);
      return box.top >= 0 && box.bottom <= innerHeight && !!top && !!top.closest("#doublettes");`), 5000, "list of duplicates not in view");
  }

  // the description of the picked category, as the editor reads it
  async getCategoryHint() {
    return this._driver.findElement(By.id("categoryDisplay")).getText();
  }

  // height of the row with the category description, margin included
  async getCategoryHintHeight() {
    return this._driver.executeScript(`
      const row = document.getElementById("categoryDisplay").closest(".row");
      return row.getBoundingClientRect().height + parseFloat(getComputedStyle(row).marginBottom);`);
  }

  // the Save button at the top of the form (desktop)
  async isTopSaveShown() {
    return this._driver.findElement(By.id("saveButton")).isDisplayed();
  }

  // What the browser does when text is dropped into a markdown field: the
  // field holds `textBefore` with the cursor at its start, the drop event
  // fires, then the browser puts in the dropped text (`textAfterDrop`) and
  // moves the cursor to its end. Returns when the page script has handled
  // the drop: it always ends with a change event on the field.
  async dropIntoMarkdown(lang, textBefore, textAfterDrop) {
    await this.assertPage();
    await this._driver.executeAsyncScript(`
      const [lang, textBefore, textAfterDrop, done] = arguments;
      const f = document.getElementById("markdown" + lang);
      f.value = textBefore;
      f.setSelectionRange(0, 0);
      $(f).one("change", () => done());
      f.dispatchEvent(new Event("drop"));
      f.value = textAfterDrop;
      f.setSelectionRange(f.value.length, f.value.length);`, lang, textBefore, textAfterDrop);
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

  // badge at the text field after First Draft: "Draft by <model>"
  async getDraftModel(lang) {
    return this._driver.findElement(By.id("markdown" + lang + "_draftModel")).getText();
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
  // Returns when the vote is stored: the page redraws the vote buttons
  // only after the server answered.
  async clickTopVote(n) {
    await this.assertPage();
    const buttons = await this._driver.findElements(By.css("#voteButtons button"));
    await this.tap(buttons[n]);
    await this._waitUntilStale(buttons[n], "vote buttons not redrawn");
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
