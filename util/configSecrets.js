// Secrets of the technical configuration (passwords, API keys, webhook
// addresses) can stand in files of their own: `password: !secret db_password`
// takes the value from the file `db_password` in `secrets_directory`. Error
// texts and warnings of this module name settings and secrets, never a value.
// No imports of config.js here, this module is used before the configuration
// exists. Description: docs/config.md "Secrets in files of their own".

import fs from "fs";
import os from "os";
import path from "path";
import { CORE_SCHEMA, defineScalarTag, load as yamlLoad } from "js-yaml";

/** The value of a setting written as `!secret <name>`, not yet resolved. */
export class SecretReference {
  constructor(name) {
    this.name = name;
  }
}

/** YAML schema of the config files: the usual one and the tag `!secret`. */
export const configSchema = CORE_SCHEMA.withTags(defineScalarTag("!secret", {
  resolve: (text) => new SecretReference(text),
  identify: (data) => data instanceof SecretReference,
  represent: (data) => data.name
}));

// Settings that hold a secret, with the default name of its file.
// slacktool and apiKeys have entries of any name, see findPlainSecrets.
const secretSettings = {
  "postgres.password": "postgres_password",
  SessionSecret: "session_secret",
  "auth.openstreetmap_oauth20.clientSecret": "osm_client_secret",
  SMTP: "smtp",
  "SMTP.auth.pass": "smtp_password",
  "DeeplProConfig.authKey": "deepl_auth_key",
  "FirstDraftConfig.apiKey": "first_draft_api_key",
  "HelpBotConfig.apiKey": "help_bot_api_key"
};

function isObject(value) {
  return value !== null && typeof value === "object" && !(value instanceof SecretReference);
}

// An error text of the YAML parser contains the lines around the error, and
// with them perhaps a password. Only the reason and the position are passed on.
function parserError(err) {
  const position = err.mark ? ` (line ${err.mark.line + 1})` : "";
  return new Error((err.reason ?? "not readable as YAML") + position);
}

/**
 * Reads the text of a config file.
 * @param {string} fileName decides about the format: .yaml, .yml or .json
 * @param {string} text the content
 * @returns {object} the settings, `!secret` as SecretReference
 * @throws {Error} with a text that shows nothing of the content
 */
export function parseConfig(fileName, text) {
  if (fileName.endsWith(".json")) {
    try {
      return JSON.parse(text);
    } catch {
      throw new Error("not valid JSON");
    }
  }
  if (!fileName.endsWith(".yaml") && !fileName.endsWith(".yml")) throw new Error("Unsupported config file type: " + fileName);
  try {
    return yamlLoad(text, { schema: configSchema }) || {};
  } catch (err) {
    throw parserError(err);
  }
}

/**
 * The directory of the secret files.
 * @param {string} setting value of `secrets_directory`, `~` is the home directory
 * @param {string} configDir a relative path starts here
 * @returns {string} absolute path
 */
export function resolveSecretsDirectory(setting, configDir) {
  return path.resolve(configDir, setting.replace(/^~(?=\/|$)/, os.homedir()));
}

/**
 * Reads one secret file. Line ends at the end of the file don't count.
 * @param {string} directory absolute path of the secrets directory
 * @param {string} name name of the secret = name of the file
 * @returns {string} the secret
 * @throws {Error} for a wrong name, a missing, unreadable or empty file
 */
export function readSecret(directory, name) {
  if (!/^[\w-][\w.-]*$/.test(name)) throw new Error("the name of a secret has only letters, digits, _ - and .");
  let text;
  try {
    text = fs.readFileSync(path.join(directory, name), "utf8");
  } catch (err) {
    throw new Error(`secret ${name}: ${err.code === "ENOENT" ? "no such file" : "file not readable"} in ${directory}`);
  }
  text = text.replace(/[\r\n]+$/, "");
  if (text === "") throw new Error(`secret ${name}: the file in ${directory} is empty`);
  return text;
}

// The names below apiKeys can be the keys themselves: count them instead.
function childName(parent, key, index) {
  if (parent === "apiKeys") return `apiKeys entry ${index + 1}`;
  return parent ? `${parent}.${key}` : key;
}

