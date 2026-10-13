LOCALSCOUT — HOW TO REVIEW DRAFT
13 October 2026 · release 1.0.6 / code 8 · English and Egyptian Arabic (ar-EG)

Review: http://127.0.0.1:4185
Egyptian Arabic: http://127.0.0.1:4185/?lang=ar
Open index.html directly if the review server is stopped, or start it from
the project root with: node docs/how-to-draft/serve.cjs

This review source contains 27 guides and 121 numbered steps. They are now
bundled in Android Settings → How to. This localhost viewer remains a
review copy; the app uses native UI, generated content, and local WebP
assets rather than this website.

Use the search field or topic list. Switch English/Arabic and light/dark
appearance. Tap a screenshot to enlarge it. Orange outlines identify the
control for a step when available. The original app PNGs are unaltered; AI Studio browser JPEGs are cropped to exclude account identity.

Write comments in the box under each guide. Notes are stored locally in
the current browser. Use Export review notes to download a JSON file.
To share your feedback in this chat, attach the export or describe the
guide and step you want changed.

CAPTURE SCOPE
Screenshots were captured from a dedicated Android emulator using the
current preview APK. They use demonstration places and shopping items.
The initial set used a dedicated guide AVD. Later, at the user's request, Pixel_10_Pro was upgraded in place from 1.0.3 to the current preview APK and its saved API key was used through the app. The key was not copied or included in screenshots.
Uninstall/reinstall recovery is tested only on the dedicated guide AVD.
No AAB was built. No messages or share files were sent.

All guide text is bilingual. Screenshot variants are selected when
available; captions identify a different language/theme used as a
reference. Some Android permission and picker screens vary by device.

Arabic narration, titles, notes, and review controls use Egyptian Arabic,
as requested. Quoted app button names retain their visible wording so
readers can find them in the Android screenshots. Existing screenshots
are genuine captures; rewriting the narration does not alter their text.

PENDING REAL CAPTURES
- Live photo identity/GPS verification and its accepted result.
- A completed voice-dictation result (the microphone dialog is captured; the shared editable review form has a clearly labelled manual example).
- Signed-in Google Drive backup success.
These need a configured AI key/speech service or a demonstration Google
account. Pending steps are visible and explain what capture is missing.
No mock AI results or fake successful verification screenshots are used.

The photo-name popup now prefers a current 1.0.5 real gallery-AI capture in Arabic. The earlier 1.0.4/code 6 reference is retained but is no longer the preferred popup. Gallery images cannot supply live-GPS verification.

PHOTO CREDIT
See PHOTO_CREDITS.txt for the storefront image source and CC BY-SA 4.0
license. The fixture appears in walkthrough screenshots, including the attributed native guide assets.

FILES
write-guides.cjs: authored guide text and generated metadata.
guides.json / guides-data.js: generated bilingual review content.
screenshots/: original app screenshots.
capture-records/: capture metadata/XML and browser review QA images.
capture.cjs: defaults to emulator-5580; set LOCALSCOUT_GUIDE_SERIAL to capture another authorized emulator. Dimensions are read from the actual PNG.
check-viewer.cjs: review viewer checks using the bundled browser runtime.

Native integration completed on October 13. The packager is
scripts/package-how-to-guides.cjs; generated app content is in
src/content/howTo and assets/how-to. Native validation covered offline
loading, search, navigation, screenshot zoom, both languages and themes.
See artifacts/how-to-native-validation.json. No AAB was created.

CONFIGURED-EMULATOR FOLLOW-UP
Real gallery AI recognition returned STARBUCKS COFFEE and Coffee Shop/Cafe suggestions. Manual name entry and using the detected photo name were exercised. The gallery example remained Manual Add after saving, as required. The verification guide illustrates that suggestions-only branch; it does not claim a successful live-GPS verification.

This AVD produced black timestamped still-camera frames despite showing the intended input in its preview, with image-file and virtual-scene backends. Automated gRPC microphone input hung the emulator and was stopped; no completed speech result is claimed. The emulator was recovered without wiping its data. A real-device capture or a functioning emulator camera/audio backend is needed for those remaining acceptance checks. Google Drive success was not captured and no existing cloud backup was replaced.

REVIEW FOLLOW-UP — 13 OCTOBER 2026
Added a separate beginner Google AI Studio key guide, including Google sign-in, first-visit terms, default/new projects, key creation/copy, optional billing, and LocalScout setup. Official links accompany external steps. Genuine browser crops show the overview and creation dialogs without account identity or keys; no Google project or credential was created. The project list hit a network error, so its empty state is explicitly labelled.
Checked the middle button against app code: default Add place; Camera in place forms and camera preview; Add item in Shopping; Voice in an open shopping form. Updated the relevant guides in English and Egyptian Arabic.
The photo review now uses separate name/location radio choices and one Done action, with a quiet Cancel beside it. Actual updated Arabic emulator screenshots replace the earlier layout.
