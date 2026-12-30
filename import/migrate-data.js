import config from "../config.js";
import { runAllMigrations } from "../model/dataMigration.js";

// Runs the one-time data migrations of model/dataMigration.js against the
// database of the current NODE_ENV. Safe to run more than once.
// Usage after a deploy: NODE_ENV=production node import/migrate-data.js

config.initialise();

runAllMigrations(function (err, results) {
  if (err) {
    console.error("Data migration failed: " + err.message);
    process.exit(1);
  }
  for (const r of results) console.info("Migration " + r.version + " " + r.name + ": " + r.changed + " rows changed");
  process.exit(0);
});
