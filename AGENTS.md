# Expo SDK 57

Read the exact versioned docs at https://docs.expo.dev/versions/v57.0.0/ before writing any code.

This project is on Expo SDK 57 / React Native 0.86. Use `npx expo install` for Expo and React Native ecosystem packages so versions stay inside Expo's tested compatibility matrix. Do not force unrelated latest major versions unless the upgrade is explicitly planned and validated.


## Native project policy (CR-25)

The `android/` directory is **partially tracked by design**:

- **Tracked (must survive fresh checkouts):** hand-maintained native sources
  and build inputs — `app/build.gradle`, manifests, `MainActivity/MainApplication.kt`,
  `res/` resources, `gradle.properties`, root `build.gradle`/`settings.gradle`,
  `gradle/wrapper/gradle-wrapper.properties`, `gradle/wrapper/gradle-wrapper.jar`,
  and `app/debug.keystore` (signature continuity for debug/preview installs).
- **Generated/ignored:** `android/build`, `android/app/build`, `android/app/.cxx`,
  `android/.gradle`, `android/.kotlin` — produced by Gradle on first build.
- **Build entry point:** `build-apk.bat` (repo root). It requires
  `android/gradlew.bat` and the tracked wrapper jar; a clean checkout can
  build immediately after `npm install`.
- **Do NOT run `expo prebuild`** over the existing native folders: it can
  discard hand-maintained native customizations (preview build type,
  signing config, permissions). App.json config-plugin changes must be
  synced into the native project manually and reviewed against the diff.
- Expo Doctor's "native config not synced" advisory is expected under this
  policy: `app.json` fields (orientation, icon, plugins) are already
  reflected in the tracked native files.
