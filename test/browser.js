// Browser for the UI tests: starts Chrome via selenium with the settings the
// tests depend on and logs the user in. The page objects in
// test/PageObjectModel operate the pages; nothing here knows about them
// except the login.

import _debug from "debug";
import path from "path";
import { execFileSync } from "child_process";

import { Builder, Browser, Condition, WebElementCondition, error as webdriverError } from "selenium-webdriver";
import chrome from "selenium-webdriver/chrome.js";
import portprober from "selenium-webdriver/net/portprober.js";

import LoginPage from "./PageObjectModel/loginPage.js";
import LoginChooserPage from "./PageObjectModel/loginChooserPage.js";
import util from "../util/util.js";
import { killProcessesWithArgument, removeBrowserProfile, removeBrowserProfileSync } from "../tools/testProcesses.js";

const osmbcLink = util.osmbcLink;
const debug = _debug("OSMBC:test:browser");

function readVersionCommand(command, args = []) {
  try {
    return execFileSync(command, args, { encoding: "utf8" }).trim();
  } catch (_err) {
    return "not found";
  }
}

function readChromeVersion() {
  if (process.platform === "darwin") {
    return readVersionCommand("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--version"]);
  }
  return readVersionCommand("google-chrome", ["--version"]);
}


// where the browser is when a wait times out - is the page still loading,
// an error page, or the page the test expected?
async function describePage(driver) {
  try {
    const url = await driver.getCurrentUrl();
    const state = await driver.executeScript("return document.readyState + ' | ' + document.title + ' | ' + (document.body ? document.body.innerText.slice(0, 200) : '(no body)');");
    return `Page: ${url} | ${String(state).replace(/\s+/g, " ")}`;
  } catch (err) {
    return `Page: not readable (${err.message})`;
  }
}

function useRealTimeWaits(driver) {
  const seleniumWait = driver.wait.bind(driver);
  driver.wait = function(condition, timeout = 0, message = undefined, pollTimeout = 200) {
    if (!timeout || !(condition instanceof Condition || typeof condition === "function")) {
      return seleniumWait(condition, timeout, message, pollTimeout);
    }
    const description = (condition instanceof Condition) ? condition.description() : "condition";
    const fn = (condition instanceof Condition) ? condition.fn : condition;
    let expired = false;
    const timer = setTimeout(function() { expired = true; }, timeout);
    const checkExpired = async function(d) {
      if (expired) {
        const text = (typeof message === "function") ? message() : (message || description);
        throw new webdriverError.TimeoutError(`${text}\nWait timed out after ${timeout}ms\n${await describePage(d)}`);
      }
      return fn(d);
    };
    let wrapped = checkExpired;
    if (condition instanceof WebElementCondition) wrapped = new WebElementCondition(description, checkExpired);
    else if (condition instanceof Condition) wrapped = new Condition(description, checkExpired);
    const result = seleniumWait(wrapped, 0, message, pollTimeout);
    result.then(() => clearTimeout(timer), () => clearTimeout(timer));
    return result;
  };
}

// Devices for getNewDriver(username, { device }). "phone" emulates a
// typical Android phone (most editors use Firefox on Android, the layout
// is the same in Chrome's emulation).
const testDevices = {
  phone: {
    deviceMetrics: { width: 390, height: 844, pixelRatio: 3, touch: true },
    userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Mobile Safari/537.36"
  },
  // the narrowest phones in use
  smallPhone: {
    deviceMetrics: { width: 360, height: 740, pixelRatio: 3, touch: true },
    userAgent: "Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Mobile Safari/537.36"
  },
  // the "desktop view" of a phone browser: desktop user agent, ~980px wide,
  // just below Bootstrap's lg breakpoint, on a phone screen (412px)
  desktopView: {
    deviceMetrics: { width: 980, height: 2120, pixelRatio: 1, touch: true },
    userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Safari/537.36",
    screen: { width: 412, height: 915 },
    view: "desktop"
  }
};

