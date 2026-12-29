import config from "../config.js";

/** What a shared key of the setting `apiKeys` can be allowed to do. */
export const API_RIGHTS = ["monitor", "export", "sync"];

// Name and rights of one entry: { name, allow } or { problem }.
// Old form: only the name, the key may do everything.
function readEntry(value, label) {
  if (typeof value === "string" && value !== "") return { name: value, allow: API_RIGHTS, oldForm: true };
  if (!value || typeof value !== "object") return { problem: "has no name" };
  const entryName = value.name ?? label;
  if (typeof entryName !== "string" || entryName === "") return { problem: "has no name" };
  const wanted = [].concat(value.allow ?? []);
  const unknown = wanted.filter((right) => !API_RIGHTS.includes(right));
  const allow = API_RIGHTS.filter((right) => wanted.includes(right));
  let problem;
  if (unknown.length > 0) problem = "has an unknown right in allow: " + unknown.join(", ");
  else if (allow.length === 0) problem = "has no right in allow";
  return { name: entryName, allow, problem };
}

// The key of an entry: its `key` (then the name of the entry is only a
// label), else the name of the entry.
function readKey(entryKey, value) {
  if (!value || typeof value !== "object" || !("key" in value)) return { key: entryKey };
  if (typeof value.key !== "string" || value.key === "") return { label: entryKey, keyProblem: "has a key that is no text, it is not accepted" };
  return { key: value.key, label: entryKey };
}

/**
 * Reads the setting `apiKeys`. An entry is `<label>: { key, name, allow }`
 * (name can be left out, then it is the label) or `<key>: { name, allow }`;
 * the old form `<key>: <name>` still works and allows everything.
 * @param {object} setting the entries
 * @returns {{keys: Map<string, {name: string, allow: string[]}>, problems: string[]}}
 *   the usable keys, and what the admin should repair (never with the key itself)
 */
export function readApiKeys(setting) {
  const keys = new Map();
  const problems = [];
  Object.entries(setting ?? {}).forEach(([entryKey, value], index) => {
    const { key, label, keyProblem } = readKey(entryKey, value);
    const { name, allow, oldForm, problem } = readEntry(value, label);
    const entry = `apiKeys entry ${index + 1}` + (name ? ` (${name})` : "");
    if (keyProblem) problems.push(`${entry} ${keyProblem}`);
    else if (keys.has(key)) problems.push(`${entry} has the key of another entry, only the first one counts`);
    else if (name) keys.set(key, { name, allow });
    if (problem) problems.push(`${entry} ${problem}. Possible: ${API_RIGHTS.join(", ")}`);
    if (oldForm) problems.push(`${entry} may do everything. Limit it with { name: ${name}, allow: [${API_RIGHTS.join(", ")}] }`);
  });
  return { keys, problems };
}

/**
 * Finds a shared key of the configuration.
 * @param {string} key the key of a request
 * @returns {{name: string, allow: string[]}|undefined} undefined for an unknown key
 */
export function findApiKey(key) {
  return readApiKeys(config.getValue("apiKeys", { mustExist: true })).keys.get(key);
}

/**
 * The names of all shared keys. Writes through the API carry them as author.
 * @returns {string[]} the names
 */
export function getApiKeyNames() {
  const { keys } = readApiKeys(config.getValue("apiKeys", { default: {} }));
  return [...keys.values()].map((entry) => entry.name);
}

/** Warns in the log about keys without (valid) rights, called at the start. */
export function logApiKeyProblems() {
  const { problems } = readApiKeys(config.getValue("apiKeys", { mustExist: true }));
  problems.forEach((problem) => config.logger.warn(problem));
}
