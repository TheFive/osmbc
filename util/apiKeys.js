import config from "../config.js";

/** What a shared key of the setting `apiKeys` can be allowed to do. */
export const API_RIGHTS = ["monitor", "export", "sync"];

// One entry of apiKeys: { name, allow } or { problem }.
// Old form: only the name, the key may do everything.
function readEntry(value) {
  if (typeof value === "string" && value !== "") return { name: value, allow: API_RIGHTS, oldForm: true };
  if (!value || typeof value !== "object") return { problem: "has no name" };
  if (typeof value.name !== "string" || value.name === "") return { problem: "has no name" };
  const wanted = [].concat(value.allow ?? []);
  const unknown = wanted.filter((right) => !API_RIGHTS.includes(right));
  const allow = API_RIGHTS.filter((right) => wanted.includes(right));
  let problem;
  if (unknown.length > 0) problem = "has an unknown right in allow: " + unknown.join(", ");
  else if (allow.length === 0) problem = "has no right in allow";
  return { name: value.name, allow, problem };
}

/**
 * Reads the setting `apiKeys`. An entry is `<key>: { name, allow }`; the old
 * form `<key>: <name>` still works and allows everything.
 * @param {object} setting key → entry
 * @returns {{keys: Map<string, {name: string, allow: string[]}>, problems: string[]}}
 *   the usable keys, and what the admin should repair (never with the key itself)
 */
export function readApiKeys(setting) {
  const keys = new Map();
  const problems = [];
  Object.entries(setting ?? {}).forEach(([key, value], index) => {
    const { name, allow, oldForm, problem } = readEntry(value);
    const entry = `apiKeys entry ${index + 1}` + (name ? ` (${name})` : "");
    if (name) keys.set(key, { name, allow });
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
