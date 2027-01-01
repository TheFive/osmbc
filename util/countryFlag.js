const REGIONAL_INDICATOR_A = 0x1F1E6;

/**
 * The flag emoji of a country. Unicode builds it from the two letters of the
 * ISO 3166-1 code, so no list of countries is needed.
 * @param {string} [countryCode] ISO code as Nominatim delivers it, e.g. "de"
 * @returns {string|undefined} the flag, or the value unchanged if it is no
 *   two-letter code
 */
export default function countryFlag(countryCode) {
  // exactly two letters, e.g. "de" or "GB"
  if (!/^[a-z]{2}$/i.test(countryCode ?? "")) return countryCode;
  const letters = [...countryCode.toLowerCase()];
  return String.fromCodePoint(...letters.map((letter) => REGIONAL_INDICATOR_A + letter.charCodeAt(0) - "a".charCodeAt(0)));
}
