const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CR-28: drive requests are aborted on timeout and body reads are covered", () => {
  const source = read("src/services/googleDriveBackup.ts");

  // driveFetch must accept and forward an abort signal into fetch.
  assert.match(
    source,
    /async function driveFetch\(url: string, accessToken: string, init: RequestInit = \{\}, signal\?: AbortSignal\)/,
    "driveFetch must thread an AbortSignal into fetch"
  );

  // The network timeout must ABORT the underlying work, not just race it.
  const withTimeoutFn = source.slice(source.indexOf("function withTimeout"), source.indexOf("function normalizeGoogleAuthError"));
  assert.match(withTimeoutFn, /AbortController/, "withTimeout creates an AbortController");
  assert.match(withTimeoutFn, /abort\(\)/, "withTimeout aborts the work on deadline");
  assert.match(withTimeoutFn, /controller\.signal/, "withTimeout forwards the signal to the work");

  // Download body consumption must be INSIDE the timeout callback with a
  // size bound — not a bare response.text() after the request resolves.
  const downloadFn = source.slice(
    source.indexOf("async function downloadPrivateGoogleDriveBackup"),
    source.indexOf("async function getGoogleDriveAccessToken")
  );
  const timeoutStart = downloadFn.indexOf("async (signal) => {");
  const timeoutEnd = downloadFn.indexOf("DRIVE_TIMEOUT_MS", timeoutStart);
  const bodyBlock = downloadFn.slice(timeoutStart, timeoutEnd);
  assert.ok(timeoutStart !== -1 && timeoutEnd > timeoutStart, "download body must be read inside the timeout callback");
  assert.match(bodyBlock, /readBoundedResponse\(response, MAX_BACKUP_BYTES\)/, "bounded body read lives inside the covered callback");
  assert.match(bodyBlock, /readBoundedResponse/, "download must use the shared bounded response reader");
  assert.match(bodyBlock, /MAX_BACKUP_BYTES/, "download must enforce a size budget");
});
