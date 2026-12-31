import configModule from "./config.js";

/**
 * The hint for guests below the field "Submission" of the page "Submit a
 * link" (admin config `guestcollecthint`, one plain text per language).
 * @param {string} lang language id of the guest
 * @returns {string} the text in that language, else the English one; empty
 *   if neither is configured, then the page shows no hint
 */
export function guestCollectHint(lang) {
  const texts = configModule.getConfig("guestcollecthint");
  return (texts[lang] || texts.EN || "").trim();
}
