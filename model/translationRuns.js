// Translations of a whole blog (BLOG-11) as jobs of the server: they go on
// when the page is closed, and their state and result can be looked up
// later. Table `translationrun` holds the last run per blog and language
// pair. The runs of one blog work one after the other.

import _debug from "debug";
import { CONFLICT } from "http-status-codes";

import config from "../config.js";
import db from "./db.js";
import blogModule from "./blog.js";
import { checkBlogTranslation } from "./blogTranslate.js";

const debug = _debug("OSMBC:model:translationRuns");

// A waiting or running job shows a sign of life; without one for STALE_MS
// its server process is gone.
const HEARTBEAT_MS = 20 * 1000;
const STALE_MS = 2 * 60 * 1000;

const pgObject = {
  table: "translationrun",
  createString: "CREATE TABLE IF NOT EXISTS translationrun (  id bigserial NOT NULL,  data jsonb,  \
                  CONSTRAINT translationrun_pkey PRIMARY KEY (id) ) WITH (  OIDS=FALSE);",
  // written as Postgres stores it (pg_indexes), so createdb.js --verbose finds it OK
  indexDefinition: {
    translationrun_pair_idx: "CREATE UNIQUE INDEX translationrun_pair_idx ON translationrun USING btree (((data ->> 'blog'::text)), ((data ->> 'fromLang'::text)), ((data ->> 'toLang'::text)))"
  },
  viewDefinition: {}
};

// blog name -> promise of its last queued run
const queues = new Map();
// ids of the runs this process works on or has queued
const activeIds = new Set();
let heartbeat = null;

function query(sql, params) {
  return new Promise((resolve, reject) => {
    db.query(sql, params, (err, result) => err ? reject(err) : resolve(result));
  });
}

const now = () => new Date().toISOString();
const staleBefore = () => new Date(Date.now() - STALE_MS).toISOString();

/**
 * Creates the table and its index if they are missing, so an existing
 * installation needs no extra database step. Called at server start.
 * @param {function(Error=)} callback called when done
 */
function ensureTable(callback) {
  const index = pgObject.indexDefinition.translationrun_pair_idx.replace("INDEX ", "INDEX IF NOT EXISTS ");
  query(pgObject.createString, []).then(() => query(index, [])).then(() => callback(), callback);
}

function update(id, changes) {
  return query("update translationrun set data = data || $2 where id = $1", [id, { ...changes, heartbeatAt: now() }]);
}

function logError(err) {
  config.logger.error("Translation run: " + err.message);
}

function startHeartbeat() {
  if (heartbeat) return;
  heartbeat = setInterval(() => {
    query("update translationrun set data = data || $2 where id = any($1)", [[...activeIds], { heartbeatAt: now() }]).catch(logError);
  }, HEARTBEAT_MS);
  heartbeat.unref();
}

function release(id) {
  activeIds.delete(id);
  if (activeIds.size > 0) return;
  clearInterval(heartbeat);
  heartbeat = null;
}

// Stores the new run unless the same pair is waiting or running.
async function register(run) {
  const result = await query(`insert into translationrun (data) values ($1)
    on conflict ((data->>'blog'), (data->>'fromLang'), (data->>'toLang')) do update set data = excluded.data
    where translationrun.data->>'state' not in ('waiting', 'running') or translationrun.data->>'heartbeatAt' < $2
    returning id`, [run, staleBefore()]);
  if (result.rows.length > 0) return result.rows[0].id;
  const error = new Error(run.fromLang + " -> " + run.toLang + " is already being translated");
  error.status = CONFLICT;
  throw error;
}

function translate(blog, user, job) {
  return new Promise((resolve, reject) => {
    blog.translateAllArticles(user, job, (err, result) => err ? reject(err) : resolve(result));
  });
}

// Works on one run and stores the outcome; never rejects. The writes are
// chained, so a late progress can not overwrite the result.
async function execute(id, blogName, user, job) {
  let written = Promise.resolve();
  const write = (changes) => {
    written = written.then(() => update(id, changes)).catch(logError);
    return written;
  };
  let outcome;
  try {
    await write({ state: "running", startedAt: now() });
    // it may have waited, so the blog is read again
    const blog = await blogModule.findOne({ name: blogName });
    const onProgress = (result) => write({ ...result, problems: [...result.problems] });
    outcome = { state: "done", ...await translate(blog, user, { ...job, onProgress }) };
  } catch (err) {
    logError(err);
    outcome = { state: "stopped", message: err.message };
  }
  await write({ ...outcome, finishedAt: now() });
  release(id);
  return outcome;
}

/**
 * Queue the translation of a blog and return at once.
 * @param {object} blog the blog
 * @param {object} user who starts it
 * @param {{fromLang: string, toLang: string, service: string}} job language ids and key of model/translator.js
 * @returns {Promise<{finished: Promise<object>}>} finished: the outcome,
 *   `state` is done or stopped (then with `message`), never rejected.
 *   Rejects with status 400 or 409 if it can not start or already runs.
 */
async function start(blog, user, job) {
  debug("start %s %s -> %s", blog.name, job.fromLang, job.toLang);
  const problem = checkBlogTranslation(blog, job.fromLang, job.toLang, job.service);
  if (problem) throw problem;

  const id = await register({
    blog: blog.name,
    fromLang: job.fromLang,
    toLang: job.toLang,
    service: job.service,
    user: user.OSMUser,
    state: "waiting",
    queuedAt: now(),
    heartbeatAt: now()
  });
  activeIds.add(id);
  startHeartbeat();

  const previous = queues.get(blog.name) ?? Promise.resolve();
  const finished = previous.then(() => execute(id, blog.name, user, job));
  queues.set(blog.name, finished);
  finished.then(() => { if (queues.get(blog.name) === finished) queues.delete(blog.name); });
  return { finished };
}

/**
 * Translate a blog and wait for the end, for the automatic translation.
 * @param {object} blog the blog
 * @param {object} user who starts it
 * @param {{fromLang: string, toLang: string, service: string}} job see start
 * @param {function(Error=)} callback error if it could not start or was
 *   stopped; articles that failed are no error
 */
function runAndWait(blog, user, job, callback) {
  start(blog, user, job)
    .then(({ finished }) => finished)
    .then((outcome) => outcome.state === "done" ? null : new Error(outcome.message), (err) => err)
    // out of the promise: an exception of the caller is not ours
    .then((err) => setImmediate(callback, err));
}

/**
 * The last run per language pair of a blog. A run whose server process is
 * gone has the state `interrupted`.
 * @param {string} blogName name of the blog
 * @returns {Promise<object[]>} blog, fromLang, toLang, service, user, state
 *   (waiting, running, done, stopped, interrupted), queuedAt, startedAt,
 *   finishedAt, total, translated, failed, problems, message
 */
async function lastRuns(blogName) {
  const result = await query("select data from translationrun where data->>'blog' = $1", [blogName]);
  const limit = staleBefore();
  return result.rows.map(({ data }) => {
    const lost = ["waiting", "running"].includes(data.state) && data.heartbeatAt < limit;
    return lost ? { ...data, state: "interrupted", finishedAt: data.heartbeatAt } : data;
  });
}

/**
 * Did a run leave something for the editors to do?
 * @param {object} run a run of lastRuns
 * @returns {boolean} true if it was stopped or interrupted or texts failed
 */
export function hasProblem(run) {
  return run.state === "stopped" || run.state === "interrupted" || (run.state === "done" && run.failed > 0);
}

export default { pg: pgObject, ensureTable, start, runAndWait, lastRuns };
