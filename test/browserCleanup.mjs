// Mocha root hooks: quit test browsers no test quit.
//
// A UI test quits its browser in afterEach/after (safeQuit). That misses
// - a browser a test quits at the end of its body, when a check fails
//   before (uc.access, uc.user, uc.blog): quit after each test, if it was
//   started during the test (not in a `before` shared by several tests),
// - a browser whose start outlasted the mocha timeout of its hook: the hook
//   gave up, afterEach saw no driver, the start finished later. Under load
//   these piled up (64 browsers, load ~220, 2026-12-12), which made more
//   hooks time out. So when the next test file starts, every browser asked
//   for during the previous file is quit; at the end of the run all of them.
// Crashes and killed runs: see the exit handler in test/browser.js and
// tools/run-tests.mjs.

import { quitBrowsersRequestedBefore, quitBrowsersRequestedSince, quitAllBrowsers } from "./browser.js";

let lastFile = null;
let lastTestEnd = 0;
let testStart = 0;

export const mochaHooks = {
  async beforeEach() {
    const file = this.currentTest && this.currentTest.file;
    if (lastFile && file !== lastFile) await quitBrowsersRequestedBefore(lastTestEnd);
    lastFile = file;
    // root hooks run before the file's beforeEach and after its afterEach
    testStart = performance.now();
  },
  async afterEach() {
    await quitBrowsersRequestedSince(testStart);
    lastTestEnd = performance.now();
  },
  async afterAll() {
    await quitAllBrowsers();
  }
};
