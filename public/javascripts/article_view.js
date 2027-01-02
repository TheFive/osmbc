

/* global highlightWrongLinks, urlWoErrorWhileEdit, fitToContentIn, showCommentTimes */


// Init This Window with jQuery ready Callback
$(document).ready(init);

const regexUrlFromCollection = /\b(https?:\/\/[^\[\]() \n\r]*)\b/g;




// unlaodWindow Handler, to generate messages that form is left unsaved
function unloadWindowWarning(event) {
  const dialogText = "Oops, it looks like you have forgotten to save your work.";
  event.returnValue = dialogText;
  return dialogText;
}


// initialise all callbacks with jQuery
function init() {
  window.mdRender = window.markdownit();

  window.mdRender.use(window.markdownitEmoji, { defs: window.emojiList, shortcuts: window.emojiShortcut });
  window.mdRender.use(window["markdown-it-imsize.js"]);
  window.mdRender.use(window.markdownitSup);
  window.mdRender.use(window.markdownitLinkAttributes, { attrs: window.linkAttributes });


  const oldEmoji = window.mdRender.renderer.rules.emoji;
  function addLanguageFlags(token, idx) {
    const link = $("img.flag#" + token[idx].markup);
    if (link.length === 1) return $("<img>").attr("src", link[0].src).prop("outerHTML");
    return oldEmoji(token, idx);
  }
  window.mdRender.renderer.rules.emoji = addLanguageFlags;



  $("#linkArea")
    .change(highlightWrongLinks);
  // buttons with data-redraw (votes, comment area): call data-call (if
  // given), then redraw that part of the page; delegated, the parts are
  // replaced when redrawn
  $(document).on("click", "[data-redraw]:not([data-submit])", function(event) {
    event.preventDefault();
    callAndRedraw($(this).data("call") || null, $(this).data("redraw"));
  });
  // buttons with data-submit (comment area): post the form, then redraw.
  // data-field: a text that must not be empty, or that gets data-append
  $(document).on("click", "[data-submit]", function(event) {
    event.preventDefault();
    const button = $(this);
    const field = $(button.data("field"));
    if (button.data("append")) {
      field.val(field.val() + button.data("append"));
    } else if (field.length && field.val().trim() === "") return;
    submitAndRedraw(button.data("submit"), button.data("redraw"));
  });
  // save bar below lg (article_mixin.pug); mousedown keeps the focus in the
  // text field, on touch screens the tap was lost otherwise
  $(".osmbc-save-bar button")
    .on("mousedown", function(event) { event.preventDefault(); });
  $("#saveButton, #saveButtonBar")
    .on("click", saveButton);
  $("#cancelButton, #cancelButtonBar")
    .on("click", function() {
      disableUnchanged();
      location.href = $(this).data("href");
    });
  $(".preview")
    .change(highlightWrongLinks);
  $("#collection")
    .change(onchangeCollection)
    .change(FitToContent)
    .change(showModified)
    // input, not keyup: phone keyboards (word suggestions, autocorrect,
    // pasting from the long press menu, dictation) change the text
    // without any key event
    .on("input", onchangeCollection)
    .on("input", FitToContent)
    .on("input", showModified)
    .trigger("change");
  $(".markdownEdit")
    .change(convertMinusNoTranslation)
    .change(previewMarkdown)
    .change(showModified)
    .change(FitToContent)
    .change(checkMarkdownError)
    .change(checkForTable)
    .focusout(convertMinusNoTranslation)
    .on("input", previewMarkdown)
    .on("input", checkForTable)
    .on("input", FitToContent)
    .on("input", checkMarkdownError)
    .on("input", showModified)
    .on("paste", pasteEvent)
    .on("drop", pasteEvent)
    .on("focus", function() { lastMarkdownField = this; })
    .trigger("change");
  $("#title")
    .on("input change", showModified);
  $("#predecessorId")
    .change(showModified);
  $("#blog")
    .change(showHideUnpublishReason)
    .change(showModified)
    .trigger("change");
  $("#unpublishReason")
    .change(showModified)
    .change(function() { $(this).removeClass("is-invalid"); })
    .trigger("change");
  $("#unpublishReference")
    .on("input change", showModified)
    .trigger("change");
  $("#categoryEN")
    .change(showModified)
    .change(syncPlaceholder)
    .change(showHideUnpublishReason)

    .trigger("change");
  initSecondLanguage();
  $("#editPlacement").on("click", showPlacementFields);
  $("[data-translate-from]").on("click", startTranslation);
  $("#duplicateWarning a").on("click", jumpToDuplicates);
  // Back in the browser may restore a changed field: don't hide it
  $(window).on("pageshow", function() {
    unlockSave();
    if ($("#placementFields .af").toArray().some(isFieldChanged)) showPlacementFields();
  });
  // First Draft: menu entries (desktop) and buttons at the text field
  // (small screens); mousedown keeps the focus in the text field, on touch
  // screens the tap was lost otherwise
  $(document)
    .on("click", ".firstDraftItem", firstDraft)
    .on("mousedown", "button.firstDraftItem", function(event) { event.preventDefault(); });
  // $('[data-bs-toggle="tooltip"]').tooltip();
  $("#noTranslationButton").on("click", setNoTranslation);
  $("[data-calendar-lang]").on("click", function() {
    const lang = this.dataset.calendarLang;
    getEventTable(lang, document.getElementById("markdown" + lang), this);
  });
  $("[data-text-analysis]").on("click", sendToTextAnalysis);
  $("#languageFlags img.flag")
    .on("click", copyFlag)
    .on("dragstart", dragFlag);
}

