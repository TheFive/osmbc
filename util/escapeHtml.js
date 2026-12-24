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
