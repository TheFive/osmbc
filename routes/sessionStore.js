

import { strict as assert } from "assert";
import db from "../model/db.js";
import pgSessionCreator from "connect-pg-simple";



/**
 * Creates the session store in the table `session`.
 * @param {Function} session the express-session module
 * @param {number} [ttl] life time in seconds of a session whose cookie has
 *   no end, default one day
 * @returns {object} the store
 */
export function createSessionStore(session, ttl) {
  let sessionStore = null;
  let psi = 180;
  if (process.env.NODE_ENV === "test") {
    psi = 180;
  }
  const PgSession = pgSessionCreator(session);

  const pool = db.getPool();
  assert(pool);
  sessionStore = new PgSession({
    pool: pool, // Use global pg-module
    pruneSessionInterval: psi,
    ttl: ttl
  });
  return sessionStore;
};