// Sends the text of the preview to the external text analysis (form in
// article.pug).
function sendToTextAnalysis(event) {
  event.preventDefault();
  document.getElementById("textanalysefield").value = document.getElementById("previewDE").innerText;
  document.getElementById("textanalyseform").submit();
}

// Picture articles: the server rejects a save with a broken feature image,
// so check it before submitting, to keep the typed text in the editor.
function checkFeatureImageBeforeSave(callback) {
  if ($("#categoryEN").val() !== "Picture") return callback(true);
  const categoryChanged = $("#categoryEN").val() !== $("#old_categoryEN").val();
  const toCheck = window.activeLanguages.filter(function(lang) {
    return categoryChanged || $("#markdown" + lang).val() !== $("#old_markdown" + lang).val();
  });
  let allOk = true;
  function next() {
    if (toCheck.length === 0) return callback(allOk);
    const lang = toCheck.shift();
    $.post(window.htmlroot + "/article/checkfeatureimage", { markdown: $("#markdown" + lang).val() }, function(data) {
      if (data.result !== "OK") {
        allOk = false;
        const text = $(".markdownMessage[lang=" + lang + "]");
        text.show(400);
        text.text(data.result);
      }
      next();
    }, "json").fail(function(err) {
      console.error(err);
      callback(false);
    });
  }
  next();
}

// One save at a time: the second click of a double click would be refused as
// a conflict with the first one.
let isSaving = false;
let saveLockTimer = null;
let notSentFields = [];
const SAVE_LOCK_MS = 15000;

function lockSave() {
  isSaving = true;
  $("#saveButton, #saveButtonBar").prop("disabled", true);
  // the loading was stopped or the connection hangs: let the user try again
  saveLockTimer = setTimeout(unlockSave, SAVE_LOCK_MS);
}

function unlockSave() {
  if (!isSaving) return;
  isSaving = false;
  clearTimeout(saveLockTimer);
  $("#saveButtonBar").prop("disabled", false);
  // the fields disableUnchanged has taken out of the form
  $(notSentFields).prop("disabled", false);
  notSentFields = [];
  showFormState(isFormChanged());
}

function saveButton() {
  if (isSaving || !checkUnpublishReason()) return;
  lockSave();
  checkFeatureImageBeforeSave(function(ok) {
    if (ok) saveWithComment();
    else unlockSave();
  });
}

// An unpublished (or trashed) article needs a reason, as Article.setAndSave
// checks; say so at the field instead of sending the editor to the error page.
function checkUnpublishReason() {
  const unpublished = $("#categoryEN").val() === "--unpublished--" || $("#blog").val() === "Trash";
  const reason = $("#unpublishReason");
  if (!unpublished || reason.length === 0) return true;
  if ((reason.val() || "").trim() !== "" || ($("#old_unpublishReason").val() || "").trim() !== "") return true;
  reason.addClass("is-invalid");
  reason[0].scrollIntoView({ block: "center" });
  reason.trigger("focus");
  return false;
}

// The comment field goes with the article form, so the server stores both
// with one save; a failed save keeps no comment, and going back to the form
// does not store it a second time (#914).
function saveWithComment() {
  const comment = document.getElementById("comment");
  // only the prefilled "@guest " is no comment (commentArea.pug)
  const written = comment && comment.value.trim() !== (comment.dataset.prefill || "").trim();
  if (written) document.getElementById("addCommentOnSave").value = comment.value;
  disableUnchanged();
  // a blog view reached with Back loads itself again (inline_conflict.js)
  try { window.localStorage.setItem("osmbcArticleSavedAt", String(Date.now())); } catch (e) {}
  document.getElementById("input").submit();
}




// Check, wether value of field is "-" and set it to "no translation"
// Install as onleave event handler
function convertMinusNoTranslation() {
  const object = $(this);
  const md = object.val();
  if (md && md.trim() === "-") {
    object.val("no translation");
    object.trigger("change");
  }
}

// Hint from the server when places are missing in the generated calendar
// (Nominatim busy or not reachable). Shown below the field, never put into the text.
function showCalendarHint(edit, encodedHint) {
  $(edit).siblings(".osmbc-calendar-hint").remove();
  if (!encodedHint) return;
  $("<div>", { class: "alert alert-warning mt-1 osmbc-calendar-hint", text: decodeURIComponent(encodedHint) }).insertAfter($(edit));
}

