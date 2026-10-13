const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
const projectRootPattern = __dirname.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

config.transformer = {
  ...config.transformer,
  getTransformOptions: async () => ({
    transform: {
      experimentalImportSupport: false,
      inlineRequires: true,
    },
  }),
};

config.resolver.blockList = new RegExp(
  [
    String.raw`.*[/\\]\.codex-remote-attachments[/\\].*`,
    String.raw`.*[/\\]\.codex-test-logs[/\\].*`,
    String.raw`.*[/\\]\.claude[/\\].*`,
    String.raw`.*[/\\]\.idea[/\\].*`,
    String.raw`.*[/\\]temp[/\\].*`,
    String.raw`.*[/\\]tmp[/\\].*`,
    String.raw`.*[/\\]android[/\\]\.gradle[/\\].*`,
    String.raw`.*[/\\]android[/\\]\.kotlin[/\\].*`,
    String.raw`.*[/\\]android[/\\]build[/\\].*`,
    String.raw`.*[/\\]android[/\\]app[/\\]build[/\\].*`,
    String.raw`.*[/\\]android[/\\]app-build[/\\].*`,
    String.raw`.*[/\\]android[/\\]app-cxx[/\\].*`,
    String.raw`.*[/\\]android[/\\]native-links[/\\].*`,
    String.raw`^${projectRootPattern}[/\\]artifacts[/\\].*`,
    String.raw`.*[/\\]LocalScout-standalone-preview\.apk$`,
    String.raw`.*[/\\]android-.*\.log$`,
    String.raw`.*[/\\]expo-start\.(err\.)?log$`,
    String.raw`.*[/\\]metro(-.*)?\.log$`,
    String.raw`.*[/\\]window.*\.xml$`,
    String.raw`^${projectRootPattern}[/\\]localscout.*\.(png|xml)$`,
    String.raw`.*[/\\]test.*\.(png|xml)$`,
    String.raw`.*[/\\]__tests__[/\\].*`,
  ].join("|")
);

module.exports = config;
