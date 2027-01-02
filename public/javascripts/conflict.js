// Conflict page (views/article/conflict.pug): copy buttons and local times.
(function () {
  // "17:49" for today, else with the date
  document.querySelectorAll("time[data-short-time]").forEach(function (element) {
    const date = new Date(element.dateTime);
    const time = date.toLocaleTimeString(undefined, { timeStyle: "short" });
    const isToday = date.toDateString() === new Date().toDateString();
    const day = isToday ? "today" : date.toLocaleDateString(undefined, { dateStyle: "medium" });
    element.textContent = day + " at " + time;
  });

  // no clipboard access: the text is selected, the user copies it
  function selectText(element) {
    const range = document.createRange();
    range.selectNodeContents(element);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }

  document.querySelectorAll("[data-copy-from]").forEach(function (button) {
    button.addEventListener("click", async function () {
      const source = document.querySelector(button.dataset.copyFrom);
      try {
        await navigator.clipboard.writeText(source.textContent);
        button.textContent = "Copied";
      } catch (err) {
        selectText(source);
        button.textContent = document.execCommand("copy") ? "Copied" : "Selected, please copy";
      }
    });
  });
})();
