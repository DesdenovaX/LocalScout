const test = require("node:test");
const assert = require("node:assert/strict");
const { functions, deferred, tick } = require("./test-support.cjs");
test("bounded photo workers settle before failure is returned to rollback", async () => {
  const { mapWithBoundedConcurrency } = functions("src/services/backup.ts", ["mapWithBoundedConcurrency"]);
  const slow = deferred();
  let finished = false,
    rejected = false,
    started = 0;
  const run = mapWithBoundedConcurrency([1, 2, 3], 2, async (value) => {
    started++;
    if (value === 1) throw Error("conversion");
    await slow.promise;
    finished = true;
    return value;
  });
  const outcome = run.catch((e) => {
    rejected = true;
    throw e;
  });
  const checked = assert.rejects(outcome, /conversion/);
  await tick();
  assert.equal(rejected, false);
  slow.resolve();
  await checked;
  assert.equal(finished, true);
  assert.equal(started, 2);
});
