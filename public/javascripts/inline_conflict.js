// Inline editors of the blog views (blog_mixin.pug): what happens when a save
// is refused because the stored text is no longer the one the page knows, and
// keeping the page itself up to date.
window.inlineConflict = (function () {
  const SAVED_AT = "osmbcArticleSavedAt";
  // texts sent without getting an answer, per editor: the server may have
  // stored them
  const unanswered = {};
  let ownSaveAt = null;

  const field = (name, id, column) => document.getElementById(column + name + id);
  const isSameText = (a, b) => a.replace(/\r\n/g, "\n").trim() === b.replace(/\r\n/g, "\n").trim();

  function rememberUnanswered(id, column, text) {
    (unanswered[column + id] ||= []).push(text);
  }

  // whether the stored text is one this editor sent itself, the answer got lost
  function isOwnUnanswered(id, column, savedText) {
    return (unanswered[column + id] || []).some((text) => isSameText(text, savedText));
  }

  function forgetUnanswered(id, column) {
    delete unanswered[column + id];
  }

  // "today at 17:49", other days with the date
  function timeText(timestamp) {
    const date = new Date(timestamp);
    const isToday = date.toDateString() === new Date().toDateString();
    const day = isToday ? "today" : date.toLocaleDateString(undefined, { dateStyle: "medium" });
    return day + " at " + date.toLocaleTimeString(undefined, { timeStyle: "short" });
  }

  function whoText(conflict) {
    const when = conflict.changedAt ? " " + timeText(conflict.changedAt) : "";
    if (conflict.byUser) return "Not saved: you changed this text" + when + ".";
    if (conflict.byTranslator) return "Not saved: this text was translated automatically" + when + ".";
    if (conflict.changedBy) return "Not saved: " + conflict.changedBy + " changed this text" + when + ".";
    return "Not saved: this text was changed in the meantime.";
  }

  function element(tag, className, text) {
    const result = document.createElement(tag);
    result.className = className;
    if (text) result.textContent = text;
    return result;
  }

  function button(name, className, text, action) {
    const result = element("button", "btn " + className, text);
    result.type = "button";
    result.dataset.inlineConflictAction = name;
    result.addEventListener("click", action);
    return result;
  }

  const box = (id, column) => field("inlineConflict", id, column);
  const isShown = (id, column) => box(id, column) !== null;

  function close(id, column) {
    if (!isShown(id, column)) return;
    box(id, column).remove();
    field("inlineSave", id, column).disabled = false;
  }

  // the page now knows the stored text; the field stays as it is
  function acceptSavedText(id, column, conflict) {
    field("oldMarkdown", id, column).value = conflict.saved;
    window.setSavedPreview(id, column, conflict.saved);
    window.updateMarker(id, column, conflict.state);
    forgetUnanswered(id, column);
    close(id, column);
  }

  function loadSavedText(id, column, conflict) {
    acceptSavedText(id, column, conflict);
    field("markdown", id, column).value = conflict.saved;
    window.onchangeMarkdown(id, column);
    window.inlineStatus(id, column, "", "d-none");
    window.markUnsaved(id, column);
    field("markdown", id, column).focus();
  }

  // only if the copy worked: the own text is nowhere else
  async function copyAndLoad(id, column, conflict, copyButton) {
    const text = field("markdown", id, column);
    let copied = true;
    try {
      await navigator.clipboard.writeText(text.value);
    } catch (err) {
      text.select();
      copied = document.execCommand("copy");
    }
    if (copied) loadSavedText(id, column, conflict);
    else copyButton.textContent = "Copy failed, please copy the text yourself";
  }

  function saveMine(id, column, conflict) {
    acceptSavedText(id, column, conflict);
    window.saveInlineEditor(id, column, true);
  }

  // Shows who changed the text, the stored text and the ways out. The own text
  // stays in the field. Overwriting is offered only for an own earlier save.
  function show(id, column, conflict) {
    close(id, column);
    const own = conflict.byUser;
    const result = element("div", "alert alert-warning mt-2");
    result.id = column + "inlineConflict" + id;
    result.append(
      element("strong", "d-block", whoText(conflict)),
      element("div", "mt-2", "Saved now:"),
      element("div", "border rounded bg-white p-2 osmbc-conflict-text", conflict.saved || "(empty)"),
      element("div", "mt-2", "Your text is still in the field above. " + (own
        ? "Save it, or go on with the saved text."
        : "Copy it, go on with the saved text and add what is missing."))
    );
    const buttons = element("div", "d-flex flex-wrap gap-2 justify-content-end mt-2");
    if (own) {
      buttons.append(
        button("load", "btn-outline-secondary", "Load saved text", () => loadSavedText(id, column, conflict)),
        button("save", "btn-primary", "Save my text", () => saveMine(id, column, conflict))
      );
    } else {
      const copyButton = button("copy", "btn-primary", "Copy my text, load saved text", () => copyAndLoad(id, column, conflict, copyButton));
      buttons.append(copyButton);
    }
    result.append(buttons);
    result.conflict = conflict;
    field("markdown", id, column).insertAdjacentElement("afterend", result);
    // Save would send the same outdated state again
    field("inlineSave", id, column).disabled = true;
    window.inlineStatus(id, column, "not saved", "text-bg-danger");
  }

  // Cancel goes back to the stored text, not to the outdated one
  function cancel(id, column) {
    if (isShown(id, column)) acceptSavedText(id, column, box(id, column).conflict);
  }

  /**
   * A save was refused with 409.
   * @returns {string} "saved": the stored text is the one just sent;
   *   "again": the stored text is an earlier one of this editor whose answer
   *   got lost, save again; "shown": a real conflict, the user decides
   */
  function resolve(id, column, sentText, conflict) {
    if (isSameText(conflict.saved, sentText)) return "saved";
    if (isOwnUnanswered(id, column, conflict.saved)) {
      acceptSavedText(id, column, conflict);
      return "again";
    }
    show(id, column, conflict);
    return "shown";
  }

  function readSavedAt() {
    try { return Number(window.localStorage.getItem(SAVED_AT)) || 0; } catch (e) { return 0; }
  }

  function noteOwnSave() {
    ownSaveAt = Date.now();
    try { window.localStorage.setItem(SAVED_AT, String(ownSaveAt)); } catch (e) {}
  }

  function hasUnsavedText() {
    return Array.from(document.querySelectorAll("form[id*='EditArticle']")).some(function (form) {
      return !isSameText(form.elements.markdown.value, form.elements.oldMarkdown.value);
    });
  }

  // Back shows the page as it was when it was left. If an article was saved
  // since it was loaded (article_view.js, other blog view) load it again.
  window.addEventListener("pageshow", function (event) {
    const navigation = performance.getEntriesByType("navigation")[0];
    const isBack = event.persisted || (navigation && navigation.type === "back_forward");
    const state = history.state || {};
    if (!isBack || !state.osmbcLoadedAt) {
      history.replaceState({ ...state, osmbcLoadedAt: Date.now() }, "");
      return;
    }
    const savedAt = readSavedAt();
    // a page kept in memory knows its own saves
    if (savedAt <= state.osmbcLoadedAt || (event.persisted && savedAt === ownSaveAt)) return;
    if (!hasUnsavedText()) location.reload();
  });

  return { resolve, isShown, cancel, rememberUnanswered, forgetUnanswered, noteOwnSave };
})();
