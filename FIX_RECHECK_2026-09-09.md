# Fix verification — 2026-09-09

Reviewed HEAD: `fa97e497e4086f19e8aeed27fa76317cea253839` on main.
Compared with verified remediation snapshot `b22f5fd`.

## Verdict

Not ready to mark complete. Most earlier service fixes remain unchanged and the current source passes its checks, but the committed repository has lost required build inputs, its security patch and regression coverage. Existing-workspace builds can hide these losses.

## Findings

### R1 — P1: Restore native build inputs to version control

Location: `.gitignore:44`, `build-apk.bat:58`, `android/app/build.gradle:107`.

`git ls-files android` does not include `android/gradlew.bat`, `android/gradle/wrapper/gradle-wrapper.jar`, `android/app/debug.keystore`, the launcher/splash bitmap resources, or `android/app/src/main/res/raw/localscout_default.mp3`. The launcher and wrapper/assets existed in the earlier remediation snapshot; the sound exists locally but is also ignored. `/android` prevents additions under that directory. A fresh checkout fails the supported launcher's explicit gradlew check; missing signing/resource inputs remain blockers after that is fixed. Local APK success uses ignored files and is not reproducible checkout evidence.

Fix: implement the partial-tracking policy in AGENTS.md, track the hand-maintained sources/assets and required wrapper/signing inputs, keep generated outputs ignored, and validate from a separate clean checkout. Do not prebuild over the customized native project.

### R2 — P1: Restore the decoder patch before fresh installation

Location: `package.json:80`, `package-lock.json:5104`; missing `patches/decode-uri-component+0.2.2.patch`.

The lockfile still installs decode-uri-component 0.2.2 and postinstall still runs patch-package, but the patch directory/file is absent from both disk and HEAD. This machine's node_modules still contains the patched implementation. A fresh npm install/ci will therefore restore the vulnerable published implementation without the mitigation described in REMEDIATION_RESULTS.md. No replacement override or patch was found. External navigation linking is not configured, so this finding does not assert an exposed remote app attack path.

Fix: restore the reviewed patch from b22f5fd (or a validated compatible replacement), preserve install-script enforcement, and restore/run the malformed-input regression against a clean installation.

### R3 — P2: Reinstate the removed behavioral regression suite

Location: deleted `scripts/remediation-*.test.cjs`, `scripts/test-support.cjs`, `scripts/review-remediation-probes.cjs` and `scripts/cr-*.test.cjs`; `REMEDIATION_RESULTS.md:71`.

The former 130-test suite is gone. The current 36 tests pass but do not replace the removed SQLite transaction, reset/restore barrier, photo rollback, credential-race, voice cancellation and decoder behavior checks. The report still describes protections and a probe runner that are no longer reproducible from this checkout. The new sound test checks the local filesystem, so it passes despite the resource being absent from Git.

Fix: recover the relevant tests/helper/runner from b22f5fd, retain the new shopping tests, and add Git tracking assertions for required native files. Run all tests on a clean checkout instead of accepting the reduced count as equivalent evidence.

### R4 — P2: Resolve or accurately disposition current image-size advisories

Location: `package-lock.json:7782`, `REMEDIATION_RESULTS.md:32` and `:44`.

Current npm audit reports 11 affected packages: 4 high, 7 moderate, 0 critical. The high entries are image-size 2.0.2 and its Metro dependency chain, for malformed-image infinite loops. The report's zero-high statement is no longer accurate. This is a build-tool image parsing exposure; no production app exploit was demonstrated. The report must distinguish that from a remotely reachable runtime vulnerability.

