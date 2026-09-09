# LocalScout remediation results and handoff

Date: 2026-09-08
Original remediation baseline: `b22f5fd` (including the fixes from `85b4cdf`). Current working-tree recheck was performed from branch `main`, HEAD `fa97e497e4086f19e8aeed27fa76317cea253839`; final R1-R6 evidence is recorded below.
Scope: the 14 follow-up findings in CODEBASE_FIX_VERIFICATION.md, including the fixes already present in that baseline and the additional repairs in this commit. This report supersedes the historical remaining-work verdict; it does not claim a new exhaustive security certification.

## Disposition

| Finding | Current implementation and evidence |
| --- | --- |
| VF-01 shopping persistence | Parent upsert preserves children; bulk inserts transact; link refresh updates only link flags and rejects stale snapshots/data generations. Adds and edits refresh links against SQLite. Real in-memory SQLite tests cover child preservation, rollback and metadata preservation. |
| VF-02 term repair | Keyset pagination advances through termless rows; version 3 marker reruns the old repair. Regression covers 2,501 mixed rows. |
| VF-03 voice cancellation | Unique recording tokens, data generations and post-await checks reject old extraction results. Native end does not cancel active extraction; callback rejection cannot deliver twice. Permission completion after reset cannot restart recognition. Five mocked-hook behavior tests cover these paths. |
| VF-04 tracking | Shared serialized controller reconciles the latest desired state and compensates a late native start. Deferred-start regression verifies eventual stop. Real background behavior remains device verification. |
| VF-05 reset/restore | Maintenance reserves mutations before draining writes, invalidates stale translations/voice and holds through import commit. Credential operations serialize so reset deletes after earlier writes/migrations. Restore barrier and credential-race behavior tests pass. |
| VF-06 save ordering/reentry | Persistence precedes optional translation. Synchronous guards reject same-render double submission; list identity is checked; late place-save completion cannot close a newer draft. Two extracted-handler behavior tests pass. |
| VF-07 reminders | Full restore reconciliation cancels reminders for absent items; completion and item cancellation invalidate delayed scheduling. Empty-restore and permission-race behavior tests pass. |
| VF-08 Android settings | Uses android.provider.extra.CHANNEL_ID and android.provider.extra.APP_PACKAGE; channel creation is awaited. Source checks pass; settings navigation/custom sound require device testing. |
| VF-09 backup allocation | Wire, plaintext, database and aggregate-photo budgets apply before expensive conversion; streamed responses reject oversized bodies; full-buffer encryption remains conservatively bounded. UTF-8, chunk overflow and encryption tests pass. Native peak memory has not been measured. |
| VF-10 photo ownership | Drafts, queued writes and imports retain photo leases. Cleanup reads all persisted references and only touches owned place files. Failed imports remove only their own files after all workers settle. An explicit commit boundary preserves referenced photos even if legacy metadata fails afterward. Synthetic-file rollback, ownership and worker tests pass. |
| VF-11 encryption | Both local and Drive backups use authenticated encryption; manual passphrases work on both targets; automatic backup uses the device key. Concurrent first backups share key creation. Actual cipher round-trip, wrong-passphrase and key-race tests pass. |
| VF-12 full-dataset search | Search results page through SQLite, including explicit IDs outside the bounded store cache, with stale-request protection. Source/wiring checks pass; large-library scrolling remains device verification. |
| VF-13 decoder advisory | Locally mitigated by patches/decode-uri-component+0.2.2.patch. A malformed-input subprocess regression completes under its deadline; valid Arabic/emoji and query decoding remain correct. npm audit still reports the upstream affected version: see security disposition below. |
| VF-14 Drive deadlines | Listing JSON/body consumption remains inside the abort deadline and has a separate 256 KiB response limit. Downloads use the bounded streaming reader. No live Drive round trip was performed. |

## Backup compatibility and security disposition

Current limits: 32 MiB encoded backup, 12 MiB plaintext payload, 4 MiB database snapshot, and 4 MiB aggregate decoded photos. SQLite serialization and authenticated encryption still require whole buffers. These conservative limits reduce exposure; they are not a measured guarantee for every device. Oversized older backups are rejected without deleting the source file. A streaming format or measured larger budgets would be separate work if larger libraries are required.

