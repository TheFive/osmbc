
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";
import { strict as assert } from "assert";
import winston from "winston";
import _debug from "debug";
import packageJson from "./package.json" with { type: "json" };
import { mergeConfigs } from "./util/configSplit.js";
import {
  parseConfig, resolveSecrets, resolveSecretsDirectory, readSecret, findSecretReferences, plainSecretsWarning
} from "./util/configSecrets.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const debug = _debug("OSMBC:config");

const env      = process.env.NODE_ENV || "development";





// Define simple firstconfig.logger for winston

let logger;


// in test mode let transporter stream into nothing, as logging is not
// tested yet
if (process.env.NODE_ENV === "test" && process.env.TEST_LOG !== "TRUE") {
  logger = winston.createLogger({
    level: "info",
    transports: [
      new winston.transports.Stream({ stream: fs.createWriteStream("/dev/null") })
    ]
  });
} else {
  logger = winston.createLogger({
    level: "info",
    format: winston.format.json()
  });

  logger.add(new winston.transports.Console({ format: winston.format.simple() }));
}


logger.stream = {
  write: function(message) {
    logger.info(message.substring(0, message.length - 1));
  }
};



// config.<env>.yaml is read from the app directory, or from OSMBC_CONFIG_DIR
// if set (e.g. /etc/osmbc, so the app directory can stay read-only)
const configurationBaseName = "config." + env;
const configurationDir = process.env.OSMBC_CONFIG_DIR ? path.resolve(process.env.OSMBC_CONFIG_DIR) : __dirname;
let configuration;

function stopWithError(message) {
  logger.error(message);
  process.exit(1);
}

function readConfigByBaseName(baseName, dirName = __dirname) {
  const candidates = [
    path.resolve(dirName, baseName + ".yaml"),
    path.resolve(dirName, baseName + ".yml"),
    path.resolve(dirName, baseName + ".json")
  ];
  for (const fileName of candidates) {
    if (!fs.existsSync(fileName)) continue;
    try {
      return { fileName, data: parseConfig(fileName, fs.readFileSync(fileName, "UTF8")) };
    } catch (err) {
      stopWithError("Could not read config " + fileName + ": " + err.message);
    }
  }
  return null;
}


// Settings written as `!secret <name>` get the content of their file, see
// util/configSecrets.js. Without all of them OSMBC does not start.
function resolveSecretFiles(technical) {
  const directory = technical.secrets_directory;
  const read = (name) => {
    if (typeof directory !== "string" || directory === "") throw new Error(`secret ${name}: secrets_directory is not set`);
    return readSecret(resolveSecretsDirectory(directory, configurationDir), name);
  };
  const { settings, problems } = resolveSecrets(technical, read);
  if (problems.length > 0) stopWithError("Secrets of the config not usable: " + problems.join("; "));
  const warning = plainSecretsWarning(technical);
  if (warning) logger.warn(warning);
  return settings;
}

// Optional second file with the editorial settings, see util/configSplit.js
function addEditorialConfig(technical) {
  const editorialFile = path.resolve(configurationDir, technical.editorial_config);
  let editorial;
  try {
    editorial = parseConfig(editorialFile, fs.readFileSync(editorialFile, "UTF8"));
  } catch (err) {
    stopWithError("Could not read editorial config (editorial_config) " + editorialFile + ": " + err.message);
  }
  logger.info("Reading editorial Config from: " + editorialFile);
  const misplaced = findSecretReferences(editorial);
  if ("secrets_directory" in editorial) misplaced.push("secrets_directory");
  if (misplaced.length > 0) stopWithError("!secret and secrets_directory are only possible in the technical config, found in the editorial one: " + misplaced.join(", "));
  const merged = mergeConfigs(technical, editorial);
  if (merged.conflicts.length > 0) {
    // an entry of apiKeys can be named by the key itself
    const names = merged.conflicts.map((name) => name.replace(/^apiKeys\..*/, "apiKeys"));
    stopWithError("Values set in both config files, remove them from one: " + names.join(", "));
  }
  return merged.config;
}


function initialise(callback) {
  if (typeof configuration !== "undefined") {
    if (callback) callback();
    return;
  }
  debug("initialise");
  const baseConfig = readConfigByBaseName(configurationBaseName, configurationDir);
  if (!baseConfig) {
    logger.error("No config file found for " + configurationBaseName + " (yaml/yml/json) in " + configurationDir);
    process.exit(1);
  }
  logger.info("Reading Config from: " + baseConfig.fileName);
  configuration = resolveSecretFiles(baseConfig.data);
  if (configuration.editorial_config) configuration = addEditorialConfig(configuration);

  // per test run overrides, set by tools/run-tests.mjs so that several
  // test runs (worktrees) can run in parallel without sharing port, DB or files
  if (env === "test") {
    if (process.env.OSMBC_TEST_PORT) configuration.serverport = Number(process.env.OSMBC_TEST_PORT);
    if (process.env.OSMBC_TEST_DB) configuration.postgres.database = process.env.OSMBC_TEST_DB;
    if (process.env.OSMBC_TEST_TMPDIR) {
      configuration.maillog_directory = process.env.OSMBC_TEST_TMPDIR;
      configuration.exportlog_directory = process.env.OSMBC_TEST_TMPDIR;
      if (configuration.wiki) {
        configuration.wiki = Object.assign({}, configuration.wiki, { directory: path.join(process.env.OSMBC_TEST_TMPDIR, "wiki") });
      }
    }
  }

  // Do some tests with the types

  configuration.languages.forEach(function(lang) {
    if (!configuration.moment_locale) configuration.moment_locale = {};
    if (configuration.moment_locale[lang]) return;
    configuration.moment_locale[lang] = lang;
  });

  assert.equal(typeof configuration.languages, "object");



  if (callback) callback();
};




