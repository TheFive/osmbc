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

// all processes as { pid, ppid, zombie, args }, empty if ps failed
function listProcesses() {
  let list;
  try {
    list = execFileSync("ps", ["-A", "-o", "pid=,ppid=,stat=,args="], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  } catch (_err) {
    return [];
  }
  const processes = [];
  for (const line of list.split("\n")) {
    const match = line.trim().match(/^(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/);
    if (match) processes.push({ pid: Number(match[1]), ppid: Number(match[2]), zombie: match[3].startsWith("Z"), args: match[4] });
  }
  return processes;
}

/**
 * Process ids whose command line contains `text`, without the calling
 * process itself.
 * @param {string} text e.g. the temp folder of a test run
 * @returns {number[]} matching process ids, empty if none or ps failed
 */
export function findProcessesWithArgument(text) {
  return listProcesses().filter((p) => p.args.includes(text) && p.pid !== process.pid).map((p) => p.pid);
}

// the matching processes and all their descendants: Chrome's helpers
// (zygote, renderers on Linux) don't carry the marker, and on Linux they
// keep running and writing into the profile for a moment when only the
// main process is killed (CI 2026-12-12)
function processTreeWithArgument(text) {
  const processes = listProcesses();
  const tree = new Set(processes.filter((p) => p.args.includes(text) && p.pid !== process.pid).map((p) => p.pid));
  let grown = true;
  while (grown) {
    grown = false;
    for (const p of processes) {
      if (tree.has(p.ppid) && !tree.has(p.pid) && p.pid !== process.pid) {
        tree.add(p.pid);
        grown = true;
      }
    }
  }
  return [...tree];
}

// whether one of the processes still runs; a zombie (killed, not yet
// reaped by its parent) runs no more and writes nothing
function anyRunning(pids) {
  return listProcesses().some((p) => pids.includes(p.pid) && !p.zombie);
}

// synchronous sleep, usable in a process "exit" handler
function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/**
 * End every process whose command line contains `text`, and all their
 * child processes, with SIGKILL; wait (up to 3 s) until they are gone, so
 * their files can be deleted afterwards. SIGKILL because a test browser
 * left behind may hang and ignore SIGTERM (seen 2026-12-12), and the test
 * run is over for it anyway. Synchronous, so it also works in a process
 * "exit" handler.
 * @param {string} text a folder only this run's browsers use; must not be
 *   empty or a general path, else unrelated processes are hit
 * @returns {number} how many processes got the signal
 */
export function killProcessesWithArgument(text) {
  if (!text || text.length < 8) throw new Error("killProcessesWithArgument: refusing a short pattern: " + text);
  const pids = processTreeWithArgument(text);
  let killed = 0;
  for (const pid of pids) {
    try {
      process.kill(pid, "SIGKILL");
      killed++;
    } catch (_err) {
      // already gone
    }
  }
  for (let waited = 0; waited < 3000 && anyRunning(pids); waited += 50) sleepSync(50);
  return killed;
}

// the temp profile chromedriver creates for every session; it is left
// behind even by a normal quit() (seen 2026-12-12: 1696 folders, 9.4 GB)
// (macOS: org.chromium.Chromium.scoped_dir.XXXXXX; Linux may add a dot)
const PROFILE_NAME = /^\.?org\.chromium\.Chromium\.(scoped_dir\.)?\w+$/;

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