// Chrome options for a test device (see testDevices), headless when
// TEST_HEADLESS=TRUE.
function chromeOptionsFor(options) {
  const chromeOptions = new chrome.Options();
  const isHeadless = process.env.TEST_HEADLESS === "TRUE";
  const isLinux = process.platform === "linux";

  if (isHeadless) chromeOptions.addArguments("headless=new");
  if (options.device) {
    if (!testDevices[options.device]) throw new Error("Unknown test device " + options.device);
    const { deviceMetrics, userAgent, screen } = testDevices[options.device];
    // mobile emulation always makes the screen as wide as the viewport, a
    // device with its own screen size is set up by DevTools below
    if (screen) chromeOptions.addArguments("user-agent=" + userAgent);
    else chromeOptions.setMobileEmulation({ deviceMetrics, userAgent });
  } else {
    chromeOptions.addArguments("window-size=1920,1080");
  }
  chromeOptions.addArguments("disable-search-engine-choice-screen");
  chromeOptions.addArguments("disable-infobars");

  // try to disable passwort Manager Popup
  // https://stackoverflow.com/questions/69799196/chrome-arguments-to-disable-save-password-prompt
  chromeOptions.addArguments("guest");
  // End try disable passwort Manager Popup

  // Linux CI often needs these flags; on macOS headed mode they can crash renderer startup.
  if (isLinux) {
    chromeOptions.addArguments("no-sandbox");
    chromeOptions.addArguments("disable-dev-shm-usage");
  }
  if (isHeadless && isLinux) {
    chromeOptions.addArguments("disable-gpu");
  }

  // Disable popup dialogs
  chromeOptions.addArguments("disable-blink-features=AutomationControlled");

  // Keep the browser off the internet. Article texts embed images from
  // blog.openstreetmap.de etc.; every click that loads a page waits for
  // them, so a slow external host stalled tests into the mocha timeout.
  // Server-side requests are mocked with nock and not affected.
  chromeOptions.addArguments("host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1");
  return chromeOptions;
}

// Browsers started and not yet quit. Each entry: { driver, marker,
// requestedAt } - requestedAt is when the start was asked for, also for a
// start that finished long after its mocha hook timed out.
const openBrowsers = new Set();
// browsers asked for before this time are left over from an earlier test
// file (see quitBrowsersRequestedBefore)
let leftOverBefore = 0;

// A marker in Chrome's command line with the run's temp folder
// (tools/run-tests.mjs), so the browser can be ended by it even when quit()
// fails or the test process crashed (tools/testProcesses.js). Chrome ignores
// the unknown switch. Not --user-data-dir: with a profile folder given by
// the caller chromedriver waits ~5 s on every quit (measured 2026-12-12).
// Without the wrapper (mocha called directly) there is no marker.
let browserNumber = 0;
function newMarker() {
  const runDir = process.env.OSMBC_TEST_TMPDIR;
  if (!runDir) return null;
  browserNumber++;
  return path.join(runDir, `chrome-${process.pid}-${browserNumber}`);
}

// end a browser and its chromedriver without chromedriver's help: for a
// failed quit() and process exit
function killBrowser(entry) {
  openBrowsers.delete(entry);
  if (!entry.marker) return;
  killProcessesWithArgument(entry.marker);
  removeBrowserProfileSync(entry.marker + ".chromedriver.log");
}

async function quitBrowser(entry) {
  openBrowsers.delete(entry);
  try {
    await entry.quit();
  } catch (err) {
    console.error(`Browser quit failed (${err && err.message}), ending it by its marker`);
    killBrowser(entry);
  }
  // chromedriver leaves its temp profile behind, also on a normal quit
  if (entry.marker) await removeBrowserProfile(entry.marker + ".chromedriver.log");
}

// register the driver; driver.quit() also takes it off the list
function trackBrowser(driver, marker, requestedAt) {
  const entry = { driver, marker, requestedAt, quit: driver.quit.bind(driver) };
  driver.quit = () => quitBrowser(entry);
  openBrowsers.add(entry);
  // its test file is done already (hook timeout): nobody will quit it
  if (requestedAt < leftOverBefore) {
    console.error("Browser started after its test file ended, quitting it");
    driver.quit();
  }
}

/**
 * Quit every browser whose start was asked for before `time` and that no
 * test quit. Called by the mocha root hooks (test/browserCleanup.mjs) when a
 * new test file starts: a browser of a hook that ran into the mocha timeout
 * finishes starting after the hook gave up, so no afterEach quits it.
 * Browsers started later than `time` are also quit as soon as they register.
 * @param {number} time performance.now() value, end of the previous file's
 *   last test
 * @returns {Promise<number>} how many browsers were quit now
 */
