/* global bootstrap */

// Dialog "Translate Blog" (views/blog/blog_translate.pug, BLOG-11). A tap
// queues a language pair; the pairs run one after the other, because two
// runs on the same blog disturb each other (version conflicts). The page
// is reloaded once, when the dialog is closed after a translation.

(function () {
  const dialog = document.getElementById("translateDialog");
  if (!dialog) return;

  const queue = [];
  let running = false;
  let connectionLost = false;
  let pageOutdated = false;

  const buttonOf = (row) => row.querySelector("[data-translate-start]");

  function showStatus(row, text, spinner) {
    const status = row.querySelector("[data-translate-status]");
    status.textContent = text;
    if (!spinner) return;
    const icon = document.createElement("span");
    icon.className = "spinner-border spinner-border-sm me-2";
    icon.setAttribute("aria-hidden", "true");
    status.prepend(icon);
  }

  function offerAgain(row) {
    const button = buttonOf(row);
    button.textContent = "Try again";
    button.classList.remove("d-none");
  }

  function showResult(row, result) {
    pageOutdated = true;
    if (result.failed === 0) return showStatus(row, result.translated + " translated");
    showStatus(row, result.translated + " translated, " + result.failed + " failed");
    offerAgain(row);
  }

  // No answer (proxy timeout, no network, login page instead of an answer):
  // the server may still translate, so nothing else is started.
  function showConnectionLost(row) {
    connectionLost = true;
    pageOutdated = true;
    showStatus(row, "no answer");
    for (const waiting of queue.splice(0)) showStatus(waiting.row, "not started");
    dialog.querySelectorAll("[data-translate-start]").forEach((button) => { button.disabled = true; });
    const message = document.getElementById("translateLost");
    message.classList.remove("d-none");
    message.scrollIntoView({ block: "nearest" });
  }

  function showFailure(row, xhr) {
    if ([0, 200, 502, 503, 504].includes(xhr.status)) return showConnectionLost(row);
    // texts translated before the error are saved
    pageOutdated = true;
    const known = xhr.status === 400 || xhr.status === 409;
    showStatus(row, "Stopped: " + (known ? xhr.responseText : "error " + xhr.status));
    offerAgain(row);
  }

  function runNext() {
    if (running || queue.length === 0) return;
    const { row, service } = queue.shift();
    running = true;
    showStatus(row, "Translating …", true);
    const url = [window.htmlroot + "/blog", dialog.dataset.blog, "translate", service, row.dataset.from, row.dataset.to];
    jQuery.ajax({ url: url.map((part, i) => i === 0 ? part : encodeURIComponent(part)).join("/"), method: "POST", dataType: "json" })
      .done((result) => showResult(row, result))
      .fail((xhr) => showFailure(row, xhr))
      .always(() => {
        running = false;
        runNext();
      });
  }

  function start(button) {
    const row = button.closest("[data-translate-pair]");
    button.classList.add("d-none");
    showStatus(row, "Waiting");
    queue.push({ row: row, service: document.getElementById("translateService").value });
    runNext();
  }

  // Phones: the menu is a side panel, it has to be gone before the dialog opens.
  function openDialog() {
    const modal = bootstrap.Modal.getOrCreateInstance(dialog);
    const panel = document.getElementById("navbarSupportedContent");
    if (!panel.classList.contains("show")) return modal.show();
    panel.addEventListener("hidden.bs.offcanvas", () => modal.show(), { once: true });
    bootstrap.Offcanvas.getOrCreateInstance(panel).hide();
  }

  document.querySelector("[data-translate-open]").addEventListener("click", openDialog);
  dialog.addEventListener("click", (event) => {
    if (event.target.closest("[data-translate-reload]")) return window.location.reload();
    const button = event.target.closest("[data-translate-start]");
    if (button) start(button);
  });
  dialog.addEventListener("hidden.bs.modal", () => {
    if (pageOutdated && !running) window.location.reload();
  });
  // leaving the page would drop the pairs that still wait
  window.addEventListener("beforeunload", (event) => {
    if (queue.length > 0 && !connectionLost) event.preventDefault();
  });
})();
