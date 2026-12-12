// Ends the test browsers of one test run by the run's temp folder.
//
// Every Chrome a UI test starts carries a marker with the run's temp folder
// in its command line (test/browser.js, `--osmbc-test-browser=
// <OSMBC_TEST_TMPDIR>/chrome-…`, its chromedriver `--log-path=…` likewise),
// so the folder name identifies the browsers of exactly this run: never the
// user's own Chrome, never a test run in parallel.
//
// Uses `ps -A -o pid=,args=`, which macOS and Linux (procps, as on the CI
// runners) both understand. Not for Windows (no ps) or busybox systems
// (their ps knows no -A); the UI tests don't run there.

import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync } from "child_process";

/**
 * Process ids whose command line contains `text`, without the calling
 * process itself.
 * @param {string} text e.g. the temp folder of a test run
 * @returns {number[]} matching process ids, empty if none or ps failed
 */
export function findProcessesWithArgument(text) {
  let list;
  try {
    list = execFileSync("ps", ["-A", "-o", "pid=,args="], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  } catch (_err) {
    return [];
  }
  const pids = [];
  for (const line of list.split("\n")) {
    const match = line.trim().match(/^(\d+)\s+(.*)$/);
    if (!match || !match[2].includes(text)) continue;
    const pid = Number(match[1]);
    if (pid !== process.pid) pids.push(pid);
  }
  return pids;
}

/**
 * End every process whose command line contains `text` with SIGKILL.
 * SIGKILL because a test browser left behind may hang and ignore SIGTERM
 * (seen 2026-12-12), and the test run is over for it anyway.
 * Synchronous, so it also works in a process "exit" handler.
 * @param {string} text a folder only this run's browsers use; must not be
 *   empty or a general path, else unrelated processes are hit
 * @returns {number} how many processes got the signal
 */
export function killProcessesWithArgument(text) {
  if (!text || text.length < 8) throw new Error("killProcessesWithArgument: refusing a short pattern: " + text);
  let killed = 0;
  for (const pid of findProcessesWithArgument(text)) {
    try {
      process.kill(pid, "SIGKILL");
      killed++;
    } catch (_err) {
      // already gone
    }
  }
  return killed;
}

// the temp profile chromedriver creates for every session; it is left
// behind even by a normal quit() (seen 2026-12-12: 1696 folders, 9.4 GB)
const PROFILE_NAME = /^org\.chromium\.Chromium\.scoped_dir\.\w+$/;

/**
 * Chrome profile folders a chromedriver log names (`--user-data-dir=`),
 * only chromedriver's own temp profiles directly in the system temp folder.
 * @param {string} logFile log written by chromedriver (`--log-path`)
 * @returns {string[]} profile folders, empty if the log is missing
 */
export function browserProfilesNamedIn(logFile) {
  let log;
  try {
    log = fs.readFileSync(logFile, "utf8");
  } catch (_err) {
    return [];
  }
  const tmpDir = fs.realpathSync(os.tmpdir());
  const profiles = new Set();
  for (const match of log.matchAll(/user-data-dir=([^\s",\]]+)/g)) {
    const dir = match[1];
    const inTmp = path.dirname(dir) === os.tmpdir() || path.dirname(dir) === tmpDir;
    if (inTmp && PROFILE_NAME.test(path.basename(dir))) profiles.add(dir);
  }
  return [...profiles];
}

/**
 * Delete the Chrome profiles named in one chromedriver log. Retries a few
 * times: right after quit() Chrome may still be writing into it.
 * @param {string} logFile log written by chromedriver (`--log-path`)
 * @returns {Promise<void>} errors are ignored (the run's clean-up retries)
 */
export async function removeBrowserProfile(logFile) {
  for (const dir of browserProfilesNamedIn(logFile)) {
    await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
  }
}

/**
 * Delete the Chrome profiles of all browsers of a test run, i.e. those named
 * in the chromedriver logs in the run's temp folder. Call after the
 * browsers were ended (killProcessesWithArgument).
 * @param {string} runDir the run's temp folder (tools/run-tests.mjs)
 * @returns {number} how many profile folders were deleted
 */
export function removeBrowserProfiles(runDir) {
  let files;
  try {
    files = fs.readdirSync(runDir).filter((name) => name.endsWith(".chromedriver.log"));
  } catch (_err) {
    return 0;
  }
  let removed = 0;
  for (const file of files) removed += removeBrowserProfileSync(path.join(runDir, file));
  return removed;
}

/**
 * Synchronous removeBrowserProfile, for a process "exit" handler.
 * @param {string} logFile log written by chromedriver (`--log-path`)
 * @returns {number} how many profile folders were deleted
 */
export function removeBrowserProfileSync(logFile) {
  let removed = 0;
  for (const dir of browserProfilesNamedIn(logFile)) {
    if (!fs.existsSync(dir)) continue;
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      removed++;
    } catch (_err) {
      // still in use: the run's clean-up tries again
    }
  }
  return removed;
}
