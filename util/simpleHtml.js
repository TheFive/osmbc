import sanitizeHtml from "sanitize-html";

const LINK_SCHEMES = ["http", "https", "mailto"];

/**
 * Reduces a text with HTML, written by an admin or taken from a blog, to
 * simple HTML: paragraph (with align), line break, link, bold and italic.
 * Of other tags only the text stays; scripts and handlers go.
 * @param {*} html the text; missing = ""
 * @returns {string} HTML that can be printed unescaped
 */
export function simpleHtml(html) {
  if (typeof html !== "string") return "";
  return sanitizeHtml(html, {
    allowedTags: ["p", "br", "a", "b", "strong", "i", "em"],
    allowedAttributes: { p: ["align"], a: ["href", "title", "target", "rel"] },
    allowedSchemes: LINK_SCHEMES
  });
}

/**
 * Reduces a configured flag or emoji to an image or plain text.
 * @param {*} html an `<img>` tag, a character or a text; missing = ""
 * @returns {string} HTML that can be printed unescaped
 */
export function imageOrText(html) {
  if (html === undefined || html === null) return "";
  return sanitizeHtml(String(html), {
    allowedTags: ["img"],
    allowedAttributes: { img: ["src", "alt", "title", "width", "height"] },
    allowedSchemes: ["http", "https", "data"]
  });
}

/**
 * Turns the target of a help menu entry into a link address.
 * @param {*} target `http(s)://…` or `~/path` (a path inside this OSMBC)
 * @param {string} htmlRoot the path prefix of this OSMBC
 * @returns {string|undefined} the address, undefined if it is neither
 */
export function helpMenuHref(target, htmlRoot) {
  if (typeof target !== "string") return undefined;
  if (target.startsWith("~/")) return htmlRoot + target.substring(1);
  return /^https?:\/\//i.test(target) ? target : undefined;
}
