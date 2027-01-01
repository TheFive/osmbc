function splitCodes(value) {
  const text = Array.isArray(value) ? value.join(",") : value ?? "";
  // commas and white space between the codes, e.g. "us, GB"
  return String(text).split(/[\s,]+/).filter((code) => code !== "");
}

/**
 * Reads the country codes of a filter setting.
 * @param {string|string[]} [value] codes separated by commas or spaces, or a list
 * @returns {string[]} the codes in lower case, as Nominatim delivers them
 */
export function countryCodes(value) {
  return splitCodes(value).map((code) => code.toLowerCase());
}

/**
 * Checks the country codes of a filter setting.
 * @param {*} value the setting
 * @returns {string|null} what is wrong, null if all are two-letter codes
 */
export function countryCodesProblem(value) {
  // exactly two letters, e.g. "us" or "GB", not "USA"
  const wrong = splitCodes(value).filter((code) => !/^[a-z]{2}$/i.test(code));
  if (wrong.length === 0) return null;
  return `must be two-letter country codes like us or gb, not ${wrong.join(", ")}`;
}