function getEventTable(lang, edit, pressedButton) {
  const url = window.htmlroot + "/tool/getEventTable?lang=" + lang;
  $(pressedButton).hide("slow");
  $(edit).val("Data will be recieved ...");

  $.ajax({
    url: url,
    data: { blogStartDate: window.blogStartDate },
    method: "POST",
    success: function(data, status, xhr) {
      if (data) $(edit).val(data).trigger("change");
      showCalendarHint(edit, xhr.getResponseHeader("X-OSMBC-Calendar-Hint"));
      return false;
    },
    dataType: "text",
    error: function(err, text1, text2) {
      console.info(err);
      console.info(text1);
      console.info(text2);
    },
    timeout: 80000 // in milliseconds
  });
}




// Function to convert markdown into html
// Add the Blog typic list element to preview, but only
// for specific types, (Missing: configuring this by user.)
function convert(text) {
  // The cut at the beginning is a little bit "historic" from the
  // OSMBC startup, so only used for emotional motivation of the developer :-)
  // Feature excluded in Migration to Hugo
  // if (text.substring(0, 2) === "* ") text = text.substring(2, 999999);


  // convert md to html
  text = window.mdRender.render(text);


  // Display as list, this should depend on type

  const cat = $("#categoryEN").val();
  if (cat !== "Picture" && cat !== "Events" && cat !== "Releases") {
    text = "<ul><li>" + text + "</li></ul>";
  }
  return text;
}

