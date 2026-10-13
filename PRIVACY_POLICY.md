# LocalScout Privacy Policy

**Published:** https://desdenovax.github.io/localscout-privacy/  
**Last updated:** September 29, 2026

LocalScout helps you save and find nearby places and manage shopping lists. This policy describes the current app version only. The publisher says LocalScout currently has no developer-operated server, app-account creation, ads, in-app purchases or subscriptions, analytics, or crash-reporting service. If those features are added, the policy and Google Play Data safety answers must be updated before they are introduced.

## Who operates LocalScout

LocalScout is operated and published on Google Play by **IT.WrX inc.** For privacy questions, contact **it.wrx.inc@proton.me**.  
Privacy policy URL: **https://desdenovax.github.io/localscout-privacy/**

## Information you choose to save

You may save place and business names, phone numbers, categories, tags, notes, ratings, opening hours, addresses, map coordinates, place photos, and shopping-list items. This information is stored in LocalScout's private storage on your device. LocalScout has no app account or developer-operated server for synchronizing this information.

The app stores preferences and app data on your device. Your optional Google AI API key is stored using the device's secure credential storage. Place photos are kept in the app's private files area.

## Device permissions and location

- **Camera and photos:** Used when you choose to take or select a place photo. Selected photos are kept on your device. If you use photo extraction, the selected image is sent to Google AI as described below.
- **Location:** Foreground location can be used to set a saved place's map position and show your position on the map. If you turn on Explorer Mode, LocalScout uses background location while that feature is enabled to compare your position with saved places and shopping-list items and show a nearby-place notification. These comparisons and notifications are generated on your device; LocalScout does not send a location history to a LocalScout server.
- **Microphone and speech recognition:** Used when you start voice input. Audio is handled by the speech-recognition service supplied or selected by your device. That service may process audio on its own servers depending on your device and settings. LocalScout receives the resulting transcript; it does not save a recording. If AI item extraction is used, the transcript is sent to Google AI.
- **Notifications:** Used for nearby-place alerts and shopping-list reminders that you enable.

You can deny permissions or turn off Explorer Mode. Some related features will then be unavailable. Location permission can be changed in Android settings.

## Google AI features

If you choose AI photo extraction, LocalScout sends the selected image to Google's generative AI service to identify visible business names, phone numbers, categories, or tags. If you use AI voice-item extraction, LocalScout sends the recognized transcript to Google AI to identify shopping items. LocalScout may also send category, tag, service, or shopping-item text to Google AI when you request or use automatic translation.

These requests go from the app to Google's Gemini API using the API key you enter in LocalScout. The key is stored in the device's secure credential storage. Google's handling depends on the API project's service tier and settings: Google's current Gemini API guidance says content from unpaid services may be used to improve Google products, while paid services are not used for product improvement but may log prompts and responses for limited abuse monitoring. Google controls those records under its applicable terms. LocalScout does not receive Google's service-side records. Review Google's [Gemini API terms](https://ai.google.dev/gemini-api/terms) and [data logging guidance](https://ai.google.dev/gemini-api/docs/logs-policy), and do not submit information you do not want processed by Google.

## Google Drive backups

Google Drive backup is optional and requires you to sign in with a Google account and authorize LocalScout. LocalScout requests Google sign-in email/profile access and the restricted-to-the-app `drive.appdata` area. The app uses the selected account to store and retrieve backups; it does not create a LocalScout account.

Before upload, LocalScout encrypts the backup. To allow recovery on another device without asking you for a passphrase, LocalScout also stores a recovery key in the same private Google Drive app-data area as the encrypted backup. Google therefore stores both the encrypted backup and the key needed by LocalScout to restore it. Drive files are associated with the Google account you selected and are handled under Google's terms and privacy policy.

Automatic Drive backups are off until you enable them. Local automatic backups are also off until enabled. Drive keeps a limited number of recent backups of each backup type; older backups are removed when a later backup is successfully created. Backup settings also provide a control to delete LocalScout's Drive backups and recovery key and disconnect Google Drive access. This does not delete local places or local backups.

## Maps and geocoding

Map views load map tiles from the provider for the selected map style: OpenFreeMap, OpenStreetMap, or Esri. Those providers receive the network request, including your IP address and the tile area requested by the map. If LocalScout asks the device's platform geocoder to look up a country or address, that platform service may process the coordinates for that lookup.

## Sharing and importing

You can export or share backup files through Android's system share interface, and import a backup file you select. The destination app or service you choose receives the shared file under its own privacy terms. LocalScout does not upload a local backup unless you choose Google Drive backup.

## Retention and deletion

Your place data, photos, shopping lists, and preferences remain on your device until you delete them or uninstall/reset the app, subject to Android device backup and transfer settings. LocalScout provides controls to clear saved places, reset app data, and delete its Drive backups and recovery key. A local reset removes local app data and stored AI credentials, but does not remove Google Drive backups or revoke Google access. Google AI and speech-recognition providers control retention of requests they process under their applicable terms and settings.

Google Drive backups remain in your Google account until deleted there or removed by LocalScout's backup-retention process. Google AI and speech-recognition providers control retention of requests they process under their applicable terms and settings.

## Security

LocalScout keeps app data in app-private device storage, stores the AI API key in secure device credential storage, encrypts backup payloads before writing or uploading them, and uses encrypted HTTPS connections for Google AI and Google Drive requests. No method of storage or transmission is completely secure. Because the Drive recovery key is stored alongside the backup, Drive backup encryption should not be considered encryption that prevents Google from accessing the backup contents.

## Children's privacy

LocalScout is intended for adults aged 18 and older and is not directed to children. The app does not provide an age-verification system. If you believe a child has used LocalScout and submitted personal information to an external service through the app, contact **it.wrx.inc@proton.me**. LocalScout has no developer-operated account or server from which to retrieve on-device records; a parent or guardian can clear the app's local data on the device and use the app's controls to delete its Drive backups.

## Changes and contact

We may update this policy when app features or data practices change. The current version is available at **https://desdenovax.github.io/localscout-privacy/**. For privacy questions or requests, contact **it.wrx.inc@proton.me**.

## Third-party privacy information

- Google AI: [Google Privacy Policy](https://policies.google.com/privacy)
- Google Drive and Google sign-in: [Google Privacy Policy](https://policies.google.com/privacy)
- Map data: [OpenStreetMap Privacy Policy](https://wiki.osmfoundation.org/wiki/Privacy_Policy); [Esri Privacy](https://www.esri.com/en-us/privacy/overview)
- Speech recognition and platform geocoding are provided by the device's configured platform/service; the provider depends on the device and its settings.
