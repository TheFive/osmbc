/**
 * Reads a comment index from a request (string) or from code (number).
 * @param {number|string} value the index
 * @returns {number|null} the whole number, or null if it is none
 */
export function parseCommentIndex(value) {
  if (typeof value === "number") return Number.isInteger(value) ? value : null;
  if (typeof value !== "string" || !/^-?\d+$/.test(value.trim())) return null;
  return parseInt(value, 10);
}