// Test, wether a text is an url or not
// based on regex.
function isURL(t) {
  const isUrlRegex = /^(http|ftp|https):\/\/[\w-]+(\.[\w-]+)+([\w.,@?^=%&amp;:\/~+#-]*[\w@?^=%&amp;\/~+#-])?/;
  if (t) return isUrlRegex.test(t);
  return isUrlRegex;
}

// Try to copy text to the clipboard
// if it fails, alert an error and offer the possibility to copy manual
function clip(text) {
  let copyElement = document.createElement("input");
  copyElement.setAttribute("type", "text");
  copyElement.setAttribute("value", text);
  copyElement = document.body.appendChild(copyElement);
  copyElement.select();
  try {
    if (!document.execCommand("copy")) throw new Error("Not allowed.");
  } catch (e) {
    copyElement.remove();
    alert("Copy not supported, use your mobile to copy and press enter", text);
  } finally {
    if (typeof e === "undefined") {
      copyElement.remove();
    }
  }
}

// Function that generates a markdown link in the case a
// url is pasted or drag'n dropped to a markdown textfield
//
function generateMarkdownLink2(par1, par2) {
  // tb == Text Before Selection
  // ta == Text Afer Selection
  const tb = par1.text.substring(0, par1.startselection);
  const ta = par1.text.substring(par1.endselection, 99999);

  // beforeSnip == selected Text before paste
  // afterSnip == selected Text after Insert
  const beforeSnip = par1.text.substring(par1.startselection, par1.endselection);
  let afterSnip = par2.text.substring(par1.startselection, par2.endselection);

  // only in the case, the "afterSnip" variable contains an URL, something
  // has to be done
  if (isURL(afterSnip.trim())) {
    afterSnip = afterSnip.trim();

    // Check, wether, the url is pasted into brackets ()
    // then nothing has to be done
    let alreadyMarkdowned = false;
    if (tb.length > 2 && tb.charAt(tb.length - 1) === "(" && tb.charAt(tb.length - 2) === "]") alreadyMarkdowned = true;
    if (ta !== "" && tb.charAt(0) === ")") alreadyMarkdowned = true;
    if (!alreadyMarkdowned) {
      // combine the new text
      const r = tb + "[" + beforeSnip + "](" + afterSnip + ")" + ta;

      // calculate the position to point to
      // for the new text
      // Between [] in the case, that only a link was added
      // after the [link](http://somewhere) in case the link has already a "display" word
      let c;
      if (beforeSnip === "") {
        c = (tb + "[").length;
      } else {
        c = (tb + "[" + beforeSnip + "](" + afterSnip + ")").length;
      }
      return { text: r, pos: c };
    }
  }
  return null;
}

// Position of the text a drop inserted: the part between the common start
// and the common end of the text before and after. null if the drop also
// removed text (text moved inside the field).
function droppedRange(beforeText, afterText) {
  let start = 0;
  while (start < beforeText.length && beforeText[start] === afterText[start]) start++;
  let end = 0;
  while (end < beforeText.length - start && end < afterText.length - start &&
    beforeText[beforeText.length - 1 - end] === afterText[afterText.length - 1 - end]) end++;
  if (start + end !== beforeText.length) return null;
  return { start: start, end: afterText.length - end };
}

// Event Handler for pasting text to markdown field
function pasteEvent(event) {
  const mf = this;
  const isDrop = event && event.type === "drop";

  // Generate a triple of text, start selection and end selection BEFORE Pasting new text
  const before = { text: mf.value, startselection: mf.selectionStart, endselection: mf.selectionEnd };

  setTimeout(function () {
    // Generate a triple of text, start selection and end selection AFTER Pasting new text
    const after = { text: mf.value, startselection: mf.selectionStart, endselection: mf.selectionEnd };
    // A drop inserts where it is dropped, not at the cursor: the selection
    // before the drop says nothing about where the new text is.
    if (isDrop) {
      const range = droppedRange(before.text, after.text);
      if (!range) return $(mf).trigger("change");
      before.startselection = before.endselection = range.start;
      after.startselection = after.endselection = range.end;
    }
    // And use the result, to generate the markdown link
    const r = generateMarkdownLink2(before, after);

    if (r) {
      mf.value = r.text;
      mf.selectionStart = mf.selectionEnd = r.pos;
    }
    // just for the case, that a " " war added by some browsers between [] and ()
    // of the markdown link throw it away
    mf.value = (mf.value).replace(/] \(/g, "](");
    $(mf).trigger("change");
  }, 1); // End of setTimeout function call
}


// A markdown field with a table is shown in monospace (style.css)
function checkForTable() {
  $(this).toggleClass("osmbc-text-table", this.value.includes("|----"));
}

// Event handler to calculate the fresh markdown preview
function previewMarkdown() {
  const md = this.value;
  const preview = $(".preview[lang=" + this.lang + "]");
  preview.html(convert(md));
  preview.trigger("change");
}


// Event Handler to check markdown for every error
// For Now
// * long markdown links
//
// Can be extended: Valid Urls, ...
function checkMarkdownError() {
  const md = this.value;
  if (!window.linklist) window.linklist = [];
  const text = $(".markdownMessage[lang=" + this.lang + "]");
  let errorOccured = false;

  // Check for long links
  const longLink = md.search(/\[[^\]]{40,}\]/g);
  if (longLink >= 0) {
    text.show(400);
    text.text("Please shorten [" + md.substring(longLink + 1, longLink + 40) + "...]");
    errorOccured = true;
  }

  let linkList;
  let allLinksFound = true;
  let linkFromCollectionFound = false;
  let linksInCollection = false;
  const allLinks = [];
  let errorLinkTwice = null;
  let errorLinkNotInCollection = null;

  const regexToken = regexUrlFromCollection;
  while ((linkList = regexToken.exec(md)) !== null) {
    linksInCollection = true;
    const link = linkList[0];

    let linkAllowed = false;

    for (const allowedUrl in urlWoErrorWhileEdit) {
      if (link.substring(0, allowedUrl.length) === allowedUrl) {
        linkAllowed = true;
      }
    }
    if (linkAllowed) continue;


    if (allLinks.indexOf(link) >= 0) {
      if ($("img.flag[src='" + link + "']").length === 0) {
        errorLinkTwice = link;
      }
    }
    allLinks.push(link);

    let linkFound = false;
    for (let i = 0; i < window.linklist.length; i++) {
      if (window.linklist[i] === link) linkFound = true;
    }
    // check Language Flags
    if ($("img.flag[src='" + link + "']").length > 0) linkFound = true;
    if (window.googleTranslateText) {
      for (const l in window.googleTranslateText) {
        if (window.googleTranslateText[l].indexOf(link) > 0) linkFound = true;
      }
    }
    if (linkFound) linkFromCollectionFound = true;
    if (!linkFound) {
      allLinksFound = false;
      errorLinkNotInCollection = link;
    }
  }
  if (allLinksFound === false && md.indexOf("----------") < 0) {
    text.show(400);
    text.text("Please check links (e.g." + errorLinkNotInCollection + "), some looks not to be in collection, nor be a translation link");
    errorOccured = true;
  }
  if (linksInCollection && linkFromCollectionFound === false && md !== "" && md !== "no translation" && md.indexOf("----------") < 0) {
    text.show(400);
    text.text("Please use a link from collection in article.");
    errorOccured = true;
  }
  if (errorLinkTwice) {
    text.show(400);
    text.text("Link " + errorLinkTwice + " is used twice in markdown");
    errorOccured = true;
  }

  // Picture article: the feature image has to be a relative path,
  // its existence is checked by the server on save.
  if ($("#categoryEN").val() === "Picture") {
    const image = /!\[[^\]]*\]\(([^)\s]+)/.exec(md);
    if (image && (image[1].charAt(0) !== "/" || image[1].charAt(1) === "/")) {
      text.show(400);
      text.text("Feature image \"" + image[1] + "\" must be a relative path starting with /");
      errorOccured = true;
    }
  }

  if (!errorOccured) {
    // preview.style.backgroundColor="";
    text.hide(400);
  }
}





