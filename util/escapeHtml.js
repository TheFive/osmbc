/**
 * Escapes text for use in HTML, as element content or inside a quoted
 * attribute. Needed wherever code builds HTML that a view prints unescaped
 * (`!{…}`) and that contains text typed by users.
 * @param {*} text the text, converted with String()
 * @returns {string} HTML that shows exactly this text
 */
export function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Writes data as a JavaScript value for a script block of a view, e.g.
 * `var categories = !{scriptJson(categories)};` (available in all views).
 * Use it without quotes around it and without JSON.parse. JSON.stringify
 * alone is not enough: a text may contain the end tag of the block.
 * @param {*} data anything JSON.stringify accepts
 * @returns {string} JavaScript source, "undefined" for undefined
 */
export function scriptJson(data) {
  return String(JSON.stringify(data)).replace(/</g, "\\u003c");
}
