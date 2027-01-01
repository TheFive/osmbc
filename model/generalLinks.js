// General links that say nothing about a duplicate: the admin configuration
// "ignoreforsearch" ("Not a Duplicate Link", docs/admin-config.md). Collect
// page, article search and article page compare links with it in the same way.

import configModule from "./config.js";

/**
 * A link as it is compared: http and https, with and without the slash at the
 * end are the same link for the full text search, so they are the same here.
 * @param {string} link the address, e.g. "https://example.org/news/"
 * @returns {string} e.g. "example.org/news"
 */
export function comparableLink(link) {
  const address = link.replace(/^https?:\/\//, "");
  // no /\/+$/ here: its time grows with the square of the number of slashes
  let end = address.length;
  while (end > 0 && address[end - 1] === "/") end--;
  return address.slice(0, end);
}

/**
 * The links of the configuration. Without "- " in front of the lines (as in
 * data/ignoreforsearch.yaml) YAML reads all of them as one text, so entries
 * are split at white space.
 * @returns {function(string): boolean} tells whether a whole link is listed
 */
export function generalLinkFilter() {
  const entries = [configModule.getConfig("ignoreforsearch")].flat().filter((entry) => typeof entry === "string");
  const general = new Set(entries.flatMap((entry) => entry.split(/\s+/)).filter(Boolean).map(comparableLink));
  return (link) => general.has(comparableLink(link));
}