function getValue(key, subkey, options) {
  debug("getValue %s", key);
  initialise();
  if (typeof subkey === "object") {
    options = subkey;
    subkey = null;
  }
  if (options) assert.equal(typeof (options), "object");
  let result;
  if (options) {
    result = options.default;
  }
  if (typeof (configuration[key]) !== "undefined") {
    result = configuration[key];
  }
  if (result && subkey) {
    result = result[subkey];
  }
  if (options && options.mustExist && typeof result === "undefined") {
    logger.error("Missing Value in config.*.(yaml|yml|json). Name: '" + key + (subkey ? "." + subkey : "") + "'");
    process.exit(1);
  }
  if (options && options.checkFunction && options.checkFunction(result) === false) {
    logger.error("Check Function Fail in config.*.(yaml|yml|json). Name: '" + key + "'");
    process.exit(1);
  }
  if (options && options.deprecated && typeof result !== "undefined") {
    logger.error("Deprecated Value in config.*.(yaml|yml|json). Name: '" + key + "'");
    process.exit(1);
  }
  // eslint-disable-next-line valid-typeof
  if (typeof result !== "undefined" && options && options.type && typeof result !== options.type) {
    logger.error("Value '" + key + "' does not have type " + options.type);
    process.exit(1);
  }

  if (options && options.deprecated && typeof result !== "undefined") {
    logger.error("Unnecessary Value in config.*.(yaml|yml|json). Name: '" + key + "'");
  }
  // the value can be a secret: only its type
  debug("getValue %s: %s", key, typeof result);
  return result;
};


getValue("languages", { mustExist: true });
const _htmlRoot = getValue("htmlroot", { mustExist: true });
const _url =  getValue("url", { mustExist: true });


function htmlRoot() { return _htmlRoot; };
function url() { return _url; };





function getServerPort() {
  initialise();
  return getValue("serverport", { mustExist: true });
};

function getServerHostname() {
  initialise();
  return getValue("serverhostname");
}

function getServerKey() {
  initialise();
  return getValue("serverkey");
};

function getServerCert() {
  initialise();
  return getValue("servercert");
};


// Directories OSMBC writes into at runtime. Default inside the app
// directory; set them to move all runtime data out of it. Relative
// paths are resolved against the app directory.
function getCacheDir() {
  return path.resolve(__dirname, getValue("cache_directory", { default: "cache" }));
}

function getProfileDir() {
  return path.resolve(__dirname, getValue("profile_directory", { default: path.join("public", "profile") }));
}



// The editorial wiki (wiki/). Off unless wiki.directory is set. The
// directory is a git repository of its own with instance content, so it
// has to be an absolute path outside the app directory.

function wikiConfigError(message) {
  logger.error("Wrong value in config.*.(yaml|yml|json). Name: 'wiki': " + message);
  process.exit(1);
}

function getWikiConfig() {
  const wiki = getValue("wiki");
  if (!wiki || !wiki.directory) return null;
  if (typeof wiki.directory !== "string" || !path.isAbsolute(wiki.directory)) {
    wikiConfigError("directory has to be an absolute path");
  }
  const directory = path.resolve(wiki.directory);
  const relative = path.relative(__dirname, directory);
  if (relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative))) {
    wikiConfigError("directory has to be outside the app directory");
  }
  const access = (name, defaultValue) => {
    const value = wiki[name] ?? defaultValue;
    // full, guest or OSM user names
    if (!Array.isArray(value) || !value.every(v => typeof v === "string" && v.trim() !== "" && v !== "denied")) {
      wikiConfigError(name + " has to be a list of full, guest and OSM user names");
    }
    return value;
  };
  return {
    directory,
    readAccess: access("readAccess", ["full"]),
    writeAccess: access("writeAccess", ["full"]),
    autoPush: wiki.autoPush === true,
    maxUploadBytes: Number(wiki.maxUploadBytes) || 5 * 1024 * 1024,
    mattermost: wiki.mattermost || null
  };
}



// deprecate Values
getValue("diableOldEditor", { deprecated: true });
// collecting from Mattermost (POST /slack/create/:team) was removed, the
// block held its tokens
getValue("slack", { deprecated: true });


const config = {
  getValue: getValue,
  env: env,
  logger: logger,
  version: packageJson.version,
  htmlRoot: htmlRoot,
  url: url,
  getServerPort: getServerPort,
  getServerKey: getServerKey,
  getServerCert: getServerCert,
  initialise: initialise,
  getDirName: () => { return __dirname; },
  getConfigDir: () => { return configurationDir; },
  getCacheDir: getCacheDir,
  getProfileDir: getProfileDir,
  getWikiConfig: getWikiConfig,
  getServerHostname: getServerHostname
};

export default config;
