const fs = require("fs");
const path = require("path");

const dependencies = {};

// pnpm's Windows paths can exceed Ninja's limit for generated C++ sources.
// Junctions shorten only the CMake source paths; package versions and native
// source directories stay unchanged. These links are ignored build inputs.
if (process.platform === "win32") {
  const linkDirectory = path.join(__dirname, "android", "native-links");
  for (const name of Object.keys(require("./package.json").dependencies)) {
    const packageFile = fs.realpathSync(path.join(__dirname, "node_modules", name, "package.json"));
    const packageRoot = path.dirname(packageFile);
    if (!require(packageFile).codegenConfig) continue;
    const androidDirectory = path.join(packageRoot, "android");
    if (!fs.existsSync(path.join(androidDirectory, "build.gradle"))) continue;

    const configFile = path.join(packageRoot, "react-native.config.js");
    const packageConfig = fs.existsSync(configFile) ? require(configFile) : {};
    const androidConfig = packageConfig.dependency?.platforms?.android;
    if (androidConfig === null || androidConfig?.cmakeListsPath === null) continue;
    const cmakePath = androidConfig?.cmakeListsPath ?? "build/generated/source/codegen/jni/CMakeLists.txt";
    const link = path.join(linkDirectory, name.replace(/[@/]/g, "_"));
    fs.mkdirSync(linkDirectory, { recursive: true });
    const linkInfo = fs.lstatSync(link, { throwIfNoEntry: false });
    if (linkInfo) {
      if (!linkInfo.isSymbolicLink()) throw new Error(`Expected a generated native package link: ${link}`);
      const target = path.resolve(path.dirname(link), fs.readlinkSync(link));
      if (target.toLowerCase() !== packageRoot.toLowerCase()) {
        // Remove only the junction itself, never recursively delete its target.
        fs.rmdirSync(link);
      }
    }
    if (!fs.existsSync(link)) fs.symlinkSync(packageRoot, link, "junction");
    dependencies[name] = {
      platforms: {
        android: {
          cmakeListsPath: path.relative(androidDirectory, path.join(link, "android", cmakePath)),
        },
      },
    };
  }
}

module.exports = { dependencies };
/* global __dirname */