// The google translate link of an url for a given language,
// as url and as markdown (with the "translated" emoji)
function googleTranslateLink(link, lang) {
  let gttl = lang;

  if (lang === "JP") gttl = "JA";
  if (lang === "CZ") gttl = "CS";

  const url = new URL(link);
  let origin = url.origin;
  let pathnameWithSearch = url.pathname + url.search;
  if (url.search === "") pathnameWithSearch = pathnameWithSearch + "?";

  origin = origin.replaceAll("--", "---");
  origin = origin.replaceAll("-", "--");
  origin = origin.replaceAll(".", "-");



  let gtl = "#ORIGIN#.translate.goog#PATHNAME#_x_tr_sl=auto&_x_tr_tl=#GTTL#";
  gtl = gtl.replace("#LANG#", lang);
  gtl = gtl.replace("#GTTL#", gttl);
  gtl = gtl.replace("#ORIGIN#", origin);
  gtl = gtl.replace("#PATHNAME#", pathnameWithSearch);

  let gtlMarkdown = ":??-s: >   [:#LANG#-t:](#ORIGIN#.translate.goog#PATHNAME#_x_tr_sl=auto&_x_tr_tl=#GTTL#)";



  gtlMarkdown = gtlMarkdown.replace("#LANG#", lang);
  gtlMarkdown = gtlMarkdown.replace("#GTTL#", gttl);
  gtlMarkdown = gtlMarkdown.replace("#ORIGIN#", origin);
  gtlMarkdown = gtlMarkdown.replace("#PATHNAME#", pathnameWithSearch);
  return { url: gtl, markdown: gtlMarkdown };
}

// Generate the automatic google translate link for an url
// and a given language, used to show it in edit mode
function generateGoogleTranslateLink(link, lang) {
  const gt = googleTranslateLink(link, lang);
  const gtl = gt.url;
  const gtlMarkdown = gt.markdown;
  window.linklist.push(gtl);

  // build DOM elements instead of an HTML string, the link comes from
  // the collection field and must not be interpreted as HTML or JavaScript
  return $("<a>", { href: gtl, target: "_blank" })
    .text(lang)
    .on("dragstart", function(event) { dragstart(event.originalEvent, gtlMarkdown); });
}


// Eventhandler to start drag & drop
function dragstart(event, text) {
  event.dataTransfer.setData("TEXT", text);
}


// The markdown field the link buttons insert into: the one edited last,
// or the first one that can be edited.
let lastMarkdownField = null;
function insertTargetField() {
  if (lastMarkdownField && !lastMarkdownField.readOnly && $(lastMarkdownField).is(":visible")) return lastMarkdownField;
  return $(".markdownEdit:visible").not("[readonly]")[0];
}

// Insert text at the cursor of a markdown field, the tap alternative to
// dragging a link (touch screens cannot drag). A link wraps the selected
// text like pasting an url into a selection: [selection](link).
function insertIntoMarkdown(mf, text, asLink) {
  const start = asLink ? mf.selectionStart : mf.selectionEnd;
  const end = mf.selectionEnd;
  const before = { text: mf.value, startselection: start, endselection: end };
  const newText = mf.value.substring(0, start) + text + mf.value.substring(end);
  const pos = start + text.length;
  let r = null;
  if (asLink) r = generateMarkdownLink2(before, { text: newText, startselection: pos, endselection: pos });
  if (!r) r = { text: newText, pos: pos };
  mf.value = r.text;
  mf.focus();
  mf.selectionStart = mf.selectionEnd = r.pos;
  $(mf).trigger("change");
}

// Small screens: show the second language on demand (X11). Whether it is
// shown is remembered in the browser, it is a per viewer convenience.
function initSecondLanguage() {
  const toggle = $("#toggleSecondLang");
  if (toggle.length === 0) return;
  const second = toggle.data("lang");
  const area = $("#secondLanguage");
  const translateButton = $("#translateToSecondLang");
  function show(shown) {
    area.toggleClass("d-none", !shown);
    toggle.text((shown ? "Hide " : "Show ") + second);
    try { window.localStorage.setItem("osmbcShowSecondLang", shown ? "yes" : "no"); } catch (e) {}
  }
  function updateTranslateButton() {
    const from = ($("#markdown" + translateButton.data("translate-from")).val() || "").trim();
    const to = ($("#markdown" + second).val() || "").trim();
    // toggleClass needs a real boolean: anything else (e.g. "") toggles
    translateButton.toggleClass("d-none", from === "" || to !== "");
  }
  let shown = false;
  try { shown = window.localStorage.getItem("osmbcShowSecondLang") === "yes"; } catch (e) {}
  show(shown);
  toggle.on("click", function() { show(area.hasClass("d-none")); });
  if (translateButton.length === 0) return;
  // input, not keyup: it fires for every change of the text, also for
  // pasting, dropping, autocorrect and the keyboard's word suggestions
  $("#markdown" + translateButton.data("translate-from") + ", #markdown" + second).on("input change", updateTranslateButton);
  updateTranslateButton();
  // the translation itself: startTranslation
  translateButton.on("click", function() { show(true); });
}

