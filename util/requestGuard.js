// Safety net for programming errors in database callbacks.
//
// Express catches what a route throws, but not what is thrown later in the
// callback of a database query: Node ends the whole process then, and one
// bad request stops OSMBC for everybody. model/db.js runs each callback
// through runGuarded: if it throws while a request is handled, the error is
// logged with the mark "UNEXPECTED ERROR" and only this request answers 500.
// Without a request (start, automatic steps, tests) the error is thrown as
// before. This limits the damage, it does not repair the cause: check
// request values in the model.

import { AsyncLocalStorage } from "node:async_hooks";

import config from "../config.js";

// holds only a function that fails the request: Node attaches the stored
// value to promises, a request object would show up in printed ones
const failCurrentRequest = new AsyncLocalStorage();

// path without query; the API key of /api routes must not be logged
function pathForLog(req) {
  const path = req.originalUrl.split("?")[0];
  const apiKey = req.params && req.params.apiKey;
  return apiKey ? path.replaceAll(encodeURIComponent(apiKey), "***") : path;
}

function failRequest(req, res, next, err) {
  const user = (req.user && req.user.OSMUser) || "no user";
  config.logger.error("UNEXPECTED ERROR " + req.method + " " + pathForLog(req) + " (" + user + "): " + (err && err.stack ? err.stack : err));
  if (res.headersSent) return res.destroy();
  next(new Error("Unexpected error, the server log has the details. Please tell an admin what you did."));
}

/**
 * Express middleware: remembers the request for everything started from
 * here. Mount it once, before the session and the first route.
 * @param {object} req express request
 * @param {object} res express response
 * @param {Function} next express next
 */
export function rememberRequest(req, res, next) {
  failCurrentRequest.run((err) => failRequest(req, res, next, err), next);
}

/**
 * Prepares a database callback; call it when the query starts, while the
 * request is still known.
 * @param {Function} callback the callback of the query
 * @returns {Function} calls the callback; an error thrown there ends the
 *   request with 500 instead of the process
 */
export function runGuarded(callback) {
  const fail = failCurrentRequest.getStore();
  // also without a request: the database connection belongs to the request
  // that opened it, its callbacks would run in the name of that request
  return (...args) => failCurrentRequest.run(fail, () => {
    if (!fail) return callback(...args);
    try {
      const result = callback(...args);
      if (result instanceof Promise) result.catch(fail);
    } catch (err) {
      fail(err);
    }
  });
}
