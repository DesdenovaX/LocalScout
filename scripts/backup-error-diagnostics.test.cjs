const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "src/screens/ProfileScreen.tsx"), "utf8");

test("a failed backup keeps its raw cause in the device log", () => {
  const catchBlock = source.slice(source.indexOf("const runBackupAction = async"));
  assert.match(catchBlock, /console\.error\("\[backup\] action failed:", error\)/);
  // The friendly mapping must still be what the user sees.
  assert.match(catchBlock, /setBackupStatus\(getBackupErrorMessage\(error\)\)/);
});
