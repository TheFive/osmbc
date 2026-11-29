// Help bot chat page (views/helpbot.pug): sends the question with the
// earlier turns of this page to /helpbot/ask and shows the answer. The
// conversation is kept only in this page.

(function () {
  const form = document.getElementById("helpBotForm");
  if (!form) return;
  const conversation = document.getElementById("helpBotConversation");
  const questionField = document.getElementById("helpBotQuestion");
  const askButton = document.getElementById("helpBotAsk");
  const newButton = document.getElementById("helpBotNew");
  const wait = document.getElementById("helpBotWait");
  const error = document.getElementById("helpBotError");
  let history = [];

  function showError(text) {
    error.textContent = text;
    error.classList.toggle("d-none", !text);
  }

  function busy(on) {
    askButton.disabled = on;
    questionField.disabled = on;
    wait.classList.toggle("d-none", !on);
  }

  function addQuestion(text) {
    const item = document.createElement("div");
    item.className = "osmbc-helpbot-question align-self-end";
    item.textContent = text;
    conversation.appendChild(item);
    return item;
  }

  function addAnswer(result) {
    const item = document.createElement("div");
    item.className = "osmbc-helpbot-answer";
    // HTML rendered on the server from the bot's Markdown (raw HTML off)
    item.innerHTML = result.html;
    const footer = document.createElement("div");
    footer.className = "text-muted small mt-1";
    footer.textContent = result.footer;
    item.appendChild(footer);
    addFeedback(item, result.id);
    conversation.appendChild(item);
    item.scrollIntoView({ block: "start" });
  }

  // feedback under an answer (only if the server stores it): rating,
  // reasons for a 👎, a comment; sending again replaces the feedback
  const feedbackTemplate = document.getElementById("helpBotFeedbackTemplate");
  const feedbackUrl = form.dataset.askUrl.replace(/\/ask$/, "/feedback");

  function addFeedback(item, id) {
    if (!feedbackTemplate || !id) return;
    const box = feedbackTemplate.content.firstElementChild.cloneNode(true);
    const details = box.querySelector(".osmbc-helpbot-details");
    const reasons = box.querySelector(".osmbc-helpbot-reasons");
    const thanks = box.querySelector(".osmbc-helpbot-thanks");
    let rating = null;
    box.querySelectorAll(".osmbc-helpbot-rate").forEach(function (button) {
      button.addEventListener("click", function () {
        rating = button.dataset.rating;
        box.querySelectorAll(".osmbc-helpbot-rate").forEach(function (b) {
          const on = (b === button);
          b.setAttribute("aria-pressed", on ? "true" : "false");
          b.classList.toggle("active", on);
        });
        reasons.classList.toggle("d-none", rating !== "down");
        details.classList.remove("d-none");
        thanks.classList.add("d-none");
      });
    });
    box.querySelector(".osmbc-helpbot-send").addEventListener("click", function () {
      const chosen = Array.from(reasons.querySelectorAll("input:checked")).map(function (c) { return c.value; });
      fetch(feedbackUrl, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ id: id, rating: rating, reasons: (rating === "down") ? chosen : [], comment: box.querySelector(".osmbc-helpbot-comment").value })
      })
        .then(function (response) {
          if (!response.ok) return response.json().catch(function () { return {}; }).then(function (data) { throw new Error(data.error || "Feedback not saved (" + response.status + ")."); });
          details.classList.add("d-none");
          thanks.classList.remove("d-none");
          showError("");
        })
        .catch(function (err) { showError(err.message); });
    });
    item.appendChild(box);
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    const question = questionField.value.trim();
    if (!question) return;
    showError("");
    const shown = addQuestion(question);
    busy(true);
    fetch(form.dataset.askUrl, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ question: question, history: history })
    })
      .then(function (response) {
        return response.json().catch(function () { return {}; }).then(function (data) {
          if (!response.ok) throw new Error(data.error || "The help bot could not answer (" + response.status + ").");
          return data;
        });
      })
      .then(function (data) {
        history = history.concat([{ role: "user", content: question }, { role: "assistant", content: data.answer }]);
        questionField.value = "";
        addAnswer(data);
      })
      .catch(function (err) {
        // the question stays in the field, so it can be sent again
        shown.remove();
        showError(err.message || "The help bot can't be reached.");
      })
      .finally(function () {
        busy(false);
        questionField.focus();
      });
  });

  newButton.addEventListener("click", function () {
    history = [];
    conversation.textContent = "";
    showError("");
    questionField.value = "";
    questionField.focus();
  });
})();