async function quitBrowsersRequestedBefore(time) {
  leftOverBefore = Math.max(leftOverBefore, time);
  const leftOver = [...openBrowsers].filter((entry) => entry.requestedAt < time);
  if (leftOver.length > 0) console.error(`Quitting ${leftOver.length} browser(s) a test file left open`);
  await Promise.all(leftOver.map(quitBrowser));
  return leftOver.length;
}

/**
 * Quit every browser whose start was asked for at or after `time` and that
 * is still open. Called by the mocha root hooks after each test with the
 * test's start: a test that quits its browsers at the end of its body
 * leaves them open when a check fails before.
 * @param {number} time performance.now() value, start of the test
 * @returns {Promise<number>} how many browsers were quit
 */
async function quitBrowsersRequestedSince(time) {
  const leftOver = [...openBrowsers].filter((entry) => entry.requestedAt >= time);
  if (leftOver.length > 0) console.error(`Quitting ${leftOver.length} browser(s) the test left open`);
  await Promise.all(leftOver.map(quitBrowser));
  return leftOver.length;
}

/**
 * Quit all browsers still open (end of the run).
 * @returns {Promise<number>} how many browsers were open
 */
async function quitAllBrowsers() {
  return quitBrowsersRequestedBefore(Infinity);
}

/**
 * Number of browsers started and not yet quit.
 * @returns {number} open browsers
 */
function openBrowserCount() {
  return openBrowsers.size;
}

// process.exit() (e.g. testutil.clearDB) or an uncaught exception: no
// await possible any more, end the browsers by their marker.
// mocha killed by a signal: tools/run-tests.mjs ends them afterwards.
process.on("exit", function() {
  for (const entry of [...openBrowsers]) killBrowser(entry);
});

/**
 * Start Chrome with the settings the UI tests depend on, without logging
 * in. Used by getNewDriver and by tools/warm-up-browser.mjs, which starts
 * Chrome once before the CI test run.
 * @param {object} [options] `{ device }`, a key of testDevices
 * @returns {Promise<WebDriver>} the driver; the caller quits it
 */
async function startBrowser(options = {}) {
  const requestedAt = performance.now();
  const chromeOptions = chromeOptionsFor(options);
  const marker = newMarker();
  if (marker) chromeOptions.addArguments("osmbc-test-browser=" + marker);
  // Pick the chromedriver port ourselves on 127.0.0.1. selenium probes a
  // free port on "::" only, which on macOS can hand out a port a Chrome
  // DevTools server already listens on at 127.0.0.1 - the session request
  // then gets an empty 404 ("newSession: ") from Chrome instead of
  // chromedriver.
  const service = new chrome.ServiceBuilder().setPort(await portprober.findFreePort("127.0.0.1"));
  // the log path puts the marker into chromedriver's command line too, so
  // a chromedriver left behind by a killed test process is found like its
  // Chrome (tools/testProcesses.js); the log lands in the run's temp folder
  if (marker) service.loggingTo(marker + ".chromedriver.log");

  let driver;
  try {
    driver = await new Builder().forBrowser(Browser.CHROME).setChromeOptions(chromeOptions).setChromeService(service).build();
  } catch (err) {
    // Chrome may run although the session request failed
    if (marker) killProcessesWithArgument(marker);
    const diagnostics = [
      `platform=${process.platform}`,
      `arch=${process.arch}`,
      `TEST_HEADLESS=${process.env.TEST_HEADLESS || "unset"}`,
      `chrome=${readChromeVersion()}`,
      `chromedriver=${readVersionCommand("chromedriver", ["--version"])}`
    ].join(", ");

    const webdriverMessage = (err && err.message) ? err.message : String(err);
    const improvedError = new Error(`Failed to create WebDriver (${webdriverMessage}). Diagnostics: ${diagnostics}`);
    console.error(improvedError.message);
    throw improvedError;
  }
  // const driver = await new Builder().forBrowser(Browser.SAFARI).setChromeOptions(chromeOptions).build();
  trackBrowser(driver, marker, requestedAt);
  useRealTimeWaits(driver);
  const device = options.device && testDevices[options.device];
  if (device && device.screen) {
    // a viewport wider than the screen, like a phone browser's desktop view
    await driver.sendDevToolsCommand("Emulation.setDeviceMetricsOverride", {
      width: device.deviceMetrics.width,
      height: device.deviceMetrics.height,
      deviceScaleFactor: device.deviceMetrics.pixelRatio,
      mobile: false,
      screenWidth: device.screen.width,
      screenHeight: device.screen.height
    });
    if (device.deviceMetrics.touch) await driver.sendDevToolsCommand("Emulation.setTouchEmulationEnabled", { enabled: true });
  }
  // dates formatted in the browser (comment times, localtime.js) look the
  // same on every machine and in CI, so HTML snapshots stay comparable
  await driver.sendDevToolsCommand("Emulation.setLocaleOverride", { locale: "en-US" });
  await driver.sendDevToolsCommand("Emulation.setTimezoneOverride", { timezoneId: "Europe/Berlin" });
  // pageLoad below the mocha timeout, so a hanging load fails with a stack
  // trace of the step instead of a bare "Timeout of 20000ms exceeded"
  await driver.manage().setTimeouts({ implicit: 700, script: 700, pageLoad: 10000 });
  return driver;
}

