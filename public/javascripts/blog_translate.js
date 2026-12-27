/* global bootstrap */

// Dialog "Translate Blog" (views/blog/blog_translate.pug, BLOG-11): choose
// the source language, start the translation into one or more languages. The
// server does the work (model/translationRuns.js); the open dialog keeps
// asking for the state, so it also shows what somebody else has started. The
// page is reloaded when the dialog closes after a run has ended.

(function () {
  const dialog = document.getElementById("translateDialog");
  if (!dialog) return;

  const POLL_ACTIVE_MS = 2000;
  const POLL_IDLE_MS = 5000;
  const blogUrl = window.htmlroot + "/blog/" + encodeURIComponent(dialog.dataset.blog);
  const serviceField = document.getElementById("translateService");
  const sourceField = document.getElementById("translateFrom");
  const rows = document.getElementById("translateRows");
  const lockedNote = document.getElementById("translateLocked");
  // end of the last run per pair when the dialog first saw it
  const firstSeenEnd = new Map();
  // answers to a refused start, per pair, until the next try or the dialog closes
  const refused = new Map();
  let sources = [];
  let pageOutdated = false;
  let open = false;
  let timer = null;

  const keyOf = (pair) => pair.from + "-" + pair.to;
  const isActive = (run) => !!run && (run.state === "waiting" || run.state === "running");
  const hasProblem = (run) => !!run && (run.state === "stopped" || run.state === "interrupted" || (run.state === "done" && run.failed > 0));

  function statusText(pair) {
    const run = pair.run;
    if (!isActive(run) && !pair.count && refused.has(keyOf(pair))) return "";
    if (isActive(run) && run.state === "waiting") return "Waiting";
    if (isActive(run)) return "Translating …" + (run.total ? " " + (run.translated + run.failed) + " of " + run.total : "");
    return pair.count ? pair.count + " to translate" : "nothing to translate";
  }

  function resultText(run) {
    if (run.state === "stopped") return "Stopped: " + run.message;
    if (run.state === "interrupted") return "Interrupted by a restart of the server";
    return run.translated + " translated" + (run.failed ? ", " + run.failed + " failed" : "");
  }

  const shortTime = (time) => new Date(time).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" });

  // who, with what and when: of the active run, else of the last one
  function runText(pair) {
    const run = pair.run;
    if (isActive(run)) return "Started: " + [run.service, run.user, shortTime(run.queuedAt)].join(" · ");
    if (refused.has(keyOf(pair))) return "Not started: " + refused.get(keyOf(pair)).reason;
    if (!run) return "";
    return "Last: " + [resultText(run), run.service, run.user, shortTime(run.finishedAt)].join(" · ");
  }

  // what is new per row; an unchanged row is left alone, so an opened list
  // of problems stays open and the focus stays where it is
  const signature = (pair) => JSON.stringify([statusText(pair), runText(pair), !!serviceField]);

  function problemList(problems) {
    return $("<details>", { class: "small", "data-translate-problems": "" }).append(
      $("<summary>").text("What failed"),
      $("<ul>", { class: "mb-0" }).append(problems.map((problem) => $("<li>").append(
        $("<a>", { href: window.htmlroot + "/article/" + encodeURIComponent(problem.articleId) }).text(problem.title || "No title"),
        document.createTextNode(": " + problem.message)
      )))
    );
  }

  function buildRow(pair) {
    const line = $("<div>", { class: "d-flex align-items-center gap-3" }).append(
      $("<b>").text(pair.to),
      $("<span>", { class: "flex-grow-1", role: "status", "data-translate-status": "" }).text(statusText(pair))
    );
    if (pair.count && !isActive(pair.run) && serviceField) {
      line.append($("<button>", {
        type: "button",
        class: "btn btn-primary",
        "data-translate-start": "",
        "data-from": pair.from,
        "data-to": pair.to,
        "aria-label": "Translate " + pair.from + " to " + pair.to
      }).text("Translate"));
    }
    const row = $("<li>", { class: "list-group-item osmbc-translate-row", "data-translate-pair": keyOf(pair) }).append(
      line, $("<div>", { class: "small text-body-secondary", "data-translate-last": "" }).text(runText(pair)));
    if (hasProblem(pair.run) && pair.run.problems?.length) row.append(problemList(pair.run.problems));
    row[0].dataset.signature = signature(pair);
    return row[0];
  }

  function showRows() {
    const source = sources.find((s) => s.from === sourceField.value);
    const wanted = (source ? source.pairs : []).map((pair) => {
      const shown = rows.querySelector('[data-translate-pair="' + keyOf(pair) + '"]');
      return shown && shown.dataset.signature === signature(pair) ? shown : buildRow(pair);
    });
    if (wanted.length !== rows.children.length || wanted.some((row, i) => row !== rows.children[i])) rows.replaceChildren(...wanted);
  }

  // The options say where something runs or has failed. First choice: such a
  // language, else the first one of the configuration.
  function showSources() {
    const chosen = sourceField.value;
    const labels = sources.map((s) => {
      if (s.pairs.some((pair) => isActive(pair.run))) return s.from + " · running";
      return s.pairs.some((pair) => hasProblem(pair.run)) ? s.from + " · failed" : s.from;
    });
    const options = sources.map((s, i) => new Option(labels[i], s.from));
    const changed = options.length !== sourceField.options.length || options.some((o, i) => o.text !== sourceField.options[i].text);
    if (changed) sourceField.replaceChildren(...options);
    const noted = sources.find((s, i) => labels[i] !== s.from) || sources[0];
    if (sources.some((s) => s.from === chosen)) sourceField.value = chosen;
    else if (noted) sourceField.value = noted.from;
  }

  // A refused pair may not be offered any more (language closed meanwhile):
  // its row stays, so the reason can be read.
  function withRefused(offered) {
    const all = offered.map((source) => ({ from: source.from, pairs: [...source.pairs] }));
    for (const { from, to } of refused.values()) {
      let source = all.find((s) => s.from === from);
      if (!source) all.push(source = { from, pairs: [] });
      if (!source.pairs.some((pair) => pair.to === to)) source.pairs.push({ from, to, count: 0, run: null });
    }
    return all;
  }

  function show(translation) {
    sources = withRefused(translation.sources);
    const pairs = sources.flatMap((source) => source.pairs);
    for (const pair of pairs) {
      const end = pair.run?.finishedAt;
      if (!firstSeenEnd.has(keyOf(pair))) firstSeenEnd.set(keyOf(pair), end);
      else if (end && end !== firstSeenEnd.get(keyOf(pair))) pageOutdated = true;
      if (isActive(pair.run)) refused.delete(keyOf(pair));
    }
    showSources();
    showRows();
    lockedNote.textContent = translation.locked.length ? "Not offered, closed or exported: " + translation.locked.join(", ") : "";
    return pairs.some((pair) => isActive(pair.run));
  }

  function showConnection(lost) {
    document.getElementById("translateLost").classList.toggle("d-none", !lost);
  }

  function refresh() {
    clearTimeout(timer);
    const again = (delay) => {
      clearTimeout(timer);
      if (open) timer = setTimeout(refresh, delay);
    };
    jQuery.ajax({ url: blogUrl + "/translations", dataType: "json" })
      .done((translation) => {
        showConnection(false);
        again(show(translation) ? POLL_ACTIVE_MS : POLL_IDLE_MS);
      })
      .fail(() => {
        showConnection(true);
        again(POLL_ACTIVE_MS);
      });
  }

  function start(button) {
    const { from, to } = button.dataset;
    const key = keyOf({ from, to });
    button.disabled = true;
    refused.delete(key);
    const parts = ["translate", serviceField.value, from, to].map(encodeURIComponent);
    jQuery.ajax({ url: blogUrl + "/" + parts.join("/"), method: "POST", dataType: "json" })
      .done(refresh)
      .fail((xhr) => {
        button.disabled = false;
        if (xhr.status !== 400 && xhr.status !== 409) return showConnection(true);
        refused.set(key, { from, to, reason: xhr.responseText });
        showRows();
        // somebody else may have started it: show who and when
        refresh();
      });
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
  sourceField.addEventListener("change", showRows);
  dialog.addEventListener("click", (event) => {
    if (event.target.closest("[data-translate-reload]")) return window.location.reload();
    const button = event.target.closest("[data-translate-start]");
    if (button) start(button);
  });
  dialog.addEventListener("show.bs.modal", () => {
    open = true;
    refresh();
  });
  dialog.addEventListener("hidden.bs.modal", () => {
    open = false;
    refused.clear();
    clearTimeout(timer);
    if (pageOutdated) window.location.reload();
  });
})();
