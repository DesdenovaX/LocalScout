const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");

test("uses the React Navigation 7 native stack typings", () => {
  const packageJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  const declaredVersion = packageJson.dependencies["@react-navigation/native-stack"];
  assert.match(declaredVersion, /^\^?7\./, `expected native-stack 7.x, received ${declaredVersion}`);

  const installedPackagePath = path.join(root, "node_modules", "@react-navigation", "native-stack", "package.json");
  const installedPackage = JSON.parse(fs.readFileSync(installedPackagePath, "utf8"));
  const declarationsPath = path.resolve(path.dirname(installedPackagePath), installedPackage.types);
  const declarations = fs.readFileSync(declarationsPath, "utf8");
  assert.match(declarations, /NativeStackScreenProps/, "installed native-stack typings must export NativeStackScreenProps");
});
