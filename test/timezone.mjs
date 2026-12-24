// The tests expect times in Central European time, also on a CI runner that
// is set to UTC. Set before any test file loads, so that a file gives the
// same result alone, in a group (tools/test-group.mjs) and in a full run.
process.env.TZ = "Europe/Amsterdam";
