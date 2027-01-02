"use strict;";

import { By, Select, until, error as webdriverError } from "selenium-webdriver";
import util from "../../util/util.js";
import StandardPage from "./standardPage.js";
import should from "should";


const osmbcLink = util.osmbcLink;



class BlogPage extends StandardPage {
  // eslint-disable-next-line no-useless-constructor
  constructor(driver) {
    super(driver);
  }

  async #findVisibleElement(selector) {
    const elements = await this._driver.findElements(By.css(selector));
    for (const element of elements) {
      try {
        if (await element.isDisplayed()) return element;
      } catch (e) {
        // ignore stale/non-interactable candidates while searching
      }
    }
    if (elements.length > 0) return elements[0];
    throw new Error(`No element found for selector: ${selector}`);
  }

  // how the link check marks the link in the article texts: "broken",
  // "uncheckable" or "none", one entry per shown text
  async getTextLinkMarks(url) {
    await this.waitForLinkCheck();
    const marks = [];
    for (const a of await this._driver.findElements(By.css(`.preview a[href='${url}']`))) {
      if (!(await a.isDisplayed())) continue;
      const cssClass = await a.getAttribute("class") || "";
      marks.push(/osmbc-nonexist/.test(cssClass) ? "broken" : /osmbc-link-uncheckable/.test(cssClass) ? "uncheckable" : "none");
    }
    return marks;
  }

  async assertPage() {
    await super.assertPage();
    await this._assertUrlStartsWith(osmbcLink("/blog"));
  }

  // Dialog "Translate Blog" (views/blog/blog_translate.pug). On phones the
  // entry is in the menu panel.
  async openTranslateDialog() {
    await this.assertPage();
    if (await this.isMobileMode()) await this._openMenuPanel();
    await this._driver.findElement(By.id("translateMenu")).click();
    // Bootstrap moves the focus into the dialog when the fade-in is over
    await this._driver.wait(() => this._driver.executeScript(
      "return document.getElementById('translateDialog').contains(document.activeElement) && !document.querySelector('.offcanvas.show');"
    ), 5000, "translate dialog did not open");
    await this.waitForBackgroundRequests();
  }

  // Text of one part of every row, read in one step: the page rebuilds a row
  // when its state changes.
  async #translateRowTexts(part) {
    return this._driver.executeScript(`
      return Object.fromEntries([...document.querySelectorAll("[data-translate-pair]")].map((row) =>
        [row.dataset.translatePair, row.querySelector("[" + arguments[0] + "]").innerText]));`, part);
  }

  // { "EN-DE": "2 to translate", ... } for the chosen source language
  async getTranslateStates() {
    return this.#translateRowTexts("data-translate-status");
  }

  // the note about closed languages, as the user sees it (hidden: "")
  async getTranslateLockedNote() {
    return (await this._driver.findElement(By.id("translateLocked"))).getText();
  }

  // source languages of the dialog, e.g. ["EN", "DE · failed"]
  async getTranslateSources() {
    const options = await this._driver.findElements(By.css("#translateFrom option"));
    return Promise.all(options.map((option) => option.getText()));
  }

  async chooseTranslateSource(lang) {
    await this._driver.findElement(By.css(`#translateFrom option[value="${lang}"]`)).click();
  }

  async clickTranslate(from, to) {
    await this.tap(await this._driver.findElement(By.css(`[data-translate-pair="${from}-${to}"] [data-translate-start]`)));
  }

  // result line of the last run, e.g. "Last: 2 translated · copy · TheFive · …"
  async getLastTranslation(from, to) {
    return (await this.#translateRowTexts("data-translate-last"))[from + "-" + to];
  }

  async waitForLastTranslation(from, to, text) {
    await this._driver.wait(async () => (await this.getLastTranslation(from, to))?.includes(text), 8000,
      `last run ${from}-${to} does not show "${text}"`);
  }

  // article title and reason of every failed text
  async getTranslationProblems(from, to) {
    const box = await this._driver.findElement(By.css(`[data-translate-pair="${from}-${to}"] [data-translate-problems]`));
    await this.tap(await box.findElement(By.css("summary")));
    return Promise.all((await box.findElements(By.css("li"))).map((item) => item.getText()));
  }

  // warning at the menu entry
  async hasTranslationProblemMark() {
    return (await this._driver.findElements(By.id("translateProblem"))).length > 0;
  }

  // closing reloads the page after a translation
  async closeTranslateDialogAndWaitForReload() {
    await this._tapAndWaitForNavigation(await this._driver.findElement(By.css("#translateDialog .modal-footer button")));
  }

  async clickEditBlogDetail() {
    await this.assertPage();
    const clickEditBlogDetail = await this._driver.findElement(By.id("editBlogDetail"));
    await this.scrollIntoView(clickEditBlogDetail);
    await this._waitForBootstrapOverlaysToDisappear();
    // await this._driver.wait(until.elementIsVisible(clickEditBlogDetail)); // Warte auf Sichtbarkeit
    // await this._driver.wait(until.elementIsEnabled(clickEditBlogDetail)); // Zusätzlich: Warte auf Aktivierung
    await this._clickAndWaitForNavigation(clickEditBlogDetail);
  }

  async clickReadyReview(blog, lang) {
    await this.assertPage();
    await this._clickAndWaitForNavigation(await this._driver.findElement(By.xpath(`//button[text()="Set ${blog}(${lang}) ready for review"]`)));
  }

  // Close and Did Export ask first
  async #acceptConfirmation() {
    await this._driver.wait(until.alertIsPresent(), 2000, "no confirmation asked");
    await (await this._driver.switchTo().alert()).accept();
  }

  async clickClose(blog, lang) {
    await this.assertPage();
    const closeLang = await this._driver.findElement(By.xpath(`//button[text()="Close ${blog}(${lang})"]`));
    await this.tap(closeLang);
    await this.#acceptConfirmation();
    await this._waitUntilStale(closeLang, "Close did not lead to a new page within 10s");
    await this._waitForNewPage();
  }

  // Close, but answer the confirmation with Cancel
  async clickCloseAndCancel(blog, lang) {
    await this.assertPage();
    await this.tap(await this._driver.findElement(By.xpath(`//button[text()="Close ${blog}(${lang})"]`)));
    await this._driver.wait(until.alertIsPresent(), 2000, "no confirmation asked");
    await (await this._driver.switchTo().alert()).dismiss();
  }

  async clickStartPersonalReview(lang) {
    await this.assertPage();
    const button = await this.#findVisibleElement(`button[id^='reviewButton${lang}']`);
    await this.scrollIntoView(button);
    await this._waitForBootstrapOverlaysToDisappear();
    // "Start Personal Review" submits a form: wait for the new page first,
    // the old one can already show textareas of earlier review comments
    await this._clickAndWaitForNavigation(button);
    await this.assertPage();
    await this._driver.wait(async () => {
      const field = await this.#findVisibleElement(`textarea[id^='reviewComment${lang}']`).catch(() => null);
      return !!field;
    }, 1500, `Review textarea not visible for ${lang}`);
  }

  async typeReviewText(lang, text) {
    await this.assertPage();
    const textarea = await this.#findVisibleElement(`textarea[id^='reviewComment${lang}']`);
    await this._driver.wait(until.elementIsVisible(textarea), 1500);
    await this.scrollIntoView(textarea);
    await textarea.sendKeys(text);
  }

  // texts of the list "Your frequent comments" (without its first entry)
  async getFrequentReviewComments(lang) {
    await this.assertPage();
    const options = await this._driver.findElements(By.css(`[data-review-suggestions='${lang}'] option:not([value=''])`));
    return Promise.all(options.map((option) => option.getText()));
  }

  // chooses a text of that list; returns the review text field afterwards
  async chooseFrequentReviewComment(lang, text) {
    await this.assertPage();
    const list = await this._driver.findElement(By.css(`[data-review-suggestions='${lang}']`));
    await this.scrollIntoView(list);
    await new Select(list).selectByVisibleText(text);
    return (await this._driver.findElement(By.id("reviewComment" + lang))).getAttribute("value");
  }

  async isReviewButtonEnabled(lang) {
    await this.assertPage();
    return (await this._driver.findElement(By.id("reviewButton" + lang))).isEnabled();
  }

  async #clickACheckbox(checkboxName) {
    await this.assertPage();

    await this._driver.wait(until.elementLocated(By.css(checkboxName)), 5000);

    for (let attempt = 0; attempt < 2; attempt++) {
      const checkbox = await this._driver.findElement(By.css(checkboxName));
      await this.scrollIntoView(checkbox);
      await this._waitForBootstrapOverlaysToDisappear();

      try {
        await checkbox.click();
        // the checkbox stores the user config and reloads the page
        await this.waitForPageReload();
        return;
      } catch (e) {
        if (!(e instanceof webdriverError.ElementClickInterceptedError) || attempt === 1) {
          throw e;
        }
        await this._driver.sleep(150);
      }
    }
  }

  async clickStoreReviewText(lang) {
    await this.assertPage();
    const buttonSelector = `button[id^='reviewButton${lang}']`;

    // reviewButton<lang> is type="submit" inside a plain <form method="post">
    // (see views/blog/blogheader.pug) - this is a real full-page navigation,
    // not an AJAX update. Polling the live DOM for a post-submit content
    // change (as this used to) races the navigation itself: the old DOM can
    // report "gone" while the browser is still mid-navigation, well before
    // the new page has actually loaded - exactly the kind of gap that made
    // the immediately-following page-source comparison in uc.blog.test.js
    // flaky. Wait for staleness of the button instead, the same pattern
    // already used for every other form-submit action in this file.
    const submitButton = await this.#findVisibleElement(buttonSelector);
    await this._tapAndWaitForNavigation(submitButton);
    await this.assertPage();
  }

  async clickDidExport(lang) {
    await this.assertPage();
    const button = await this._driver.findElement(By.xpath(`//button[text()="Did Export (${lang})"]`));
    await this.tap(button);
    await this.#acceptConfirmation();
    await this._waitUntilStale(button, "Did Export did not lead to a new page within 10s");
    await this._waitForNewPage();
  }

  // Small screens (mobile mode)

  // tap the article text: opens its inline editor
  // column: "" (overview, review), "l" or "r" (full view)
  async openInlineEditor(articleId, column = "") {
    await this.assertPage();
    await this.tap(await this._driver.findElement(By.css(`[data-inline-editor='${column}div${articleId}']`)));
  }

  async typeInlineText(articleId, ...keys) {
    await this.typeInlineTextInColumn(articleId, "", ...keys);
  }

  async typeInlineTextInColumn(articleId, column, ...keys) {
    await (await this._driver.findElement(By.id(column + "markdown" + articleId))).sendKeys(...keys);
  }

  async tapInlineCancel(articleId, column = "") {
    await this.tap(await this._driver.findElement(By.id(column + "inlineCancel" + articleId)));
  }

  async tapInlineSave(articleId, column = "") {
    await this.tap(await this._driver.findElement(By.id(column + "inlineSave" + articleId)));
  }

  // how the inline editor shows its state: text of the badge (null = none
  // shown), and whether the field is coloured as changed.
  // column: "" (overview, review), "l" or "r" (full view)
  async getInlineState(articleId, column = "") {
    const badges = await this._driver.findElements(By.id(column + "saveStatus" + articleId));
    const badge = badges.length > 0 && await badges[0].isDisplayed() ? await badges[0].getText() : null;
    const field = await this._driver.findElement(By.id(column + "markdown" + articleId));
    const classes = (await field.getAttribute("class")).split(" ");
    return { badge, coloured: classes.includes("osmbc-field-modified") };
  }

  // distance of the article text from the navbar's lower edge, and its flash
  // ("saved", "cancelled" or null)
  // (measured after the navbar has slid in or out, 0.2 s)
  async getArticlePosition(articleId) {
    return this._driver.executeAsyncScript(`
      const done = arguments[arguments.length - 1];
      const text = document.querySelector("[data-inline-editor='div${articleId}']");
      const flash = ["saved", "cancelled"].find(h => text.classList.contains("osmbc-flash-" + h)) || null;
      setTimeout(() => {
        const navbar = document.getElementById("fixedNavbar").getBoundingClientRect();
        done({ belowNavbar: Math.round(text.getBoundingClientRect().top - Math.max(0, navbar.bottom)), flash: flash });
      }, 400);`);
  }

  // returns after the page has handled the scroll event (it fires in the next frame)
  async scrollToEnd() {
    await this._driver.executeAsyncScript(`const done = arguments[arguments.length - 1];
      window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' });
      requestAnimationFrame(() => requestAnimationFrame(done));`);
  }

  async isBackToTopShown() {
    const buttons = await this._driver.findElements(By.id("toTop"));
    return buttons.length > 0 && buttons[0].isDisplayed();
  }

  // returns the scroll position afterwards
  async tapBackToTop() {
    await this.tap(await this._driver.findElement(By.id("toTop")));
    return this._driver.executeScript("return window.scrollY;");
  }

  // "Save", or "Open Editor" while the article has no text
  async getInlineSaveLabel(articleId) {
    return (await this._driver.findElement(By.id("inlineSave" + articleId))).getText();
  }

  // the Save button labelled "Open Editor": opens the article page
  async clickInlineOpenEditor(articleId) {
    await this._tapAndWaitForNavigation(await this._driver.findElement(By.id("inlineSave" + articleId)));
  }

  async #findAutoTranslationOk(articleId, column) {
    const buttons = await this._driver.findElements(By.css(`#${column}div${articleId} button[id^='reviewTranslation']`));
    return buttons[0];
  }

  // "Mark Auto Translation OK" in the open inline editor: "enabled",
  // "disabled" or "missing". column: "" (review), "l" or "r" (full view)
  async getAutoTranslationOkState(articleId, column = "") {
    const button = await this.#findAutoTranslationOk(articleId, column);
    if (!button) return "missing";
    return await button.isEnabled() ? "enabled" : "disabled";
  }

  async tapAutoTranslationOk(articleId, column = "") {
    await this._tapAndWaitForNavigation(await this.#findAutoTranslationOk(articleId, column));
  }

  // the next background save reaches the server, its answer gets lost
  async loseNextSaveAnswer() {
    await this._driver.executeScript(`const realFetch = window.fetch;
      window.fetch = async function (...args) {
        window.fetch = realFetch;
        await realFetch(...args);
        throw new TypeError("Failed to fetch");
      };`);
  }

  // conflict in the inline editor: text of the hint and its buttons, null if
  // none is shown. column: "" (review, overview), "l" or "r" (full view)
  async getInlineConflict(articleId, column = "") {
    return this._driver.executeScript(`
      const box = document.getElementById("${column}inlineConflict${articleId}");
      return box && {
        text: box.innerText,
        saved: box.querySelector(".osmbc-conflict-text").innerText,
        buttons: Array.from(box.querySelectorAll("button")).map((button) => button.innerText)
      };`);
  }

  async waitForInlineConflict(articleId, column = "") {
    await this._driver.wait(until.elementLocated(By.id(column + "inlineConflict" + articleId)), 5000);
    return this.getInlineConflict(articleId, column);
  }

  // action: "load", "save" (own earlier save) or "copy" (somebody else's)
  async tapInlineConflictAction(action) {
    await this.tap(await this._driver.findElement(By.css(`[data-inline-conflict-action='${action}']`)));
  }

  async getInlineText(articleId, column = "") {
    return (await this._driver.findElement(By.id(column + "markdown" + articleId))).getAttribute("value");
  }

  // back button of the browser, as often as needed to reach a blog view
  // (saving an article adds a page)
  async goBackToBlogInBrowser() {
    for (let i = 0; i < 3; i++) {
      await this._driver.navigate().back();
      if ((await this._driver.getCurrentUrl()).includes("/blog/")) return;
    }
    throw new Error("no blog view in the browser history");
  }

  async waitForArticleText(articleId, text) {
    await this._driver.wait(async () => {
      try {
        return (await this.getArticleText(articleId)) === text;
      } catch (err) {
        return false; // the page is just loading again
      }
    }, 5000, `text '${text}' not shown`);
  }

  // yellow marker: the text is an automated translation nobody has edited yet
  async isMarkedAutoTranslated(articleId) {
    return this._driver.executeScript(`return document.querySelector("[data-inline-editor='div${articleId}']")
      .firstElementChild.classList.contains("osmbc-automated-translation");`);
  }

  // the article text as shown in the review view (tap target of the editor)
  async getArticleText(articleId) {
    return (await this._driver.findElement(By.id("preview" + articleId))).getText();
  }

  // vertical centres of the comment icons, the votes and the open button
  // above an article (mobile mode), to check they sit in one line
  async getArticleBarCentres(articleId) {
    return this._driver.executeScript(`
      const open = document.querySelector("a.osmbc-article-open[href$='/article/${articleId}']");
      const bar = open.closest(".osmbc-article-bar");
      return [bar.querySelector(".osmbc-article-comments"), document.getElementById("voteLabels${articleId}"), open]
        .map(e => { const r = e.getBoundingClientRect(); return Math.round(r.top + r.height / 2); });`);
  }

  async getCommentLink(articleId) {
    const open = await this._driver.findElement(By.css(`a.osmbc-article-open[href$='/article/${articleId}']`));
    const bar = await open.findElement(By.xpath("ancestor::*[contains(@class,'osmbc-article-bar')]"));
    return (await bar.findElement(By.css("a.osmbc-article-comments"))).getAttribute("href");
  }

  // warning icon in the article's bar (mobile mode): its predecessor link
  // does not work
  async isPredecessorWarningShown(articleId) {
    const open = await this._driver.findElement(By.css(`a.osmbc-article-open[href$='/article/${articleId}']`));
    const bar = await open.findElement(By.xpath("ancestor::*[contains(@class,'osmbc-article-bar')]"));
    const warnings = await bar.findElements(By.css(".fa-stop"));
    return warnings.length > 0 && warnings[0].isDisplayed();
  }

  // "Display Votes" option of the view; the page reloads with the votes
  async clickShowVoteCheckbox(vote) {
    const selector = `div[name="choose_showVote_${vote}"]`;
    const before = await this._driver.findElement(By.css(selector));
    await this.#clickACheckbox(selector);
    await this._waitUntilStale(before, "page not reloaded");
    await this._waitForNewPage();
  }

  // vote label of an article (chosen under "Display Votes"); waits for the redraw
  async tapVoteLabel(articleId, vote) {
    await this.assertPage();
    const label = await this._driver.findElement(By.id(`vote_${vote}_${articleId}`));
    await this.tap(label);
    await this._waitUntilStale(label, "vote label not redrawn");
  }

  // the button at the end of the article's row
  async clickOpenArticle(articleId) {
    await this.assertPage();
    await this._tapAndWaitForNavigation(await this._driver.findElement(By.css(`a.osmbc-article-open[href$='/article/${articleId}']`)));
  }

  // edit button of an own review comment (n-th comment of the language)
  async clickEditReviewComment(lang, n) {
    await this.assertPage();
    await this.tap(await this._driver.findElement(By.css(`[data-edit-review='${lang}${n}']`)));
    await this._driver.wait(until.elementIsVisible(await this._driver.findElement(By.id(`reviewComment${lang}${n}`))), 2000, "edit form not shown");
  }

  // types a new text into the open edit form of a review comment and sends it
  async changeReviewComment(lang, n, text) {
    await this.assertPage();
    const field = await this._driver.findElement(By.id(`reviewComment${lang}${n}`));
    await field.clear();
    if (text) await field.sendKeys(text);
    await this._tapAndWaitForNavigation(await this._driver.findElement(By.id(`reviewButton${lang}${n}`)));
  }

  async clickStopReview(lang) {
    await this.assertPage();
    await this._tapAndWaitForNavigation(await this._driver.findElement(By.id("reviewButtonCancel" + lang)));
  }

  async isExportMenuShown() {
    return (await this._driver.findElements(By.id("dropdownExportLanguages"))).length > 0;
  }

  // a tap on the text beside the checkbox of an option
  async clickOptionLabel(view, option) {
    await this.assertPage();
    await this.tap(await this._driver.findElement(By.css(`label[for="option_${view}_${option}"]`)));
    await this.waitForPageReload();
  }

  // closing the yellow hint of a filter switches the filter off
  async closeFilterHint(option) {
    await this.assertPage();
    await this.tap(await this._driver.findElement(By.css(`.alert [data-user-config="${option}"]`)));
    await this.waitForPageReload();
  }

  async clickShowNumbersCheckbox() {
    await this.assertPage();
    await this.#clickACheckbox('div[name="choose_showNumbers"]');
  }

  async clickShowMailCheckbox() {
    await this.assertPage();
    await this.#clickACheckbox('div[name="choose_showMail"]');
  }

  async clickShowCollectorCheckbox() {
    await this.assertPage();
    await this.#clickACheckbox('div[name="choose_showCollector"]');
  }

  async clickShowEditorCheckbox() {
    await this.assertPage();
    await this.#clickACheckbox('div[name="choose_showEditor"]');
  }

  async clickShowColoredUserCheckbox() {
    await this.assertPage();
    await this.#clickACheckbox('div[name="choose_showColoredUser"]');
  }

  async clickShowVisibleLanguagesCheckbox() {
    await this.assertPage();
    await this.#clickACheckbox('div[name="choose_showVisibleLanguages"]');
  }

  async clickShowLanguagesCheckbox() {
    await this.assertPage();
    await this.#clickACheckbox('div[name="choose_showLanguages"]');
  }

  async clickOnArticle(articleText) {
    await this.assertPage();
    const articleXpath = `//li[text()[contains(.,'${articleText}')]]`;

    for (let attempt = 0; attempt < 2; attempt++) {
      const articleElement = await this._driver.findElement(By.xpath(articleXpath));
      await this.scrollIntoView(articleElement);
      await this._waitForBootstrapOverlaysToDisappear();

      try {
        await articleElement.click();
        return;
      } catch (e) {
        if (!(e instanceof webdriverError.ElementClickInterceptedError) || attempt === 1) {
          throw e;
        }
        // Manche Reflows nach Bootstrap-Updates überlagern den ersten Klick kurzzeitig.
        await this._driver.sleep(150);
      }
    }
  }

  async isMode(mode) {
    await this.assertPage();
    const modeTab = await this._driver.findElement(By.xpath(`//a[contains(@class,'nav-link') and normalize-space(.)='${mode}']`));
    const classAttrib = await modeTab.getAttribute("class");
    return classAttrib.includes("active");
  }

  async typeEditForm(articleShown, newArticleText) {
    await this.assertPage();
    const editForm = await this.getEditForm(articleShown);
    await this._driver.wait(until.elementIsEnabled(editForm), 1000);
    await this.scrollIntoView(editForm);
    await this._driver.wait(until.elementIsVisible(editForm), 1000);

    should(await editForm.isDisplayed()).be.true();
    const ctrlA = await this.getCtrlA();

    await (editForm).sendKeys(ctrlA);

    await (editForm).sendKeys(newArticleText);
  }

  // Leaving a changed edit field submits its form (onLeaveText in
  // views/blog/blog_mixin.pug), which reloads the whole page. Wait for it,
  // or the next step races the reload into a StaleElementReferenceError.
  // leaving the text field saves the inline editor in the background; waits
  // for "saved" and reloads, so the page shows what the server stored
  async clickOnArticleToSaveEdit(articleText) {
    await this.clickOnArticle(articleText);
    await this.waitForInlineSaved();
    const page = await this._driver.findElement(By.css("html"));
    await this._driver.navigate().refresh();
    await this._waitUntilStale(page, "page not reloaded");
    await this._waitForNewPage();
  }

  async getEditForm(articleShown) {
    await this.assertPage();
    let editForm;
    if (await this.isMode("Overview")) {
      editForm = await this._driver.findElement(By.xpath(`//li[text()[contains(.,'${articleShown}')]]/../../../../../following-sibling::tr[1]//textarea`));
    } else if (await this.isMode("Full")) {
      editForm = await this._driver.findElement(By.xpath(`//li[text()[contains(.,'${articleShown}')]]/../../../..//textarea[1]`));
    } else if (await this.isMode("Review")) {
      editForm = await this._driver.findElement(By.xpath(`//li[text()[contains(.,'${articleShown}')]]/../../../../..//textarea[1]`));
    }
    return editForm;
  }

  // inline editors save in the background and show "saved" when done
  async waitForInlineSaved() {
    await this._driver.wait(until.elementLocated(By.xpath("//span[contains(@id,'saveStatus') and normalize-space(.)='saved']")), 5000);
  }

  async getEditFormContent(articleShown) {
    await this.assertPage();
    const editForm = await this.getEditForm(articleShown);
    return await editForm.getAttribute("innerHTML");
  }

  async cickMode(mode) {
    await this.assertPage();
    const fullTab = await this._driver.findElement(By.xpath(`//a[contains(@class,'nav-link') and normalize-space(.)='${mode}']`));
    await this.scrollIntoView(fullTab);
    await this._clickAndWaitForNavigation(fullTab);
  }

  async clickStatisticView() {
    await this.assertPage();
    const statisticView = await this._driver.findElement(By.xpath(`//a[text()="[Statistic]"]`));
    await this._waitForBootstrapOverlaysToDisappear();
    await this._clickAndWaitForNavigation(statisticView, true);
  }

  async clickEditView() {
    await this.assertPage();
    const editView = await this._driver.findElement(By.id("editBlogDetail"));
    await this._waitForBootstrapOverlaysToDisappear();
    await this._clickAndWaitForNavigation(editView, true);
  }

  async triggerOnChange(articleShown) {
    const input = await this.getEditForm(articleShown);
    await this._driver.executeScript("const changeEvent = new Event('change');arguments[0].dispatchEvent(changeEvent);", input);
  }
}

export default BlogPage;
