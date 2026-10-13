# LocalScout 1.0.5 release handoff

Historical preparation record. On October 13, the publisher confirmed that 1.0.5 / code 7 was uploaded to Google Play. The current source is 1.0.6 / code 8; use `RELEASE_PREPARATION_1.0.6.md` and `RELEASE_NOTES_1.0.6.md`. Later 1.0.5 preview builds below document development testing and do not establish which changes were in the uploaded AAB.

Prepared October 11, 2026. This prepares the source for the publisher's next signed Android release; it does not create or publish an AAB.

## October 13 — guides integrated into Android Settings

Settings → How to now contains all 27 English/Egyptian Arabic guides and 121 steps. It includes search, screenshot highlights, full-screen image zoom, internal guide links, and the beginner Google AI Studio key guide. AI & Voice also links directly to that guide. Text and 107 static WebP image files are bundled offline; external HTTPS links open in the browser. The image files total 7,494,386 bytes, reduced from 53,189,911 source bytes. All 106 unique image contents were verified inside the optimized APK.

359 regression tests, full lint, TypeScript, and the optimized preview build passed. Emulator checks covered Arabic/dark and English/light, search/no-results/clear, screenshot display and zoom, Android Back, the AI-settings shortcut, internal guide navigation, and loading a new guide image in airplane mode. The configured emulator retained 10 places, 3 shopping items, and its saved key. Arabic/dark preferences and networking were restored. No app crash entries appeared. Report: `artifacts/how-to-native-validation.json`.

Latest emulator APK: `artifacts/LocalScout-1.0.5-how-to-preview.apk`, 83,996,283 bytes, SHA-256 `9C98CCD9BDCB20088F4453F744FC3B9E163EB4276882824027DF8662E5E5EE27`. Uncompressed DEX remains 10,288,412 bytes in one file. This debug-signed x86_64 APK validates the current app source; build the production release with the existing upload signing key. No AAB was created. The earlier live-GPS, completed speech, and Drive-success acceptance-capture gaps below remain separate from the completed guide integration.

## October 12 guide preparation and restore fix

The review draft at `docs/how-to-draft/index.html` contains 26 English/Egyptian Arabic (ar-EG) guides and 113 numbered steps. The October 12 follow-up used the user's configured Pixel_10_Pro emulator, upgraded in place to the current APK, to capture current gallery-AI name review, manual name entry, detected-name application, category suggestions, the microphone dialog, and a clearly labelled manual example of the shared voice-review form. The verification guide illustrates the shared gallery dialog and suggestions-only branch; it does not claim a successful live-GPS verification. Language/theme variants, screenshot zoom, search, and per-guide review-note export are available. At that review stage, the guides awaited native integration; the October 13 section above records its completion. Successful live-GPS verification, completed dictation, and signed-in Drive backup success still need acceptance captures; emulator still-camera output and automated audio injection blocked the first two. Original emulator data and its saved API key were preserved, and only the newly created demo place/list were removed. No existing Drive backup was replaced.

Fresh-install recovery testing on the dedicated `LocalScout_Guides` emulator found that the full restore transaction wrote converted places without rebuilding derived search fields. Restored categories remained visible, but database search and shopping links could miss them. The transaction now calls the same place normalizer used by ordinary saves before writing each place. The rebuilt APK recovered the old backup and successfully matched the Coffee item to its restored café. Two demo places, the gallery photo, Home/Weekend lists, and the Coffee item survived recovery.

October 12 checks: 350 regression tests passed, full lint passed, TypeScript passed, and the optimized preview APK built successfully. The review viewer passed search/navigation, zoom, note persistence/export, deep-link reload, RTL, mobile overflow, theme, asset, and bilingual-content checks. No LocalScout crash appeared during the final restore test; the Android emulator's unrelated UWB service emitted crash entries.

October 12 APK: `artifacts/LocalScout-1.0.5-guides-preview.apk`, 76,279,607 bytes, SHA-256 `6F9FA514A3F5DB1739B935F04291965DCEC201DA78DEA52A7A07785AAA47912C`. This supersedes the earlier emulator APK for testing the restore fix. No AAB was built. The prior October 11 measurements and audit findings below remain historical evidence.

## Release identity

| Field | Value |
| --- | --- |
| Version name | 1.0.5 |
| Android version code | 7 |
| Application ID | com.itwrx.localscout |
| Expo | SDK 57, ~57.0.27 |
| React Native | 0.86.3 |
| Target SDK | 36 |
| Native project | Tracked hand-maintained Android project; no prebuild |

The version agrees in `package.json`, `package-lock.json`, `app.json`, and `android/app/build.gradle`. Code 7 follows the code 6 bundle shown in the supplied Play screenshots. Check that no other upload has since consumed code 7 before generating the final bundle.

## Included work

- Optimized release/preview builds with R8 and resource shrinking, notification-sound retention, and more efficient place thumbnails.
- Reviewed live-photo verification for manual places, name/location choices, photo-derived categories/tags, and protection against stale results.
- Themed destructive confirmations across screens and native photo/list modals, plus a compact place action menu with Arabic support.
- More reliable removal of ratings and preservation of unsaved notes.
- Expo's seven recommended SDK 57 patch updates. Native packages were updated with `npx expo install --fix`; no SDK or React Native major upgrade was made.
- Compatible transitive updates for `shell-quote`, `brace-expansion`, and `source-map-js`. These removed the critical audit finding and the fixable high-severity findings associated with those packages.

