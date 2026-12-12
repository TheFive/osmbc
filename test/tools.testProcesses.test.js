import should from "should";
import fs from "fs";
import os from "os";
import path from "path";
import { spawn, spawnSync } from "child_process";
import { fileURLToPath } from "url";

import { findProcessesWithArgument, killProcessesWithArgument, browserProfilesNamedIn } from "../tools/testProcesses.js";
import { startBrowser, quitBrowsersRequestedBefore, openBrowserCount } from "./browser.js";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const browserModule = "file://" + path.join(rootDir, "test", "browser.js");
const processModule = "file://" + path.join(rootDir, "tools", "testProcesses.js");

// Chrome profiles of the browsers started so far in this run
function profilesOfRun(runDir) {
  return fs.readdirSync(runDir).filter((name) => name.endsWith(".chromedriver.log"))
    .flatMap((name) => browserProfilesNamedIn(path.join(runDir, name)));
}

// A test process that starts a browser, reports how many processes use the
// run's temp folder and the browser's profile, then ends the way `ending`
// says. Inline (node -e): a script file below test/ would be loaded by
// mocha as a test file.
function crashingTestProcess(ending) {
  return `
    import fs from "fs";
    import path from "path";
    import { startBrowser } from "${browserModule}";
    import { findProcessesWithArgument, browserProfilesNamedIn } from "${processModule}";
    await startBrowser();
    const runDir = process.env.OSMBC_TEST_TMPDIR;
    const logs = fs.readdirSync(runDir).filter((name) => name.endsWith(".chromedriver.log"));
    const profiles = logs.flatMap((name) => browserProfilesNamedIn(path.join(runDir, name)));
    console.log("RUN " + JSON.stringify({ runDir, processes: findProcessesWithArgument(runDir).length, profiles }));
    ${ending}
  `;
}

// for a failing check: what is still in a profile that should be gone
function leftOver(dir) {
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).join(", ") : "";
  const processes = findProcessesWithArgument(dir).length;
  return `profile ${dir} still exists: ${files}; ${processes} processes use it`;
}

function reportedRun(output) {
  const match = output.match(/^RUN (.*)$/m);
  should.exist(match, "no RUN line in:\n" + output);
  return JSON.parse(match[1]);
}

// Test browsers must end with their test run, also when it crashes; left
// over they made a machine unusable (64 browsers, load ~220, 2026-12-12).
describe("tools/testProcesses: test browsers end with their run", function() {
  this.timeout(90000);

  describe("killProcessesWithArgument", function() {
    it("should end the processes with the argument and leave others alone", async function() {
      const marker = path.join(os.tmpdir(), "osmbc-kill-marker-" + process.pid);
      const target = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)", marker]);
      const other = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)", marker.replace("marker", "other")]);
      try {
        await new Promise((resolve) => setTimeout(resolve, 300));
        should(findProcessesWithArgument(marker)).eql([target.pid]);

        const exited = new Promise((resolve) => target.on("exit", (code, signal) => resolve(signal)));
        should(killProcessesWithArgument(marker)).eql(1);
        should(await exited).eql("SIGKILL");
        should(other.exitCode).be.null();
      } finally {
        target.kill("SIGKILL");
        other.kill("SIGKILL");
      }
    });
    it("should refuse a pattern that could hit unrelated processes", function() {
      should(() => killProcessesWithArgument("")).throw(/short pattern/);
      should(() => killProcessesWithArgument("/tmp")).throw(/short pattern/);
    });
  });

  describe("browsers of a crashed test process", function() {
    it("should be ended by tools/run-tests.mjs when the test process is killed", function() {
      const result = spawnSync(process.execPath,
        ["tools/run-tests.mjs", process.execPath, "--input-type=module", "-e", crashingTestProcess("process.kill(process.pid, \"SIGKILL\");")],
        { cwd: rootDir, encoding: "utf8", env: { ...process.env, NODE_ENV: "test", TEST_HEADLESS: "TRUE" } });
      const { runDir, processes, profiles } = reportedRun(result.stdout + result.stderr);

      // the browser ran, the killed process could not quit it
      should(processes).be.above(0);
      should(profiles.length).eql(1);
      should(result.stderr).match(/ended \d+ browser processes left behind/);
      should(findProcessesWithArgument(runDir)).eql([]);
      should(fs.existsSync(profiles[0])).be.false(leftOver(profiles[0]));
      should(fs.existsSync(runDir)).be.false();
    });
    it("should be ended by the exit handler on process.exit()", function() {
      const runDir = fs.mkdtempSync(path.join(process.env.OSMBC_TEST_TMPDIR || os.tmpdir(), "exit-run-"));
      try {
        const result = spawnSync(process.execPath,
          ["--input-type=module", "-e", crashingTestProcess("process.exit(1);")],
          { cwd: rootDir, encoding: "utf8", env: { ...process.env, NODE_ENV: "test", TEST_HEADLESS: "TRUE", OSMBC_TEST_TMPDIR: runDir } });
        const reported = reportedRun(result.stdout + result.stderr);

        should(reported.processes).be.above(0);
        should(reported.profiles.length).eql(1);
        should(result.status).eql(1);
        should(findProcessesWithArgument(runDir)).eql([]);
        should(fs.existsSync(reported.profiles[0])).be.false(leftOver(reported.profiles[0]));
      } finally {
        killProcessesWithArgument(runDir);
        fs.rmSync(runDir, { recursive: true, force: true });
      }
    });
  });

  describe("Chrome's temp profile", function() {
    it("should be deleted when a test quits its browser", async function() {
      if (!process.env.OSMBC_TEST_TMPDIR) this.skip(); // markers only in runs of tools/run-tests.mjs
      const before = profilesOfRun(process.env.OSMBC_TEST_TMPDIR);
      const driver = await startBrowser();
      const [profile] = profilesOfRun(process.env.OSMBC_TEST_TMPDIR).filter((dir) => !before.includes(dir));
      should(fs.existsSync(profile)).be.true();

      await driver.quit();
      should(fs.existsSync(profile)).be.false();
    });
  });

  describe("browsers no test quit", function() {
    // the root hook test/browserCleanup.mjs quits it after this test
    it("should leave a browser open, as a test whose check failed before its quit", async function() {
      await startBrowser();
      should(openBrowserCount()).eql(1);
    });
    it("should find it quit after that test", function() {
      should(openBrowserCount()).eql(0);
    });
    it("should be quit when the next test file starts (start outlasted a hook timeout)", async function() {
      await startBrowser();
      should(openBrowserCount()).eql(1);

      should(await quitBrowsersRequestedBefore(performance.now())).eql(1);
      should(openBrowserCount()).eql(0);
      if (process.env.OSMBC_TEST_TMPDIR) {
        should(findProcessesWithArgument(path.join(process.env.OSMBC_TEST_TMPDIR, "chrome-"))).eql([]);
      }
    });
  });
});
