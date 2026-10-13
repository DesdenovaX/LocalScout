# LocalScout — Google Play Data safety and disclosure worksheet

**Draft for review — verify against the exact release build and Play Console questions before submission.**  
**Reviewed against code on:** September 29, 2026

## App behavior verified in code

- Local-first place directory and shopping-list data are saved on the device; no LocalScout-operated backend, advertising SDK, analytics SDK, or crash-reporting SDK was found in the project scan.
- The publisher confirms this current phase has no LocalScout server, app-account creation, ads, in-app purchases/subscriptions, analytics, or crash-reporting service. Those are planned future features and are not current-build disclosures. Update the policy, Data safety answers, consent flows, and SDK declarations before adding any of them.
- Optional Google AI calls transmit a selected shop/place photo, recognized voice transcript, or user-entered category/tag/shopping-item text to Google's AI API for extraction or translation. The user supplies the Google AI API key; it is stored in device secure storage.
- Voice input uses the device speech-recognition service with on-device recognition not required. Audio handling and possible remote processing depend on the recognition provider and device settings. LocalScout receives the transcript and does not intentionally retain the audio recording.
- Explorer Mode requests background location while enabled. Coordinates are compared on-device with saved place coordinates to generate nearby notifications; there is no LocalScout location server.
- Optional Google Drive backups contain place records, notes, photos, shopping data, and database data. The payload is encrypted before upload, but the recovery key is stored in the same private Drive app-data area. Google account email/profile and `drive.appdata` OAuth scopes are requested for Drive access.
- Map tile requests go to OpenFreeMap, OpenStreetMap, or Esri based on selected style. A platform geocoder may process coordinates when the app requests location enrichment.
- The user can clear/reset local app data. Backup settings includes an action to delete LocalScout Drive backups and the recovery key, then revoke Google access; verify this behavior in the release build before submission.

## Likely Data safety categories to evaluate

| Play category                               | App flow                                                                                                                                                                            | Draft treatment                                                                                                                                                                                        |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Photos and videos                           | Place photos saved locally; a user-selected photo is sent to Gemini for extraction; photos can be part of a Drive backup                                                            | Mark as transmitted off-device for the relevant use. Gemini is user-triggered; Drive upload is user-enabled. Disclose both destinations and purposes in-app.                                           |
| Other user-generated content / app activity | Place records, notes, categories, tags, shopping items, and voice transcripts; some terms are sent to Gemini for extraction or translation; user-requested backups include app data | Mark data types that are transmitted off-device. Map text into the closest Play categories in the current form; do not assume local-only because the app has no developer server.                      |
| Audio                                       | Microphone input is handled by the device speech-recognition service; `requiresOnDeviceRecognition` is false; LocalScout receives a transcript                                      | Treat audio as potentially transmitted to the configured recognition provider. Verify provider behavior on supported devices and disclose possible online processing.                                  |
| Precise / approximate location              | Current device location is used locally for nearby checks; map tile requests include the viewed map area; country enrichment calls the platform geocoder                            | Confirm whether the geocoder transmits exact coordinates and whether map tile coordinates count as approximate location in the final build. If transmitted, include those location types and purposes. |
| Personal info — phone/email/name            | Optional Google Sign-In requests email/profile scopes for Drive; user-entered phone numbers or notes may be part of AI input or backups                                             | Verify the native sign-in data actually received/used, and classify user content if it contains personal info. Do not claim the app never receives or transmits it.                                    |
| Device or other identifiers / diagnostics   | No app analytics, advertising, or crash-reporting SDK found in the project/package scan                                                                                             | Tentatively not collected by LocalScout; recheck transitive SDKs, Play services, and the final merged release manifest before submission.                                                              |

## Provisional Play declarations

- **Does the app collect or share required user data types?** **Yes for data transmitted off-device**, including user-selected photos/text sent to Gemini and data uploaded to Drive. Google Play defines collection as transmitting app user data off-device, including to a third party. Complete exact data-type and purpose selections after verifying platform speech/geocoding behavior.
- **Is data encrypted in transit?** App-controlled Google AI, Drive, OAuth, and map-tile URLs use HTTPS. Verify the speech-recognition provider's transport before declaring that _all_ collected data is encrypted in transit.
- **Can users request data deletion?** Local saved data can be cleared/reset. A control is available to delete the app's Drive backups and recovery key and disconnect Drive; verify it in the release build.
- **Account creation/deletion:** LocalScout has no LocalScout account creation flow. Google sign-in is used optionally to authorize Drive. Confirm whether Play Console considers any account feature to be offered and whether Google account disconnection/removal needs an in-app path.
- **Ads:** No ads or ad SDK found in the project scan; confirm no monetization/SDK additions before release.
- **Data sharing:** The app sends feature inputs to Google AI and uploads backups to Google Drive. The Play form's “shared” classification must match Google's current service-provider exceptions and actual Google API terms; do not answer “no sharing” without resolving this.

## Required in-app prominent disclosures

1. **Before requesting background location:** “When Explorer Mode is on, Local Scout accesses your location in the background, even when the app is closed, and compares it on this device with saved places and shopping items to send nearby reminders. Android shows a persistent notification while it is on. You can turn it off here anytime.” This wording is now in the existing Explorer Mode confirmation, in English and Arabic.
2. **Before sending a photo to Google AI:** “To extract place details, LocalScout sends the selected photo to Google's Gemini API. Continue?”
3. **Before starting voice input / sending a transcript to Google AI:** “Your device's speech-recognition service processes microphone audio and may send it online depending on the provider and settings. If you use AI item extraction, the recognized transcript is sent to Google's Gemini API.”
4. **Before enabling Google Drive backup:** “A backup can include your saved places, coordinates, phone numbers, notes, categories, shopping data, and photos. It is encrypted before upload. LocalScout also stores the recovery key in the same private Google Drive app-data area so the backup can be restored on another device.”

## Items that need confirmation before final submission

- Publisher confirms the operator name `IT.WrX inc.` and public contact `it.wrx.inc@proton.me`. The published HTTPS policy URL is https://desdenovax.github.io/localscout-privacy/.
- Publisher has decided LocalScout is **not for children**. Configure the Play Console target audience for **18 and older only**, and keep the store listing and marketing materials adult/general-utility focused. Do not select child age groups. The current app uses foreground and background location, which Google Play says apps directed at children must not request.
- Speech-recognition providers used on supported Android/iOS devices and their configured/default audio handling.
- Whether the selected map style, reverse geocoder, and any optional system services are all represented in the final production build.
- Full transitive SDK and final merged-manifest review before submitting the Play form.