// Buttons below lg: insert the link, or its google translate link in the
// language of the field. In mobile mode full size (tap targets), otherwise
// small next to the link.
function linkInsertButtons(link, mobile) {
  function button(label, cls, onInsert) {
    return $("<button>", { type: "button", class: "btn btn-outline-primary " + (mobile ? "" : "btn-sm py-0 me-1 ") + cls })
      .text(label)
      // keep the focus (and the cursor) in the markdown field
      .on("mousedown", function(event) { event.preventDefault(); })
      .on("click", function() {
        const mf = insertTargetField();
        if (mf) onInsert(mf);
      });
  }
  const buttons = [
    button("+ Link", "insertLink", function(mf) { insertIntoMarkdown(mf, link, true); }),
    button("+ translated", "insertTranslatedLink", function(mf) { insertIntoMarkdown(mf, googleTranslateLink(link, mf.lang).markdown, false); })
  ];
  if (mobile) return buttons;
  return $("<span>", { class: "d-lg-none" }).append(buttons);
}

// Collection is changed, so create a linkList
// for the linkArea

function onchangeCollection() {
  const cl = $("#collection").val();
  const linkArea = $("#linkArea");
  const regexToken = regexUrlFromCollection;
  const mobile = document.documentElement.classList.contains("osmbc-mobile");
  let linkList;
  window.linklist = [];
  const result = $(mobile ? "<div>" : "<p>");
  function linkShortener(link) {
    if (link.length < 50) return link;
    return link.substr(0, 40) + " . . . " + link.substr(link.length - 5, 5);
  }
  function text(t) {
    return document.createTextNode(t);
  }
  function linkTextLoader(link, field, icon) {
    return $("<a>", { href: "#" })
      .append($("<i>", { class: icon }), text("  "))
      .on("click", function() { clickAndLoadLinktext(this, field, link); });
  }
  // Mobile mode: one block per link, the link on its own line, below it the
  // insert buttons and a menu with the other actions (tap targets, X10)
  function mobileLinkBlock(link, badge) {
    const menu = $("<ul>", { class: "dropdown-menu dropdown-menu-end" }).append(
      $("<li>").append(linkTextLoader(link, "textContent", "fa fa-file-text").addClass("dropdown-item").append(text("Readable text"))),
      $("<li>").append(linkTextLoader(link, "content", "fa fa-file-text-o").addClass("dropdown-item").append(text("Page content")))
    );
    window.userLanguages.forEach(function(lang) {
      const translated = generateGoogleTranslateLink(link, lang).addClass("dropdown-item");
      translated.text("Translated page (" + lang + ")");
      menu.append($("<li>").append(translated));
    });
    const more = $("<div>", { class: "dropdown" }).append(
      $("<button>", { type: "button", class: "btn btn-outline-secondary osmbc-tap-square", "data-bs-toggle": "dropdown", "aria-expanded": "false", "aria-label": "More for this link" }).text("⋯"),
      menu
    );
    return $("<div>", { class: "mb-2" }).append(
      $("<div>").append(badge),
      $("<div>", { class: "d-flex flex-wrap gap-2 mt-1" }).append(linkInsertButtons(link, true), more)
    );
  }


  while ((linkList = regexToken.exec(cl)) !== null) {
    const link = linkList[0];
    let found = false;


    window.linklist.forEach(function (l) {
      if (l === link) found = true;
    });
    if (found) continue;
    window.linklist.push(link);

    const isDoublette = window.articleReferences[link] && (window.articleReferences[link]).length > 0;
    const badge = $("<a>", { class: "badge " + (isDoublette ? "text-bg-danger" : "text-bg-secondary"), href: link, target: "_blank" })
      .text(linkShortener(link) + (isDoublette ? " #(Check for duplicate)" : ""));
    if (mobile) {
      result.append(mobileLinkBlock(link, badge));
      continue;
    }
    result.append(text(" "), linkTextLoader(link, "textContent", "fa fa-file-text"));
    result.append(text(" "), linkTextLoader(link, "content", "fa fa-file-text-o"));
    result.append(badge, text("\n"));

    window.userLanguages.forEach(function(lang) {
      result.append(text(" "), generateGoogleTranslateLink(link, lang));
    });
    result.append(text(" "), linkInsertButtons(link));

    result.append($("<br>"), text("\n"));
  }

  if (linkArea) {
    linkArea.empty().append(result);
    linkArea.trigger("change");
  }
}


// A click on a flag copies it to the clipboard as a Markdown image.
function copyFlag() {
  clip("![(" + this.id + ")](" + $(this).attr("src") + ")");
  alert(this.id + " flag is copied to clipboard");
}

function clickAndLoadLinktext(object, field, link) {
  const LinkTextPlainRow = $("#linkTextPlainRow");
  if (!LinkTextPlainRow.hasClass("invisible")) {
    LinkTextPlainRow.addClass("invisible");
    return;
  }

  $.get(window.htmlroot + "/article/readability", { link: link }, function(json) {
    const linkTextPlain = $("#linkTextPlain");
    LinkTextPlainRow.removeClass("invisible");
    if (typeof json === "string") {
      // error message from server, show as plain text
      linkTextPlain.text(json);
    } else if (field === "textContent") {
      linkTextPlain.empty().append($("<pre>").text(json[field]));
    } else {
      linkTextPlain.html(json[field]);
    }
  });
}

