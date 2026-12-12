// Mocha root hooks: quit test browsers no test quit.
//
// A UI test quits its browser in afterEach/after (safeQuit). That misses a
// browser whose start outlasted the mocha timeout of its hook: the hook
// gave up, afterEach saw no driver, the start finished later. Under load
// these piled up (64 browsers, load ~220, 2026-12-12), which made more
// hooks time out. So when the next test file starts, every browser asked
// for during the previous file is quit; at the end of the run all of them.
// Crashes and killed runs: see the exit handler in test/browser.js and
// tools/run-tests.mjs.

import { quitBrowsersRequestedBefore, quitAllBrowsers } from "./browser.js";

let lastFile = null;
let lastTestEnd = 0;

export const mochaHooks = {
  async beforeEach() {
    const file = this.currentTest && this.currentTest.file;
    if (lastFile && file !== lastFile) await quitBrowsersRequestedBefore(lastTestEnd);
    lastFile = file;
  },
  afterEach() {
    lastTestEnd = performance.now();
  },
  async afterAll() {
    await quitAllBrowsers();
  }
};