// Copies the settings, onText and onReference give the new value of each text and reference
function mapSettings(value, name, onText, onReference) {
  if (value instanceof SecretReference) return onReference(value, name);
  if (typeof value === "string") return onText(value, name);
  if (!isObject(value) || value instanceof Date) return value;
  const children = Object.entries(value).map(([key, child], index) => {
    return [key, mapSettings(child, childName(name, key, index), onText, onReference)];
  });
  return Array.isArray(value) ? children.map(([, child]) => child) : Object.fromEntries(children);
}

/**
 * Replaces every `!secret <name>` by the content of its file.
 * @param {object} settings parsed technical config
 * @param {function(string): string} read gives the secret of a name or throws
 * @returns {{settings: object, problems: string[]}} with a problem the
 *   settings are not usable; there is no value a secret falls back to
 */
export function resolveSecrets(settings, read) {
  const problems = [];
  const resolved = mapSettings(settings, "", (text, name) => {
    if (/^\s*!secret\b/.test(text)) problems.push(`${name}: !secret stands in quotes and is only text. Write it without quotes (YAML files only)`);
    return text;
  }, (reference, name) => {
    try {
      return read(reference.name);
    } catch (err) {
      problems.push(`${name}: ${err.message}`);
      return undefined;
    }
  });
  return { settings: resolved, problems };
}

/**
 * The settings that use `!secret`, quoted or not.
 * @param {object} settings parsed config
 * @returns {string[]} their names
 */
export function findSecretReferences(settings) {
  const names = [];
  mapSettings(settings, "", (text, name) => {
    if (/^\s*!secret\b/.test(text)) names.push(name);
  }, (reference, name) => {
    names.push(name);
  });
  return names;
}

function getSetting(settings, keys) {
  return keys.reduce((value, key) => (isObject(value) && Object.hasOwn(value, key) ? value[key] : undefined), settings);
}

// a mail server address is a secret only with a login in it
function holdsSecret(name, value) {
  if (value instanceof SecretReference || value === undefined || value === null || value === "" || typeof value === "object") return false;
  return name !== "SMTP" || /:\/\/[^/]*@/.test(value);
}

/**
 * Known secrets that stand in the config file itself.
 * @param {object} settings parsed technical config, not resolved
 * @returns {{name: string, keys: string[], secret: string}[]} name of the
 *   setting, the way to it, default name of its file. API keys are not in
 *   the list, see findPlainApiKeys.
 */
export function findPlainSecrets(settings) {
  const candidates = Object.entries(secretSettings).map(([name, secret]) => ({ name, keys: name.split("."), secret }));
  Object.keys(isObject(settings.slacktool) ? settings.slacktool : {}).forEach((key) => {
    candidates.push({ name: "slacktool." + key, keys: ["slacktool", key], secret: "slacktool_" + toSecretName(key) });
  });
  return candidates.filter(({ name, keys }) => holdsSecret(name, getSetting(settings, keys)));
}

/**
 * API keys that stand in the config file itself: as the name of an entry of
 * `apiKeys`, or as plain text in its `key`.
 * @param {object} settings parsed technical config, not resolved
 * @returns {{index: number, keys: string[], name: string}[]} place of the entry,
 *   the way to it and the name of the key (no secret). keys holds the key itself.
 */
export function findPlainApiKeys(settings) {
  return Object.entries(isObject(settings.apiKeys) ? settings.apiKeys : {}).map(([key, entry], index) => {
    if (isObject(entry) && entry.key instanceof SecretReference) return null;
    const name = typeof entry === "string" ? entry : entry?.name;
    return { index, keys: ["apiKeys", key], name: typeof name === "string" ? name : "" };
  }).filter((found) => found !== null);
}

/**
 * Makes a name for a secret file out of any text.
 * @param {string} text e.g. the name of an API key
 * @returns {string} lower case letters, digits and _, perhaps empty
 */
export function toSecretName(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

/**
 * Text for the start log about secrets in the config file.
 * @param {object} settings parsed technical config, not resolved
 * @returns {string|null} null if there are none
 */
export function plainSecretsWarning(settings) {
  const names = findPlainSecrets(settings).map(({ name }) => name);
  const apiKeys = findPlainApiKeys(settings);
  if (apiKeys.length > 0) names.push(`apiKeys (${apiKeys.length})`);
  if (names.length === 0) return null;
  return "Secrets in clear text in the config file: " + names.join(", ") + ". Move them with tools/move-secrets.mjs, see docs/config.md";
}