// Dragging a flag into a text field inserts it as a Markdown image.
function dragFlag(event) {
  event.originalEvent.dataTransfer.setData("TEXT", "![(" + this.id + ")](" + this.src + ")");
}



// Fit to content event
// justify the size of the textfield to the shown content
function FitToContent() {
  if (!this) return;
  const textfield = this;
  textfield.style.height = textfield.style.minHeight;
  const adjustedHeight = Math.max(textfield.scrollHeight, textfield.clientHeight);
  if (adjustedHeight > textfield.clientHeight) {
    textfield.style.height = adjustedHeight + "px";
  }
}

function syncPlaceholder() {
  const c = $("#categoryEN").val();
  if (window.placeholder[c]) {
    $("#categoryDisplay").text(window.placeholder[c]);
  } else {
    $("#categoryDisplay").text("Missing Category Description");
  }
}

// Event handler of every editable field of the article page (class "af"):
// marks the field and updates what the page offers for the whole form.
function showModified() {
  markField(this);
  showFormState(isFormChanged());
}

// A field differs from the value it had when the page was loaded
// (kept in the hidden field "old_<name>").
function isFieldChanged(field) {
  return $(field).val() !== $("#old_" + field.name + ":hidden").val();
}

function isFormChanged() {
  return $(".af").toArray().some(isFieldChanged);
}

// Colours of a changed field and of a missing category: style.css
function markField(field) {
  const changed = isFieldChanged(field);
  const noCategory = field.name === "categoryEN" && $(field).val() === window.noCategorie;
  $(field).toggleClass("osmbc-field-modified", changed);
  $(field).toggleClass("osmbc-field-no-category", noCategory);
  $("#" + field.name + "_unsaved").toggle(changed);
}

// Save/Cancel (and the save bar on small screens) only with something to
// save, "no translation to rest" only without, warning when leaving the page.
function showFormState(changed) {
  $("#saveButton").prop("disabled", !changed || isSaving);
  $("#cancelButton").prop("disabled", !changed);
  $(".osmbc-save-bar, .osmbc-save-bar-spacer").toggleClass("d-none", !changed);
  $("#noTranslationButton").toggleClass("invisible", changed).toggleClass("visible", !changed);
  if (changed) {
    $(window).on("beforeunload", unloadWindowWarning);
  } else {
    $(window).off("beforeunload", unloadWindowWarning);
  }
}

// Phones: the fields for blog, category and predecessor instead of the text
// (placementSummary in article_mixin.pug), until the page is loaded again
function showPlacementFields() {
  $("#placementSummary").removeClass("d-flex").addClass("d-none");
  $("#placementFields").removeClass("d-none");
}

function showHideUnpublishReason() {
  const c = $("#categoryEN").val();
  const b = $("#blog").val();

  let hidden = true;
  if (c === "--unpublished--") hidden = false;
  if (b === "Trash") hidden = false;

  if (hidden) {
    $("#unpublishReasonRow").addClass("d-none");
  } else {
    $("#unpublishReasonRow").removeClass("d-none");
  }
}


function redrawFunc(redraw) {
  let k;
  $.getJSON(window.htmlroot + redraw, function (json) {
    for (k in json) {
      // only parts of the page, named by their id
      if (!k.startsWith("#")) continue;
      $(k).html(json[k]);
      fitToContentIn(k);
      showCommentTimes(k);
    }
  });
}
// This Function calls "call" url, if given
// after that it callse the "redraw" url, parses
// the json and redraws it content in the html
function callAndRedraw(call, redraw) {
  if (call) {
    $.post(window.htmlroot + call, function() { redrawFunc(redraw); });
  } else {
    redrawFunc(redraw);
  }
}

function disableUnchanged() {
  window.activeLanguages.forEach(function(lang) {
    const field = document.getElementById("markdown" + lang);
    if (field && !isFieldChanged(field)) {
      const fields = $("#markdown" + lang + ", #old_markdown" + lang).filter(":enabled");
      fields.prop("disabled", true);
      notSentFields.push(...fields.toArray());
    }
  });
  $(window).off("beforeunload", unloadWindowWarning);
}

// Sends a comment form (data-submit buttons in commentArea.pug) and redraws
// the comment area when the server answers "OK" (plain text).
function submitAndRedraw(form, redraw) {
  const jqForm = $(form);
  $.post(jqForm.attr("action"), jqForm.serialize(), function (data) {
    if (data === "OK" && redraw) redrawFunc(redraw);
  }, "text").fail(function(err) { console.error(err); });
}


function setNoTranslation() {
  const f = $("#noTranslationForm");
  if (f.length > 0) {
    f.submit();
  }
}



// Jumps to the list of the articles with the same links at once: during
// Bootstrap's smooth scrolling the page may still grow (link check), and the
// scrolling would end above the list. After a jump the browser keeps the
// list in place.
function jumpToDuplicates(event) {
  event.preventDefault();
  document.getElementById("doublettes").scrollIntoView({ behavior: "instant" });
}

