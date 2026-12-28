

import pg from "pg";
import { runGuarded } from "../util/requestGuard.js";
import config from "../config.js";
import { strict as assert } from "assert";
import _debug from "debug";
const { Pool } = pg;
const sqldebug = _debug("OSMBC:model:sql");



const pgConfigValues = config.getValue("postgres", { mustexist: true });
const logTime = config.getValue("postgresLogStatements", { default: 1000 });


if (pgConfigValues.connectstr) {
  config.logger.error("Database connectstr is deprecated, please remove from config");
  process.exit(1);
}


// create a config to configure both pooling behavior
// and client options
// note: the environment variables below override the config values
const pgConfig = {
  user: pgConfigValues.username,
  database: pgConfigValues.database,
  password: pgConfigValues.password,
  host: pgConfigValues.server,
  port: pgConfigValues.port,
  max: 10,
  // how long a query may wait for a free client. The blog pages send bursts
  // of queries that fill all 10 clients; with 1 s, a short delay in
  // working off that queue ended in "timeout exceeded when trying to
  // connect" error pages (seen in the UI tests).
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 1000,
  allowExitOnIdle: true
};

// overwrite with environment
if (process.env.POSTGRES_HOST) pgConfig.host = process.env.POSTGRES_HOST;
if (process.env.POSTGRES_USER) pgConfig.user = process.env.POSTGRES_USER;
if (process.env.POSTGRES_PORT) pgConfig.port = process.env.POSTGRES_PORT;
if (process.env.POSTGRES_PASSWORD) pgConfig.password = process.env.POSTGRES_PASSWORD;

// checked after the environment, so e.g. the password may come only from
// POSTGRES_PASSWORD (a container secret) and not from the config file
assert(pgConfig.user, "postgres.username (or POSTGRES_USER) missing");
assert(pgConfigValues.database, "postgres.database missing");
assert(typeof pgConfig.password !== "undefined", "postgres.password (or POSTGRES_PASSWORD) missing");
assert(pgConfig.host, "postgres.server (or POSTGRES_HOST) missing");
assert(pgConfig.port, "postgres.port (or POSTGRES_PORT) missing");

// this initializes a connection pool
// it will keep idle connections open for 30 seconds
// and set a limit of maximum 10 idle clients
let pool = null;

function getPool() {
  if (pool) return pool;
  pool = new Pool(pgConfig);
  pool.on("error", function(err, client) {
    console.error("There is an error in PG Pool / Problem with database");
    console.error(err);
    console.error("-------- client ----------------------");
    console.error(client);
    process.exit(1);
  });
  return pool;
}

// Fields whose values never go into the slow-query log (secrets and
// personal data, e.g. of a saved user).
const HIDDEN_FIELDS = new Set(["apiKey", "email", "emailValidationKey"]);

/**
 * Query values as they are written to the slow-query log: values marked
 * with `hideInLog` (see userModule.findExact) are left out completely,
 * secret fields of saved objects are masked.
 * @param {Array} values query parameters
 * @returns {string} text for the log
 */
function valuesForLog(values) {
  if (values.hideInLog) return "(hidden)";
  return JSON.stringify(values, (key, value) => HIDDEN_FIELDS.has(key) ? "(hidden)" : value);
}

let deep = 0;
// export the query method for passing queries to the pool
function query (text, values, callback) {
  if (typeof values === "function") {
    callback = values;
    values = undefined;
  }
  assert(callback);
  assert(typeof callback === "function");

  callback = runGuarded(callback);
  const startTime = new Date().getTime();
  sqldebug("SQL: start %s", text);
  function handleResult(err, result) {
    deep = deep - 1;
    const endTime = new Date().getTime();
    if (endTime - startTime > logTime) {
      config.logger.info("SQL: >>>>>>>>>> [" + (endTime - startTime) / 1000 + "] \n" + text + "\n");
      if (values) config.logger.info("SQL: VALUES " + valuesForLog(values));
      config.logger.info("SQL: <<<<<<<<<< (" + deep + ")");
    }
    if (err) {
      if (err.message.indexOf("connect ECONNREFUSED") >= 0) {
        err.message = "\nError connecting to PSQL, is database started ? \n" + err.message;
      }
      sqldebug("SQL: [" + (endTime - startTime) / 1000 + "]( Result: ERROR)" + text);
      return callback(err);
    }
    sqldebug("SQL: [" + (endTime - startTime) / 1000 + "](" + ((result.rows) ? result.rows.length : 0) + " rows)" + text);
    return callback(null, result);
  }
  deep = deep + 1;
  if (values === undefined) {
    getPool().query(text, handleResult);
  } else {
    getPool().query(text, values, handleResult);
  }
}



const db = {
  getPool: getPool,
  query: query,
  valuesForLog: valuesForLog
};

export default db;
