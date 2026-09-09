// The historical observational probes have been replaced by assertions against
// the current implementations. All fixtures are synthetic; no user data is read.
const { spawnSync } = require("node:child_process");
const { readdirSync } = require("node:fs");
const files = readdirSync("scripts")
  .filter((name) => /^remediation-.*\.test\.cjs$/.test(name))
  .map((name) => `scripts/${name}`);
const result = spawnSync(process.execPath, ["--test", ...files], { stdio: "inherit" });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