Sources: [ICNS advisory](https://github.com/advisories/GHSA-w3rx-r6r6-pgpr), [JXL/HEIF advisory](https://github.com/advisories/GHSA-5p2g-fcmc-qvqq). These currently list versions through 2.0.2 as affected. npm's fixAvailable flag alone is not proof of a compatible remediation.

Fix: investigate a compatible fixed implementation or scoped patch, verify malformed-image termination in an isolated subprocess, rerun the bundle check/audit, and update the report with the actual remaining exposure. Do not blindly force a framework upgrade.

### R5 — P2: Keep saved-place actions disabled when reconciliation rejects

Location: `src/screens/ShoppingListScreen.tsx:338–342`, `src/store/shoppingListStore.ts:350`.

The focus effect suppresses refreshLinks rejection and unconditionally sets linksReady=true in finally. If updateShoppingLinksSync throws (for example a SQLite write failure), the store never publishes the reconciled flags and old item.isLinked values remain. The screen then enables an action based on those stale flags, defeating the new fail-closed behavior. The current regression only inspects the search helper's catch block and misses this failure path.

Fix: enable readiness only after successful reconciliation/publication; preserve the disabled state and expose a retry on failure. Add a behavior test with a stale linked item and a rejected persistence step. Also ensure readiness represents a published refresh rather than an early-returned/superseded one.

## Verification performed

- npm run typecheck: passed.
- npm run lint: passed.
- node --test scripts/*.test.cjs: 36 passed, zero failed.
- npm audit --json: 4 high, 7 moderate, zero critical.
- Source comparison: only eight files under src differ from b22f5fd; most prior service fixes are retained. Repository packaging/tests have much larger differences.
- Git tracking checks directly confirmed missing build/security files; a full reinstall or destructive cleanup was not performed.
- No native build or device runtime check repeated in this review; older report evidence is not represented as a new check.

## Additional data-handling observation

`tmp/local_scout_debug.db` is committed and contains 43 place rows, 5 shopping items and 6 app_json rows. Numerous logs/screenshots are also tracked. Only schema names and counts were inspected; values were not printed and the records were not established to be synthetic. Review these artifacts before publishing the repository, and keep deliberate test fixtures explicitly synthetic. No credentials or private record contents are reproduced here.

The read-only SQLite inspection created untracked WAL/SHM sidecars. Cleanup was rejected by automatic approval review because deleting database sidecars may affect state; they were left untouched. A separate untracked package.json temporary file appeared during checks and was also left untouched. Application files were not modified and no commit was created by this review.

## R6 — P2: Normalize spoken Arabic fractional quantities across units

User requirement (2026-09-09): voice-added quantities must display Western numeric amounts with English units even in the Arabic interface. For example, كيلو ونص means 1.5 KG and اتنين كيلو ونص means 2.5 KG. Apply the same behavior to meters and other supported measurement units; do not solve this with a few hard-coded whole phrases or depend on AI translation succeeding.

### Confirmed current behavior

Executed the actual src/services/shoppingText.ts module through TypeScript transpilation with localizeShoppingQuantity(input, "en"):

| Input | Current output | Required output |
| --- | --- | --- |
| كيلو ونص | 1.5 KG | 1.5 KG |
| اتنين كيلو ونص | 2 كيلو ونص | 2.5 KG |
| متر ونص | متر ونص | 1.5 m |
| اتنين متر ونص | 2 متر ونص | 2.5 m |
| كيلو و نص | كيلو و نص | 1.5 KG |

The exact first phrase already works in this checkout. If the installed app still shows that exact phrase in Arabic, check the actual stored/transcribed text, spacing variants, and installed bundle version before concluding the same source is running. Do not replace a fresh runtime check with historical screenshots.

### Implementation work

1. In src/services/shoppingText.ts, replace the phrase-specific fractional case with a deterministic parser: normalize Arabic/Persian digits, diacritics and whitespace; recognize number-word variants, unit aliases, implicit one and dual forms; combine a whole amount and fraction before formatting.
2. Support نص/نصف, ونص/و نص, and equivalent نصف variants; include quarter forms ربع and وربع consistently. Examples: نص كيلو -> 0.5 KG; كيلو وربع -> 1.25 KG; اتنين كيلو ونصف -> 2.5 KG; مترين ونص -> 2.5 m. Preserve decimal input such as ٢٫٥ كيلو -> 2.5 KG.
3. Resolve units through one shared alias table, with consistent English display labels (KG, g, m, L, etc.). Add missing supported unit aliases deliberately. Do not treat a count word as a conversion factor or convert between units unintentionally. Preserve ambiguous/unrecognized text rather than inventing an amount.
4. Trace src/services/voiceExtraction.ts -> ShoppingListScreen voice handler -> store creation -> cleanShoppingQuantity -> card formatting. Apply the same normalization for voice/manual input, existing saved quantities and AI-disabled/error fallback. Keep item names separate from quantities when splitting complete utterances such as عايز اتنين كيلو ونص سكر.
5. Extend splitShoppingQuantity so compound fractions are not partially stripped into the item name or left behind. Avoid a match that consumes only اتنين كيلو and leaves ونص attached to the name. Test both quantity-before-name and quantity-after-name.
6. Add behavioral tests that call the real parser, not source-string assertions. Cover every table row, half/quarter/dual forms, Arabic and Western digits, whitespace variants, existing English quantities, missing/unknown values, multiple units and complete voice utterances. Add an integration regression proving a voice result creates an item with the correct displayed quantity after store reload.
7. Rebuild the app used for verification and check a fresh voice session with several items and different units. Record the installed build and capture a screenshot showing the corrected quantities. Do not call the UI fixed based only on a mocked or formatted string test.

### Screenshot status

A fresh screenshot was requested. On this turn, Android SDK platform-tools adb devices -l returned an empty device list. No screenshot was captured and no current-screen claim is made. Connect/unlock the phone, enable USB debugging and authorize this computer (or start an emulator), then open the affected shopping list and capture it. An uploaded screenshot is also valid visual evidence, but should be labeled user-provided.

## Work order for the implementing AI

Recheck HEAD and AGENTS.md first. Address R1 and R2 so a clean checkout reproduces the build and security mitigation; reinstate R3 tests; investigate R4 without forced upgrades; fix R5 reconciliation and R6 quantity parsing. Separately review the tracked debug artifacts for accidental private data. Run typecheck, lint, the restored full suite, dependency audit and the supported Android build. Update this report with evidence and remaining device limitations. Preserve unrelated user changes; do not rewrite Git history or publish anything as part of these repairs.