// Shows on every control of this language pair whether a translation runs:
// all are inactive then, the ones of the running service show the spinner.
function markTranslationRunning(langFrom, langTo, service, running) {
  $(".translate" + langFrom + langTo).each(function() {
    const control = $(this);
    const spinning = running && control.data("service") === service;
    control.toggleClass("disabled", running).attr("aria-disabled", running ? "true" : null);
    control.find(".translateLabel").toggleClass("d-none", spinning);
    control.find(".translateWait").toggleClass("d-none", !spinning);
  });
}

function markTranslationDone(langFrom, langTo, service) {
  $(".translate" + langFrom + langTo).addClass("d-none");
  $(".translateDone" + langFrom + langTo + "." + service).removeClass("d-none");
}

// At the text field, not in the menu: the menu closes with the click.
// An empty text removes the message.
function showTranslationError(langTo, text) {
  $("#translateError" + langTo).text(text).toggleClass("d-none", text === "");
}

// The server's own reason is plain text; anything else (error page of a
// proxy, login page after the session has expired) is not for the reader.
function isPlainText(jqXHR) {
  return (jqXHR.getResponseHeader("Content-Type") || "").startsWith("text/plain");
}

function requestTranslation(langFrom, langTo, service) {
  function failed(reason) {
    showTranslationError(langTo, "Translation from " + langFrom + " failed: " + reason);
  }
  showTranslationError(langTo, "");
  markTranslationRunning(langFrom, langTo, service, true);
  const target = window.htmlroot + "/article/translate/" + service + "/" + langFrom.toLowerCase() + "/" + langTo.toLowerCase();
  $.post(target, { text: document.getElementById("markdown" + langFrom).value }, null, "text")
    .always(function() { markTranslationRunning(langFrom, langTo, service, false); })
    .done(function (translation, status, jqXHR) {
      if (!isPlainText(jqXHR)) return failed("please reload the page, you may have to log in again.");
      markTranslationDone(langFrom, langTo, service);
      $("#markdown" + langTo).val(translation).trigger("change");
    })
    .fail(function (jqXHR) {
      failed((isPlainText(jqXHR) && jqXHR.responseText) || "the server refused or did not answer, please try again later.");
    });
}

// DeepL without API key: only opens their page, the result is copied by hand
function openDeeplPage(langFrom, langTo) {
  const text = document.getElementById("preview" + langFrom).innerText;
  window.open("https://www.deepl.com/translator#" + langFrom + "/" + langTo + "/" + text, "_blank");
  markTranslationDone(langFrom, langTo, "deepl");
}

// Click on a control with data-translate-from, -to (one language, or several
// separated by comma) and data-service.
function startTranslation(event) {
  event.preventDefault();
  const control = $(this);
  if (control.hasClass("disabled")) return;
  const langFrom = control.data("translate-from");
  const service = control.data("service");
  control.data("translate-to").split(",").forEach(function(langTo) {
    if (service === "deepl") openDeeplPage(langFrom, langTo);
    else requestTranslation(langFrom, langTo, service);
  });
}



// First Draft: the server asks Claude for a summary of the link and saves
// it into the markdown of the language as user ClaudeAI; the page shows it
// as the saved state, so the editor's next save is a change on top of it
function firstDraft(event) {
  event.preventDefault();
  const item = $(this);
  const lang = item.data("lang");
  const url = item.data("url");
  const markdown = $("#markdown" + lang);
  const oldMarkdown = $("#old_markdown" + lang);
  if (item.hasClass("disabled")) return false;
  if (markdown.val() !== "" && !window.confirm("Markdown " + lang + " is not empty, replace it?")) return false;
  const sameLang = $(".firstDraftItem").filter(function() { return $(this).data("lang") === lang; });
  sameLang.addClass("disabled");
  item.find(".firstDraftDone, .firstDraftError").addClass("d-none");
  item.find(".firstDraftWait").removeClass("d-none");
  const target = window.htmlroot + "/article/" + encodeURIComponent(item.data("article")) + "/firstdraft/" + encodeURIComponent(lang);
  $.post(target, { url: url, old: oldMarkdown.val() }, function (draft) {
    item.find(".firstDraftWait").addClass("d-none");
    item.find(".firstDraftDone").removeClass("d-none");
    oldMarkdown.val(draft.markdown);
    markdown.val(draft.markdown).trigger("change");
    // the model that answered, it can differ from the configured one
    $("#markdown" + lang + "_draftModel").text("Draft by " + draft.modelName).removeClass("d-none");
  }, "json").fail(function (jqXHR) {
    item.find(".firstDraftWait").addClass("d-none");
    item.find(".firstDraftError").removeClass("d-none");
    item.attr("title", url + "\n" + (jqXHR.responseText || "First Draft failed"));
    sameLang.removeClass("disabled");
  });
  return false;
}
