# LocalScout 1.0.6 release handoff

Prepared October 13, 2026. The publisher confirmed that 1.0.5 / code 7 was uploaded to Google Play, so this release uses **1.0.6 / code 8**. Source preparation and emulator validation are complete. The publisher will generate the signed production AAB; no AAB task was run here.

## Release identity

| Field | Value |
| --- | --- |
| Version name | 1.0.6 |
| Android version code | 8 |
| Application ID | com.itwrx.localscout |
| Expo | SDK 57, ~57.0.28 |
| React Native | 0.86.3 |
| Android SDK | Minimum 24; target 36 |
| Native project | Hand-maintained tracked Android project; no prebuild |

Version metadata agrees in `package.json`, `package-lock.json`, `app.json`, and `android/app/build.gradle`. The optimized APK's output metadata and installed package both report 1.0.6 / code 8. Historical reports retain their original build identities.

## Included work

- Native Settings → How to: 27 English/Egyptian Arabic guides and 121 numbered steps, grouped topics, bilingual search, screenshot highlights, image zoom, internal links, and Android Back handling.
- Beginner Google AI Studio key guide and a direct AI & Voice shortcut. Relevant steps explain the middle button's add-place, camera/shutter, add-item, and voice actions.
- Offline text and 107 static WebP images, totalling 7,494,386 bytes versus 53,189,911 source bytes. All 106 unique image contents were verified inside the optimized APK. The app builds from checked-in content/assets without Python or the localhost review server; external HTTPS links need internet.
- Photo identity review organized into separate name/location choices with a fixed Done/Cancel footer, keyboard handling, theme/RTL support, and accessible radio choices. Done requires a valid name selection; blank manual names are refused, and switching choices preserves manual edits.
- Expo's current SDK 57 compatibility patches installed with `npx expo install --fix --npm`: Expo ~57.0.28, location ~57.0.21, sharing ~57.0.23, and splash screen ~57.0.10. No SDK or React Native major upgrade.

The source retains the R8/resource shrinking, conservative manual-place verification, themed destructive confirmations, compact place menu, thumbnail/rating fixes, and restore/search normalization prepared during 1.0.5 development. Later 1.0.5 preview builds are test evidence; they do not establish every change in the publisher's uploaded bundle.

## Current validation

- **359 regression tests passed**, zero failed or skipped, including guide assets/content, photo identity review, release metadata, and English/Arabic Play-note length checks.
- Full lint and TypeScript passed. `npx expo install --check` reports dependencies up to date.
- Expo Doctor: **19/21 passed**. The remaining advisories are the existing npm/pnpm lockfile ambiguity and native-config synchronization. Use npm / `package-lock.json` for this handoff and the build helper. Existing pnpm patch/workspace inputs are preserved. The native advisory is expected under `AGENTS.md`; do not run prebuild over the tracked Android project.
- Optimized preview APK built successfully with the SDK patches in 3m 43s and installed in place over code 7 on the configured Pixel_10_Pro emulator, Android API 36.1 / x86_64.
- Emulator smoke checks passed for cold launch, Arabic/dark topics and Google search, Google AI Studio screenshots and zoom, Android Back navigation, English/light topics, a freshly opened bundled screenshot and zoom in airplane mode, and themed delete confirmation cancellation.
- The configured emulator retained its 10 original places and 3 shopping items. Original Arabic/dark preferences and networking were restored. No app crash entries appeared. No saved API key was shown or copied, and no existing data or Drive backup was replaced. The emulator was shut down normally after testing.
- All **33 native libraries in this x86_64 APK** pass ELF load-segment and uncompressed ZIP 16 KB alignment checks. Production architectures and the final AAB still need Play validation.
- Git whitespace checks passed. Reports and logs: `artifacts/release-1.0.6-validation.json`, `artifacts/release-1.0.6-tests.log`, `artifacts/release-1.0.6-build.log`, and `artifacts/release-1.0.6-native-alignment.json`.

## Emulator artifact and DEX measurement

`artifacts/LocalScout-1.0.6-preview.apk` is a debug-signed **x86_64 preview APK**, not a Google Play upload artifact.

| Measurement | Value |
| --- | --- |
| APK size | 83,996,283 bytes |
| SHA-256 | 1B2CD3A58AADE370A9CC02C8D1E1AB41FD986A132883B9A1BB8AAC712F3993F7 |
| Uncompressed DEX | 10,288,412 bytes, one file |

DEX remains approximately 72.9% below the original 37,903,152 bytes across five files. This is a local code-size measurement, not Play's optimization/obfuscation score or production download size. AGP remains 8.12.0; the screenshot's AGP 9 recommendation was not applied as an unplanned SDK compatibility change.

Both existing AABs were left untouched. `android/app/release/app-release.aab` already differed from the older October 11 baseline before this preparation; its manifest reports 1.0.5 / code 7, consistent with the publisher's upload confirmation. The generated-output AAB still matches the old baseline. Current hashes and timestamps are recorded in the validation report. No new bundle was generated.

## Remaining acceptance and audit items

Successful live storefront/GPS verification, a completed real dictation result, and signed-in Google Drive backup/restore still need final acceptance on a suitable device/account. Earlier emulator still-camera/audio limitations prevented the first two captures; the guides use genuine available screenshots, labelled examples, or text-only steps rather than fabricated success images. Guide integration is validated; it does not close those separate live-service checks. Existing evidence: `artifacts/popup-guide-validation.json`, `artifacts/how-to-native-validation.json`, and `artifacts/how-to-keyed-emulator-validation.json`.

`npm audit --omit=dev` still reports **22 high, zero critical** findings. Roots are `braces` through Metro and `node-forge` through Expo CLI/code-signing tooling. npm's offered fixes downgrade Expo incompatibly, so they were not forced. See `artifacts/release-1.0.6-audit.json` and adopt compatible upstream fixes when available.

## Publisher steps

1. Review the remaining live-service acceptance items above, using the production signing/OAuth configuration where applicable. For Google Drive, the Android OAuth client must include the package and the relevant signing SHA-1; see `GOOGLE_DRIVE_BACKUP_SETUP.md`.
2. Use the **existing Play upload key** and alias. The four `LOCALSCOUT_RELEASE_*` signing inputs are absent from the checked project/user Gradle properties and current process. Generate the signed release through Android Studio, or configure those inputs using the existing upload key. No key was generated or changed.
3. Build the signed **release** bundle when ready, retaining the configured production architectures. In the Android project, the CLI task is `:app:bundleRelease`. Do not upload the debug-signed preview APK. Do not run `expo prebuild`.
4. Generated release outputs are redirected to `android/app-build`: bundle `outputs/bundle/release/app-release.aab`, matching R8 map `outputs/mapping/release/mapping.txt`. Preserve the map from the **same production build**; preview maps do not match it.
5. Upload code 8 to the intended testing track and paste the language blocks from `RELEASE_NOTES_1.0.6.md`. Check Play's DEX metrics, native page-size validation, and pre-launch results on that final bundle before rollout. An old bundle's warning cannot be confirmed cleared from these local checks.
6. Recheck Play declarations/public policy against the release features using `PLAY_DATA_SAFETY_DRAFT.md` and `PRIVACY_POLICY.md`; unresolved publisher/platform questions remain separate from source preparation.

No production bundle, upload, rollout, signing-key change, or repository commit was performed during this preparation.
