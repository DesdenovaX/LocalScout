# Verification of agent commit 0e0cef7

Date: 2026-09-09. Compared against fa97e49 and the R1–R6 checklist. Review only; no application fixes or commits made.

## Verdict

Substantial progress: native checkout inputs, security patches and regression coverage are restored, and the user's two-and-a-half examples now normalize correctly. Three reproducible behavior issues remain. Do not mark R5/R6 fully complete yet.

## Remaining findings

### V1 — P2: Preserve Egyptian number aliases in the new quantity parser

Source: src/services/shoppingText.ts, NUMBER_WORD_VALUES (line 41 onward).

The replacement dictionary dropped تلاتة and تمانية, both recognized by the earlier code. The real current parser returns تلاتة كيلو unchanged instead of 3 KG; تلاتة كيلو ونص stays Arabic instead of 3.5 KG; تمانية متر stays Arabic instead of 8 m. These are common variants in the same Egyptian dialect as the user's اتنين example.

Restore existing aliases and cover their fractional forms. Add behavioral table cases for all previously recognized number words so a parser rewrite cannot narrow the supported vocabulary unnoticed.

### V2 — P2: Do not interpret a standalone half as one-and-a-half

Source: src/services/shoppingText.ts:172–174, parseAmountTokens.

Actual parser result: one half kg -> 1.5 KG. The branch treats one followed by a fraction as an additive whole number, even without a conjunction; one half means 0.5. The same branch affects one quarter kg. Preserve enough syntax to distinguish one half from one and a half. Reject or preserve ambiguous expressions rather than silently changing the amount.

Acceptance: one half kg -> 0.5 KG; one quarter kg -> 0.25 KG; one and a half kg -> 1.5 KG; two and a half kg -> 2.5 KG, plus unchanged Arabic half/quarter cases.

### V3 — P2: Recover screen readiness after a superseding successful refresh

Sources: src/screens/ShoppingListScreen.tsx:335–352 and src/store/shoppingListStore.ts:335–356.

The screen sets linksReady=false and observes only the Promise from its focus refresh. If a later background refresh finishes first, it publishes a new items array. The original focus refresh then returns false because its snapshot is superseded. The screen stays disabled even though the latest store result is valid. Background refreshes are triggered by add/edit and other existing callers, so this can occur while the screen remains focused. There is no retry action or subscription that restores readiness.

Reproduced using the actual extracted store refresh method and screen focus effect with deferred mock database queries: start focus refresh A, start refresh B, finish B, then A. Final state was {publishedLinked:true, screenReady:false}.

Fix: represent reconciliation readiness/version in the store and subscribe to the latest publication, coalesce concurrent refreshes, or safely retry a superseded focus refresh. Keep genuine failures disabled and provide an explicit retry. Add a deferred-concurrency behavior test, not merely checks for source strings.

## Verification of completed work

- R1: Git now tracks gradlew.bat, wrapper JAR, debug keystore, launcher/splash assets and the notification sound. Generated build output remains ignored.
- R2: Both decoder and image-size patches are tracked; postinstall remains configured. The agent documents successful clean-install application; this review inspects the patches and runs their restored regression tests without repeating npm ci in the working installation.
- R3: Previous behavioral tests/helper/runner are restored alongside the new tests.
- R4: The scoped image-size patch adds progress guards in ICNS/HEIF/JXL loops for CommonJS and ESM entries. Upstream audit counts should remain separate from locally mitigated behavior.
- R5: A rejected persistence operation no longer directly enables stale actions, but V3 remains.
- R6: Real parser checks confirmed اتنين كيلو ونص -> 2.5 KG and اتنين متر ونص -> 2.5 m. V1/V2 remain.

The new test named voice-to-saved-item path normalizes extracted quantity before store insertion is a set of source regex assertions. It does not actually execute voice extraction, insertion or reload. Replace/supplement it with the end-to-end mocked behavioral regression requested by the checklist. Likewise, the current fail-closed test does not exercise concurrent refreshes.

## Validation results

