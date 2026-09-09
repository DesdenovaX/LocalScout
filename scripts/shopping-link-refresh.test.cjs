const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { stripTypeScriptTypes } = require("node:module");
const { deferred, tick } = require("./test-support.cjs");

const root = process.cwd();
const sourcePath = path.join(root, "src/services/shoppingLinkRefresh.ts");

async function loadCoordinator() {
  const source = fs.readFileSync(sourcePath, "utf8");
  const stripped = stripTypeScriptTypes(source, { mode: "transform" });
  return import(`data:text/javascript;base64,${Buffer.from(stripped).toString("base64")}`);
}

test("overlapping refresh callers share one publication and restore readiness", async () => {
  const { createShoppingLinkRefreshCoordinator } = await loadCoordinator();
  const gate = deferred();
  let items = [{ id: "milk", isLinked: false }];
  let publications = 0;
  const coordinator = createShoppingLinkRefreshCoordinator({
    getSnapshot: () => ({ generation: 0, items }),
    isGenerationCurrent: () => true,
    reconcile: async (snapshot) => {
      await gate.promise;
      return { value: snapshot.map((item) => ({ ...item, isLinked: true })), ok: true };
    },
    commit: (next) => {
      items = next;
      publications += 1;
    },
  });

  const first = coordinator.refresh();
  const second = coordinator.refresh();
  assert.strictEqual(first, second, "overlapping callers must await the same refresh");
  gate.resolve();
  assert.equal(await first, true);
  await tick();
  assert.deepEqual(items, [{ id: "milk", isLinked: true }]);
  assert.equal(publications, 1);
});

test("a refresh superseded by item state change retries the newest snapshot", async () => {
  const { createShoppingLinkRefreshCoordinator } = await loadCoordinator();
  let items = [{ id: "old", isLinked: false }];
  const reconciledSnapshots = [];
  const coordinator = createShoppingLinkRefreshCoordinator({
    getSnapshot: () => ({ generation: 0, items }),
    isGenerationCurrent: () => true,
    reconcile: async (snapshot) => {
      reconciledSnapshots.push(snapshot);
      if (reconciledSnapshots.length === 1) {
        items = [{ id: "new", isLinked: false }];
      }
      return { value: snapshot.map((item) => ({ ...item, isLinked: true })), ok: true };
    },
    commit: (next) => {
      items = next;
    },
  });

  const pending = coordinator.refresh();
  assert.equal(await pending, true);
  assert.deepEqual(reconciledSnapshots.map((snapshot) => snapshot.map((item) => item.id)), [["old"], ["new"]]);
  assert.deepEqual(items, [{ id: "new", isLinked: true }]);
});

test("a genuine refresh failure stays disabled until an explicit retry succeeds", async () => {
  const { createShoppingLinkRefreshCoordinator } = await loadCoordinator();
  let shouldFail = true;
  let items = [{ id: "milk", isLinked: false }];
  let publications = 0;
  const coordinator = createShoppingLinkRefreshCoordinator({
    getSnapshot: () => ({ generation: 0, items }),
    isGenerationCurrent: () => true,
    reconcile: async (snapshot) => {
      if (shouldFail) throw new Error("database unavailable");
      return { value: snapshot.map((item) => ({ ...item, isLinked: true })), ok: true };
    },
    commit: (next) => {
      items = next;
      publications += 1;
    },
  });

  assert.equal(await coordinator.refresh(), false);
  assert.deepEqual(items, [{ id: "milk", isLinked: false }]);
  assert.equal(publications, 0);
  shouldFail = false;
  assert.equal(await coordinator.refresh(), true);
  assert.deepEqual(items, [{ id: "milk", isLinked: true }]);
  assert.equal(publications, 1);
});