// Setup steps of a UI test slower than this are reported on stderr, so a
// hook that runs into the mocha timeout shows which step took the time.
const SLOW_SETUP_MS = 10000;

function reportSlowStep(step, startedAt) {
  const ms = Math.round(performance.now() - startedAt);
  if (ms > SLOW_SETUP_MS) console.error(`UI test setup: ${step} took ${ms} ms`);
}

/**
 * Start Chrome (see startBrowser) and log in as `username` (password =
 * user name, htaccess login of the test config).
 * @param {string} username OSM user name of the test user
 * @param {object} [options] `{ device }`, a key of testDevices; a small
 *   device also gets the `osmbc_view` cookie of its view
 * @returns {Promise<WebDriver>} logged-in driver; quit it with safeQuit
 */
async function getNewDriver(username, options = {}) {
  let startedAt = performance.now();
  const driver = await startBrowser(options);
  reportSlowStep("browser start", startedAt);
  const device = options.device && testDevices[options.device];
  const loginPage = new LoginPage(driver);
  const loginChooserPage = new LoginChooserPage(driver);
  startedAt = performance.now();
  try {
    await driver.get(osmbcLink("/osmbc"));
    await loginChooserPage.clickHtAccessLogin();



    await loginPage.assertPage();
    await loginPage.typeUsername(username);
    await loginPage.typePassword(username);
    await loginPage.clickOK();
    // set the cookie the layout script would set (small test devices work in
    // mobile mode, one language), so no test waits for its reload
    if (device) await driver.manage().addCookie({ name: "osmbc_view", value: device.view || "mobile", path: "/" });
  } catch (err) {
    console.error(err);
    // Ensure driver is properly closed on error
    if (driver) {
      try {
        await driver.quit();
      } catch (quitErr) {
        console.error("Error quitting driver:", quitErr.message);
      }
    }
    throw err;
  }
  reportSlowStep("login", startedAt);
  return driver;
}

/**
 * Quit a browser of getNewDriver/startBrowser in an afterEach/after hook.
 * A failing quit() ends the browser by its marker (see quitBrowser)
 * and is not raised, so the hook goes on with its other clean-up.
 * Raised after quitting: something on a visited page was blocked by the
 * Content Security Policy, e.g. an inline handler, so a control is dead.
 * @param {WebDriver} [driver] may be undefined (start failed or timed out)
 * @returns {Promise<void>}
 */
async function safeQuit(driver) {
  if (!driver) return;
  const blocked = await blockedByCsp(driver);
  try {
    await driver.quit();
  } catch (err) {
    const quitMessage = (err && err.message) ? err.message : String(err);
    debug(`safeQuit ignored quit error: ${quitMessage}`);
  }
  if (blocked.length > 0) throw new Error("Blocked by the Content Security Policy:\n" + blocked.join("\n"));
}

// Messages of the browser console since the start of the browser about
// scripts, handlers or other parts the Content Security Policy blocked.
async function blockedByCsp(driver) {
  try {
    const entries = await driver.manage().logs().get("browser");
    return entries.map((entry) => entry.message).filter((message) => /Content Security Policy/i.test(message));
  } catch (err) {
    debug(`no browser log: ${err.message}`);
    return [];
  }
}

export { getNewDriver, startBrowser, safeQuit, quitBrowsersRequestedBefore, quitBrowsersRequestedSince, quitAllBrowsers, openBrowserCount };