- npm run typecheck: passed.
- npm run lint: passed, no warnings/errors.
- node --test scripts/*.test.cjs: 150 passed, zero failed.
- npm audit --json: 4 high, 7 moderate, zero critical upstream entries; local patch presence does not clear published-version audit counts.
- Independent parser and deferred-refresh probes reproduced V1–V3 despite the passing suite.
- Native build not repeated in this review; clean-build evidence in REMEDIATION_RESULTS.md is agent-reported.

## Device evidence

A Samsung SM-N975F (ADB serial RZ8MA1H38RX) is now connected and authorized. Captured the launcher, brought the existing LocalScout task to the foreground, then captured tmp/recheck-0e0cef7-app.png. The app capture is black apart from system UI; it does not verify shopping quantities. Installed package reports version 1.0.0 / code 1 and lastUpdateTime 2026-09-09 08:12:30. Its binary was not matched to commit 0e0cef7, and no replacement APK was installed or user items modified. Do not attribute the black capture to this commit without checking the installed bundle and runtime logs.

The earlier untracked checklist and SQLite sidecars were preserved. Screenshots are local evidence and must not be committed as synthetic fixtures. The prior observation about tracked debug data remains outside the R1–R6 source repair scope and still warrants review before publication.

## V4 — P1: Fix the Preview build's Windows EPERM bundle failure

Added from the user's build-apk.bat output on 2026-09-09. This is a new build blocker alongside V1–V3; earlier successful-build evidence does not resolve this later failure.

### Confirmed evidence

User-provided log: C:/Users/Desdenova/.codex/attachments/763634d1-a455-4c82-9cdb-d3990727f111/pasted-text.txt.

The failing task and first actionable error are:

```text
> Task :app:createBundlePreviewJsAndAssets
Error: EPERM: operation not permitted, unlink 'D:\Hermes\LocalScout\android\app\build\generated\assets\react\preview\index.android.bundle'
> Task :app:createBundlePreviewJsAndAssets FAILED
Execution failed for task ':app:createBundlePreviewJsAndAssets'.
> Process 'command 'cmd'' finished with non-zero exit value 1
BUILD FAILED in 5m 36s
340 actionable tasks: 65 executed, 275 up-to-date
```

Read-only inspection after the failure found that exact generated bundle exists, is zero bytes, and has the Archive attribute (not ReadOnly). This is evidence of unusable generated output, not proof of the underlying cause. The log does not identify a locking process or prove an ACL problem. Do not label it an application TypeScript error, the earlier Gradle loopback failure, or an out-of-memory failure.

### Implementation and diagnosis steps for GPT-5.6 Luna

1. Read AGENTS.md and the exact Expo SDK 57 documentation before code changes. Recheck HEAD and current diffs. Work from this combined report; preserve the completed R1–R4 repairs and implement V1–V3 as well.
2. Reproduce with one build running from this checkout. Capture the full log and process exit code. Inspect the generated file attributes/ACL and identify any process holding the exact bundle path using an available Windows handle diagnostic. Check whether a second build, bundle watcher, editor or scanning process is involved, but report these only as hypotheses until demonstrated. Do not kill all node/java processes or disable security software.
3. Inspect the installed Expo/RN bundling task and the unlink call identified by a stack trace. For a targeted diagnostic, run android/gradlew.bat :app:createBundlePreviewJsAndAssets --stacktrace --info --console=plain from the repository root. Keep the failure's original exception in logs. Do not change dependency versions simply to remove unrelated warnings.
4. Resolve the demonstrated cause. If another build owns the output, wait for it or stop only the identified project-owned process when appropriate. If permissions are wrong, correct only the demonstrated project/generated-path issue; do not grant broad filesystem permissions or make administrator execution the standard fix.
5. Once no writer owns the output, regenerate only the affected generated bundle/output. Before deleting or moving anything, resolve the absolute path and confirm it stays under D:/Hermes/LocalScout/android/app/build/. Use native PowerShell -LiteralPath operations for any cleanup. Never delete hand-maintained android sources, debug.keystore, wrapper files, app databases, photos or existing backup files. A full native prebuild is prohibited. Do not make whole-repository cache deletion the normal build path.
6. Harden build-apk.bat only where evidence warrants it: prevent concurrent launcher builds targeting the same output or provide a clear active-build diagnostic; keep full logs and nonzero exit codes; provide actionable EPERM/path diagnostics. If a transient-lock retry is justified, bound retries and delays and retain the original error when exhausted. Never hide the failure, create an empty placeholder bundle, or declare success because an older APK exists.
7. Ensure the normal supported command build-apk.bat preview --no-pause completes after the fix. A direct Gradle command is diagnostic evidence, not a replacement for validating the launcher the user actually runs. Preserve the installation prompt and do not automatically replace the user's installed application as part of a build-only check.

### Warnings to distinguish from the blocker

| Log message | Disposition |
| --- | --- |
| Hard link from C: Gradle cache to D: project failed; doing a slower copy | The log explicitly reports a copy fallback. Not the failed task. The cross-volume paths explain why a hard-link optimization cannot be assumed to work; do not relocate caches just to silence it. |
| SDK XML v4 encountered by tooling supporting up to v3 | Toolchain alignment follow-up. Identify the actual Android SDK/command-line-tools versions and paths before changing them. It did not stop this build at that point. |
| Kotlin deprecated APIs, parameter-name and unchecked-cast warnings in react-native-screens | Dependency warnings, not this unlink error. Avoid editing unrelated native library APIs to chase warning-free output. |
| Deprecated Gradle features incompatible with Gradle 10 | Use --warning-mode all to attribute them and document compatible follow-up work. Do not upgrade Gradle to 10 or change the Expo/RN matrix to silence the warning. |
| checkKotlinGradlePluginConfigurationErrors SKIPPED | A task name/status, not an actual compilation error. |

### Acceptance checks

- The ordinary launcher Preview build passes, then an immediate second incremental Preview build also passes without manual broad cleanup.
- The bundle task generates a nonempty usable bundle, and the newly produced APK contains its embedded JavaScript and the expected notification sound.
- Record APK path, timestamp, size and SHA-256 to distinguish the successful output from an older APK. Verify package/signature with available Android SDK tools.
- If launcher concurrency handling is added, exercise two simultaneous launches: the second should wait safely or exit with a clear message, without corrupting output or disturbing the first build. Verify failure paths release any lock they create.
- On a deliberately simulated build failure, the launcher returns nonzero and never reports an existing APK as newly built or proceeds to installation.
- Run TypeScript, lint, all behavioral regressions, and the V1–V3 reproductions after the final source changes. Supplement source-regex tests with real behavior tests for quantity saving/reload and overlapping refreshes.
- Update this report with the demonstrated EPERM cause, exact repair, final command results and unresolved warnings. If the cause cannot be established, explicitly report that and the observations; do not claim that a one-off passing rerun proves a durable fix.

## Consolidated work order

For GPT-5.6 Luna: address V4 first to restore a reliable build, fix the V1/V2 quantity parsing cases and V3 refresh readiness race, then run all acceptance checks and update this same report. Keep changes small and test each finding separately before the full suite. Do not reapply resolved historical findings, force framework upgrades, regenerate the customized native project, or include personal logs/databases/screenshots in a code commit. No application or build script was modified when adding this log analysis.


---

## Remediation response — 2026-09-09 (V1–V4)

Implemented after this report was written. All four findings are fixed and verified with behavioral tests plus two consecutive ordinary Preview launcher builds. Commit: recorded after staging (see Git).

### V4 — demonstrated root cause and fix

- Reproduced with `cmd.exe /c build-apk.bat preview --no-pause` (exit 1, `:app:createBundlePreviewJsAndAssets` failed; same error text as the user log). The targeted `gradlew :app:createBundlePreviewJsAndAssets --stacktrace --info` run produced the underlying command and error:
  - `cmd /c node ...@expo/cli... export:embed --platform android ... --bundle-output android\app\build\generated\assets\react\preview\index.android.bundle ...`
  - `Error: EPERM: operation not permitted, unlink 'D:\Hermes\LocalScout\android\app\build\generated\assets\react\preview\index.android.bundle'`
- The stale generated bundle was a 0-byte file from 10:40. `icacls`/`Get-Acl` show the file and its parent directories are owned by `BUILTIN\Administrators` with inherited `BUILTIN\Users:(RX,W)` — write/execute but **no delete-child right**, which `unlink` requires.
- Ruled out: the unrelated warnings (hard-link copy fallback, SDK XML v4, Kotlin deprecations, Gradle 10 deprecations), a live Metro/Node process (none running; verified via `tasklist` and CIM), and the Gradle daemon (`gradlew --stop` did not restore deletion; direct `fs.unlinkSync` still EPERM).
- Demonstrated by experiment: a freshly created file/directory under the same parent is fully user-owned and deletable; the inherited legacy ACL is the cause, not a live lock.
- Fix (root cause, no broad cleanup, no prebuild, no dependency change):
  - `android/app/build.gradle` now sets `layout.buildDirectory` to a fresh `${rootDir}/app-build` and `externalNativeBuild.cmake.buildStagingDirectory` to `${rootDir}/app-cxx`, moving all generated app output out of the inherited-ACL tree. Both new roots are ignored in `.gitignore`.
  - `build-apk.bat` APK paths and clean-build cleanup paths updated to the same roots.
  - A repair to the old tree itself was attempted but requires elevation; it was not applied and is not needed with the new roots. The old stale tree remains in place, untouched.
- Acceptance verified:
  - Ordinary `build-apk.bat preview --no-pause` run 1: exit 0, `BUILD SUCCESSFUL in 7m 55s`, Metro wrote a 6,038,840-byte bundle to the new root, APK created, install skipped (no device).
  - Immediate second run: exit 0, `BUILD SUCCESSFUL in 3m 32s`, bundle task up-to-date, APK created again, install skipped.
  - No EPERM in either run; TypeScript gate passed inside the launcher both times; the launcher’s existing failure path (`BUILD RESULT` check, `No new APK was installed`) was preserved and exercised by the earlier reproductions.
  - APK evidence: `android/app-build/outputs/apk/preview/app-preview.apk`, 82,068,358 bytes, modified 2026-09-09 13:40:38 +03:00, SHA-256 `cc79759b400664d170526f7b61bdf1d89cd06af76c90e9f9f2e6011224b22f65`; `aapt2` confirms `com.itwrx.localscout`, compile/target SDK 36, arm64-v8a; embedded `assets/index.android.bundle` matches the generated bundle byte-for-byte; embedded `res/KK.mp3` matches the tracked notification sound byte-for-byte; `apksigner` verifies APK Signature Scheme v2 with 1 signer.
  - Native toolchains also consumed node_modules build trees under the legacy ACL without error this session; the two relocations cover the paths that the ordinary build demonstrably deletes/rewrites.

### V1 — Egyptian number variants restored

- `NUMBER_WORD_VALUES` now includes `تلاتة`/`تلاته`/`تلات` → 3 and `تمانية`/`تمانيه`/`تماني` → 8, with fraction and unit interactions intact.
- Behavioral coverage (executes the real parser): `scripts/shopping-quantity-v1-v2.test.cjs` asserts `تلاتة كيلو ونص` → `3.5 KG`, `تمانية متر` → `8 m`, `تمانية متر ونص` → `8.5 m`, including spelling variants and item-name split boundaries.

### V2 — English standalone-fraction semantics fixed

- `parseAmountTokens` now treats `one half`/`one quarter` (no conjunction) as 0.5/0.25 instead of 1.5/1.25, while `one and a half` and `two and a half` keep additive semantics and Arabic fraction phrases are unchanged.
- Behavioral cases (same executable test): `one half kg` → `0.5 KG`, `one quarter kg` → `0.25 KG`, `one and a half kg` → `1.5 KG`, `two and a half kg` → `2.5 KG`; Arabic `نص كيلو`, `ربع كيلو`, `كيلو ونص`, `اتنين كيلو ونص` remain as before.

### V3 — superseded refreshes can no longer strand the screen disabled

- New `src/services/shoppingLinkRefresh.ts` coalesces overlapping `refreshLinks()` calls into one in-flight publication and, when the item snapshot changes mid-flight, retries against the newest items (bounded attempts). The store wires the full database-backed reconciliation into it; the screen keeps fail-closed readiness and now also shows a nonblocking refresh/failed notice with an explicit **Retry** button (`shopping.linksRefreshing`, `shopping.linksRefreshFailed`, `shopping.retryLinks` in both translations).
- Behavioral coverage: `scripts/shopping-link-refresh.test.cjs` runs the real coordinator with deferred reconciliation and asserts the exact V3 race (overlap coalesces to one publication), the superseded-snapshot retry against newest items, and genuine failure staying disabled until an explicit retry succeeds. `scripts/shopping-item-pipeline.test.cjs` executes the real voice→draft→saved→reload normalization (`تلاتة كيلو ونص سكر` → saved as `3.5 KG`, `one half kg rice` → `0.5 KG`).

### Gate results

- `npm run typecheck`: passed.
- `npm run lint -- --max-warnings 0`: passed, zero warnings.
- `npm run format:check`: passed.
- `node --test scripts/*.test.cjs`: **160 passed, 0 failed** (includes the new behavioral suites; stale source-only assertions were updated to current contracts).
- `git diff --check`: clean.
- Device: `adb devices` lists no attached device, so on-device runtime verification (voice capture, UI-tree/screenshots, install) remains unperformed; the installed-app observation in the device-evidence section above is unchanged by this work.
- `build-apk.bat` was validated with two consecutive ordinary Preview runs (above); a passing direct Gradle command was never used as a substitute in this pass.