## Validation

- TypeScript: passed.
- Full repository lint: passed; corrected a simulated-hook test alias and excluded generated local test/artifact folders.
- Regression tests: 349 passed, zero skipped or failed, including release metadata and English/Arabic note-length checks.
- `npx expo install --check`: dependencies are up to date within the SDK 57 compatibility matrix.
- Expo Doctor: 19/21 passed. Remaining advisories are the existing npm/pnpm lockfile ambiguity and native config synchronization. The native advisory is expected under AGENTS.md policy; no prebuild was run. This handoff and the APK build helper use npm and `package-lock.json`; the existing pnpm patch/workspace files were preserved.
- Optimized 1.0.5/code 7 emulator APK: built successfully and installed over 1.0.4/code 6 on Pixel_9a, x86_64, Android API 37 with 16 KB memory pages. All 18 saved places remained available. Cold launch, directory, place menu/deletion cancellation, camera capture, photo review, and confirmed deletion of temporary draft photos passed with no crash entries. APK: `artifacts/LocalScout-1.0.5-emulator.apk`; report: `artifacts/release-1.0.5-validation.json`.
- Prior feature smoke evidence: `artifacts/photo-verification-validation.json` and `artifacts/themed-confirmation-validation.json`. Covered photo identity choices, verification persistence, light/dark themes, Arabic, deletion cancellation, nested photo/list dialogs, rating clearing, and reset cancellation.

The final 1.0.5 optimized emulator build contains 10,288,412 uncompressed DEX bytes in one file, approximately 72.9% below the original 37,903,152 bytes in five files. APK size is 76,279,551 bytes, including x86_64 native libraries. These are local artifact measurements, not Play Console optimization/obfuscation percentages or the production bundle's download size. AGP remains 8.12.0; the screenshot's AGP 9 recommendation has not been implemented as part of this SDK 57 release preparation.

## Remaining audit findings

`npm audit --omit=dev` reports **22 high, zero critical** findings. Their advisory roots are `braces` through Metro and `node-forge` through Expo CLI/code-signing tooling; the other entries reflect affected dependents. The registry's current `braces` 3.0.3 and `node-forge` 1.4.0 still carry these advisories. npm suggests incompatible Expo/React Native downgrades for the remaining findings, so no forced downgrade was applied. Review the report in `artifacts/release-1.0.5-audit.json` and adopt compatible upstream fixes when available.

## Publisher steps

1. Use the existing Play upload keystore and alias. The four `LOCALSCOUT_RELEASE_*` signing properties/environment variables are not configured in the checked project/user Gradle files or current process. Generate a signed release through Android Studio, or configure the existing upload key before running Gradle. No signing key was generated or changed.
2. Build the signed **release** bundle when ready. In the Android project, the CLI task is `:app:bundleRelease`; leave the configured production architectures in place. Do not use the debug-signed x86_64 emulator APK for Google Play.
3. The native build redirects generated app outputs to `android/app-build`. Expect the bundle at `android/app-build/outputs/bundle/release/app-release.aab` and its matching R8 map at `android/app-build/outputs/mapping/release/mapping.txt`. Preserve the production mapping from that same build; preview mapping files belong to the emulator build.
4. Upload to the intended testing track and use the language blocks from `RELEASE_NOTES_1.0.5.md`. Recheck Play's DEX metrics, native page-size validation, and pre-launch results on the new bundle. The old bundle's warning cannot be verified as cleared without this upload.
5. Recheck the existing Play declarations and public policy against the actual release features using `PLAY_DATA_SAFETY_DRAFT.md` and `PRIVACY_POLICY.md`; their unresolved publisher/platform questions remain separate from this source preparation.

Existing AAB hashes are compared with `artifacts/optimization-existing-aab-hashes.json` in the final validation report. No AAB task is run during preparation.

## Guide review and photo popup — 13 October 2026

The photo review now groups accessible name/location radio choices above a fixed Done/Cancel footer. Selection does not apply identity until Done, and blank manual names cannot be confirmed. Actual Arabic emulator captures show the new layout and keyboard behavior. Two single-photo AI analyses succeeded; one aggregate retry failed and is recorded in `artifacts/popup-guide-validation.json`. The temporary form was discarded, and the configured emulator retained its 10 places and 3 shopping items.

The reviewed how-to draft now contains 27 guides / 121 steps / 120 screenshot assets. Added a beginner Google AI Studio key guide with official sources and three real browser crops, without creating credentials or projects. Added the middle button’s Add place, Camera/shutter, Add item, and Voice actions to relevant English/Egyptian Arabic guides. Viewer checks include the new cross-link, JPEG previews, screenshot zoom, and mobile width. That review stage preceded the completed Android Settings integration recorded above.

353 regression tests, full lint, and TypeScript passed. Updated optimized preview APK: `artifacts/LocalScout-1.0.5-popup-preview.apk` (76,282,411 bytes). No AAB was created.
