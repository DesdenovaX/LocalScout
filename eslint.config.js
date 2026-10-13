// https://eslint.org/docs/latest/use/configure/configuration-files
const { defineConfig, globalIgnores } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  globalIgnores(["dist/", "node_modules/", ".expo/", ".codex-test-logs/", "artifacts/", "android/", "ios/", "coverage/", "test-artifacts/", "temp/", "tmp/"]),
  {
    files: [
      "src/components/map/MapView.tsx",
      "src/screens/AddPlaceScreen.tsx",
      "src/screens/DirectoryScreen.tsx",
      "src/screens/HomeScreen.tsx",
      "src/screens/PlaceDetailsScreen.tsx",
      "src/screens/ShoppingListScreen.tsx",
    ],
    rules: {
      // These effects intentionally synchronize route, native, speech, and async state.
      "react-hooks/set-state-in-effect": "off",
    },
  },
  {
    files: ["src/screens/AddPlaceScreen.tsx", "src/screens/HomeScreen.tsx"],
    rules: {
      // React Native Animated, Reanimated, and gesture APIs require imperative refs.
      "react-hooks/refs": "off",
    },
  },
  {
    files: ["scripts/**/*.cjs"],
    languageOptions: {
      globals: {
        Buffer: "readonly",
        __dirname: "readonly",
      },
    },
  },
]);