Without a manual passphrase, encrypted backups require the original device's SecureStore key. Automatic Drive backup therefore does not provide recovery on another device or after key loss. For portable recovery, create a manual passphrase backup and retain that passphrase. Legacy readable JSON remains importable within the validation and size limits. Encrypted local and Drive round trips were verified with synthetic data, not live cloud credentials.

`npm audit --json` reported 7 moderate affected packages, 0 high and 0 critical in the earlier decoder-only baseline; the final R1-R6 audit disposition is recorded below. They originate from one advisory, [GHSA-vcc3-ghjq-m6fr](https://github.com/advisories/GHSA-vcc3-ghjq-m6fr), propagated through query-string and React Navigation. The local patch replaces exponential recursive malformed decoding with one built-in decode attempt and a literal fallback. Malformed percent sequences now remain literal (with plus normalized to space), rather than partially decoding; valid encoding behavior is retained. The app currently has no NavigationContainer linking configuration exposing external URLs to that parser.

The patch is installed by the existing postinstall patch-package command. Builds that skip install scripts must explicitly run `npx patch-package --error-on-fail`. Audit tools see the published version and do not recognize this source patch; do not describe the audit as clean or remove the patch merely to suppress warnings. Replace it with an Expo-compatible upstream fix only after the malformed-input regression and normal navigation checks pass. Do not force unrelated major upgrades.

## Validation

Final command results are recorded below. Tests use synthetic data, in-memory Node SQLite or mocked native APIs; they never read or reset device data. Historical string-based checks are supplemented by behavioral regressions. `node scripts/review-remediation-probes.cjs` now runs the current behavioral tests instead of printing obsolete defect observations.

- TypeScript: `npm run typecheck` passed on the final source.
- Historical full regression suite: `node --test scripts/*.test.cjs` passed all 130 tests in the original remediation snapshot; current-branch results are recorded below.
- Lint: `npm run lint` passed with zero warnings/errors.
- Historical dependency patch application: `npx patch-package --error-on-fail` passed; the final clean-install patch application and audit results are recorded below.
- Historical dependency audit: the earlier decoder-only check reported 7 moderate, 0 high, and 0 critical findings; final R4 results are recorded below.
- Historical Expo Doctor result: 20/21 checks passed; the final SDK-alignment result is recorded below.
- Android Metro export: passed; 3,825 modules, 7.6 MB Hermes bundle.
- Formatting check: `npm run format:check` passed; all checked source files are formatted.
- Historical baseline comparison: the original remediation snapshot was rechecked against `b22f5fd`; no historical finding is treated as current without the follow-up source, test, or device evidence below.
- Gradle failure investigation: the earlier `java.io.IOException: Unable to establish loopback connection` was in Gradle's host daemon IPC (`PipeImpl`/`UnixDomainSockets`, `SocketException: Invalid argument: connect`), not in project compilation or Android configuration. A standalone Java 17 `Pipe`/`Selector` probe and localhost IPv4/IPv6 binds passed. After stopping stale Gradle daemons, `./gradlew.bat help --no-daemon` passed and the preview build no longer reproduced the daemon failure. The precise OS-level trigger is not established; this was resolved as a host-daemon state/tooling issue, with no Expo prebuild and no native-source regeneration.
- Direct preview build: `android/gradlew.bat :app:assemblePreview -PreactNativeArchitectures=arm64-v8a --console=plain --no-daemon` passed; `BUILD SUCCESSFUL` in 6m 44s, 862 actionable tasks (44 executed, 818 up-to-date).
- Supported launcher build: `build-apk.bat preview --no-pause` passed; `BUILD SUCCESSFUL` in 2m 49s, 862 actionable tasks (31 executed, 831 up-to-date). The produced APK is `android/app/build/outputs/apk/preview/app-preview.apk`, 82,051,378 bytes. `aapt2 dump badging` verified package `com.itwrx.localscout`, version `1.0.0`/versionCode `1`, compile SDK 36 and target SDK 36; `apksigner verify --verbose` verified the v2 signature with one signer.
- Build warnings investigated: Gradle still reports deprecations that will be incompatible with Gradle 10. Direct Gradle execution also reported an Android SDK XML v4 vs tool support up to v3 warning and native hard-link fallback-to-copy messages; neither caused a failed task. These host/toolchain warnings remain documented limitations.
- Device test availability: `adb devices -l` found no attached/authorized device, `emulator -list-avds` returned zero AVDs, and an APK install attempt correctly failed with `adb.exe: no devices/emulators found`. Consequently no new runtime launch, permission, notification, background-location, camera/voice, accessibility, restore/reset, or large-library test can be claimed from this run. Historical screenshots/logs in the workspace were not treated as current verification.

## Current follow-up verification

This section records the current user-reported shopping-list defects and the evidence gathered after rechecking the current code. It supersedes the older shopping-screen limitations above without rewriting unrelated historical findings.

### Reported shopping-screen defects

- The captured current screen was `C:/Users/Desdenova/AppData/Local/Temp/localscout-reported-defects.png`. It showed `Flour` with `ثلاث أكياس`, `Meat` with `كيلو ونص`, `Sugar` with `Translation pending`, enabled green bells, and bright location buttons on items whose saved-place state was stale or not yet reconciled. The add sheet was closed in that capture; an earlier sheet capture showed roughly 73% screen height and a large blank lower region.
- Translation fallback: current source had no built-in `Flour`, `Sugar`, or `Rice` item pairs and rendered an indefinite pending placeholder. Built-in pairs were added for those common items, and unresolved names now fall back to the entered item name rather than an endless pending message. AI translation remains optional and asynchronous.
- Quantity display: card quantities now normalize the reported Arabic phrases to English numeric output (`3 bags` and `1.5 KG`), force LTR rendering for that value, and keep Arabic UI labels separate from the quantity value.
- Notification indicator: item notification color is now driven only by `notificationsEnabled`; enabled item bells and the list-level enabled bell use the same green success palette instead of changing color with place linkage.
- Saved-place indicator: the shopping screen refreshes link state on focus and disables the location action until reconciliation completes. Database reconciliation now fails closed when the database is unavailable, preventing stale in-memory place data from re-enabling the location button.
- Add-item sheet: the shared wrapper supports explicit `enableDynamicSizing`; the add-item sheet disables dynamic sizing and uses one compact `56%` snap point. This removes the automatic content-size detent and reduces the empty lower region while preserving the tab bar.

### Current verification

- Focused shopping regression: `node --test scripts/shopping-list-layout.test.cjs` passed 13/13 after the follow-up changes.
- Historical follow-up suite before R1-R6 restoration: `node --test scripts/*.test.cjs` passed 36/36; the final restored suite result is recorded below.
- Current source gates: `npm run typecheck`, `npm run lint`, `npm run format:check`, and `git diff --check` passed.
- Current Gradle preview verification: forced `android/gradlew.bat :app:assemblePreview --rerun-tasks -PreactNativeArchitectures=arm64-v8a --console=plain --no-daemon` completed successfully in 12m 23s (862/862 actionable tasks executed). The fresh artifact is `android/app/build/outputs/apk/preview/app-preview.apk`, 82,052,990 bytes, SHA-256 `f23063bc0c7003c5a68d5321f018a66aee422f4735754fb47502201ebdc655ae`; `aapt2` reports package `com.itwrx.localscout`, version `1.0.0`/versionCode `1`, compile/target SDK 36, and `apksigner` verifies APK Signature Scheme v2 with one signer.
- Current debug verification: the normal-parallel forced `:app:assembleDebug --rerun-tasks` hit a host-side NDK/Clang `LLVM ERROR: out of memory` while compiling Reanimated C++ (`LayoutAnimationsUtils.cpp`/`ReanimatedCommitHook.cpp`). Retrying with `CMAKE_BUILD_PARALLEL_LEVEL=1 --max-workers=1 -Dorg.gradle.parallel=false` completed successfully in 9m 51s (537/537 actionable tasks executed). The fresh debug artifact is `android/app/build/outputs/apk/debug/app-debug.apk`, 117,884,334 bytes, SHA-256 `0044f5a10f66800ac2821638c9a0000315a199ede08159c623109375e2540939`; `aapt2` reports the expected package/SDK metadata and `apksigner` verifies APK Signature Scheme v2 with one signer. The low-memory Gradle invocation is the reliable debug-build workaround on this host.
- Preview resource verification: the APK resource table maps logical `raw/localscout_default` to the optimized archive entry `res/KK.mp3`; the extracted 47,695-byte entry matches `assets/sounds/localscout_default.mp3` byte-for-byte (SHA-256 `268919494a5c31b69288a0db104f2468196573c6143f8a1405cedc2042caea98`). The embedded bundle contains the updated `56%` snap point, `enableDynamicSizing`, and quantity placeholder markers.
- Debug resource verification: `res/raw/localscout_default.mp3` is present in the fresh debug APK and matches the same 47,695-byte source hash. Debug intentionally has no embedded Metro bundle; its JavaScript is served by Metro when the debug app runs. The verified standalone preview APK contains the embedded updated bundle.
- Native sound source: `app.json` declares `./assets/sounds/localscout_default.mp3`; the native copy at `android/app/src/main/res/raw/localscout_default.mp3` matches the asset byte-for-byte (47,695 bytes, SHA-256 `268919494a5c31b69288a0db104f2468196573c6143f8a1405cedc2042caea98`). The R1 tracking policy and clean-checkout result are recorded in the final section below.
- Device verification: `adb devices -l` currently reports no attached or authorized device. Therefore the fresh preview APK has not been installed or visually rechecked after these follow-up changes. The earlier screenshots were used only to reproduce the reported defects, not as post-fix runtime evidence. A fresh debug rebuild is still required before testing the user’s debug-install path.
- Fresh debug installation/runtime verification remains blocked by the same ADB state: `List of devices attached` is empty. No install, launch, screenshot, UI-tree dump, Metro runtime check, notification-delivery check, or post-fix visual assertion can be claimed.

## Remaining verification for the next AI or maintainer

1. Runtime Android verification is still blocked until a physical device is connected/authorized or an AVD is created. On that disposable profile, check restore/reset while editing and recording, background tracking enable/disable, notification channel settings and sound, screen-reader rating controls, and large-library search pagination.
2. Measure peak memory near each backup limit on a low-memory Android device, and perform local and Drive passphrase restore on a second device using synthetic records. Keep the source backup until restore is confirmed.
3. Track the upstream decoder advisory and remove the patch only when an installed compatible version fixes it. iOS native/background behavior remains unverified on this Windows host.
4. If the Gradle loopback error recurs, stop the Gradle daemons and rerun the supported build with `--no-daemon`; investigate the host's Java/NIO IPC or security tooling rather than changing Expo/native project files. Do not run expo prebuild over `android/`.

Follow the repository's [Expo SDK 57 instructions](AGENTS.md) and [versioned Expo documentation](https://docs.expo.dev/versions/v57.0.0/). Recheck Git status and current code before further edits because this workspace changed during the review. Unrelated logs, sketches, temporary exports and local agent files were excluded from the remediation commit.

## R1–R6 final recheck — 2026-09-09

The current checkout was rechecked against `AGENTS.md` and `FIX_RECHECK_2026-09-09.md` before implementation. Expo SDK 57 versioned documentation was read before dependency changes; it specifies React Native 0.86 / React 19.2.3 and recommends `npx expo install` for SDK packages. No `expo prebuild` was run.

### R1 — tracked Android inputs

- Updated `.gitignore` to track the hand-maintained native project policy: wrapper, wrapper JAR, debug keystore, manifests, Kotlin sources, Gradle inputs, launcher/splash resources, and `res/raw/localscout_default.mp3`; generated build/CMake/Gradle state remains ignored.
- Restored and staged `android/gradlew.bat`, `android/gradle/wrapper/gradle-wrapper.jar`, `android/app/debug.keystore`, launcher/splash resources, and the notification sound. Existing tracked native text files were preserved byte-for-byte; no prebuild or native regeneration was used.
- A disposable clean checkout contained all required native inputs before the build and passed the native tracking regression.

### R2 — decoder patch and clean installation

- Restored `patches/decode-uri-component+0.2.2.patch`.
- A clean `npm ci` ran `postinstall` and applied `decode-uri-component@0.2.2` successfully. `npx patch-package --error-on-fail` also passed.
- The malformed URI subprocess test and valid Arabic/emoji/plus decoding tests pass.

### R3 — behavioral regression suite

- Restored the removed regression helpers, probe runner, and behavioral tests from the verified remediation snapshot, while retaining the new shopping/security tests.
- Final suite: `node --test scripts/*.test.cjs` — **150 passed, 0 failed** in the working tree and in the disposable clean checkout.

### R4 — dependency advisories / Expo compatibility

- Updated only the Expo SDK patch range through the SDK-compatible path: `expo: ~57.0.21`; the lockfile now resolves Expo 57.0.21 and its compatible patch-level toolchain updates. `npx expo install --check` reports **Dependencies are up to date**.
- Restored `patches/image-size+2.0.2.patch`. It guards zero-progress ICNS, HEIF, and JXL parser loops in the exact Metro-transitive `image-size@2.0.2` package. The malformed-container subprocess test passes after clean installation and patch application.
- `npm audit --json` still reports **4 high and 7 moderate** upstream advisories because audit recognizes the published `image-size@2.0.2` range and does not understand the local patch. The high findings are the build-time Metro/image parser chain; no runtime app image-input exploit was demonstrated. The local mitigation is enforced by `postinstall`; use `npx patch-package --error-on-fail` when install scripts are disabled.
- Expo Doctor: **20/21 checks passed**. The sole remaining check is the expected native/app-config synchronization advisory documented by the customized-native policy in `AGENTS.md`; resolving it with prebuild is explicitly prohibited here.

### R5 — saved-place reconciliation fail-closed

- `refreshLinks()` now returns `true` only after the database-backed reconciliation has published its result. Generation supersession and persistence/database failure return false or reject.
- The shopping screen clears readiness before refresh and enables location actions only when the refresh reports successful publication; the action remains disabled on failure/stale state.

### R6 — general Arabic voice quantity parser

- Replaced phrase-specific handling with a shared quantity parser covering unit aliases, Arabic/Persian/Western digits, diacritics, spacing variants, decimal separators, numeric fractions, نص/نصف/ربع forms, spoken number variants, implicit one, and Arabic dual forms across KG, grams, meters, liters, bags, packs, boxes, bottles, and pieces.
- Verified examples include `كيلو ونص → 1.5 KG`, `اتنين كيلو ونص → 2.5 KG`, `متر ونص → 1.5 m`, `اتنين متر ونص → 2.5 m`, Arabic digits, decimal commas, halves/quarters, quantity-before-name and quantity-after-name utterances, and quantity-only safety.
- Voice extraction → screen normalization → store insertion → reload normalization is covered by the restored/new behavioral tests. Voice-added quantities use canonical English/numeric saved values even when the UI language is Arabic.

### Final gates and Android artifact

- `npm run typecheck`: passed.
- `npm run lint`: passed with zero warnings/errors.
- `npm run format:check`: passed.
- `git diff --check`: passed for source changes; the restored historical patch is applied and verified by `patch-package`.
- Clean-checkout supported build: `cmd.exe /c build-apk.bat preview --no-pause` after supplying only disposable `android/local.properties` with the host SDK path, then direct Gradle resume. `:app:assemblePreview` completed successfully in **7m 21s**, **862 actionable tasks** (81 executed, 781 up-to-date).
- Clean preview APK: `D:/Hermes/LocalScout-clean-repro-20260909/android/app/build/outputs/apk/preview/app-preview.apk`; size **82,064,038 bytes**; SHA-256 `40c3f4a966ff79bc6e6fbf72f7818c95125608dfd782b163ab5d5e945d79bc64`.
- `aapt2` verified package `com.itwrx.localscout`, version `1.0.0`/versionCode `1`, compile/target SDK 36, min SDK 24, and ARM64 native code. `apksigner` verified APK Signature Scheme v2 with one signer.
- The APK contains the embedded JS bundle and `res/KK.mp3`; the extracted 47,695-byte sound matches `assets/sounds/localscout_default.mp3` SHA-256 `268919494a5c31b69288a0db104f2468196573c6143f8a1405cedc2042caea98`.

### Unresolved runtime limitation

No Android device or emulator is available in this environment: `adb` and `emulator` are not on PATH and no device was listed during the earlier checks. Therefore no install, package pull/hash comparison, voice-session reproduction, before/after screenshot, UI-tree dump, or runtime notification/location verification is claimed. The clean APK/build and static/behavioral evidence are complete; on-device verification remains pending when an authorized device or AVD is available.

The commit intentionally excludes `tmp/local_scout_debug.db` sidecars, logs, screenshots, the disposable clean checkout, and other local artifacts. `FIX_RECHECK_2026-09-09.md` remains an untracked user-provided checklist and is not included in the remediation commit.
