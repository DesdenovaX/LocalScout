# Google Drive backup setup

LocalScout stores private cloud backups in Google Drive's hidden `appDataFolder` using the least-privilege OAuth scope:

```text
https://www.googleapis.com/auth/drive.appdata
```

The app cannot browse or modify the user's normal Google Drive files.

## Cloud Console readiness audit — 2026-10-01

Project: `localscout-508907` (project number `839919661944`).

- Google Drive API is enabled, verified in the enabled API list.
- Audience is External / In production.
- Data Access declares only `drive.appdata`; no sensitive or restricted scopes are declared. Verification Center confirms scope verification is not required.
- The Web application client is `839919661944-qmbm82k21gvg75spnumdq7ujq6dvvjle.apps.googleusercontent.com`. It matches `.env.local` and is present in `android/app/release/app-release.aab` built on October 1 at 16:44.
- OAuth branding name was saved as **LocalScout**.
- The existing Android client matches the previous Play signing certificate, SHA-1 `77:B5:79:44:49:14:69:8A:18:57:44:82:09:92:9F:87:83:5A:42:DB`. Keep this registration.
- The current Play signing certificate, SHA-1 `EF:2E:17:98:56:C9:EF:27:5C:5F:6D:E6:47:5A:9E:B0:AB:82:E3:52`, is registered in the new **LocalScout Play App Signing 2026** Android client, `839919661944-kqo64civnujn6rmj144kn3c4i8qovt5u.apps.googleusercontent.com`.
- The tracked debug certificate, SHA-1 `5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25`, is registered in the new **LocalScout Debug Preview** Android client, `839919661944-n5do7lnihh7rkp0in94v4i2s1gitna3v.apps.googleusercontent.com`.
- The AAB upload certificate is `1C:33:1C:ED:54:A1:7F:E9:B4:DA:91:8A:40:26:C6:95:D8:A5:96:28`. It is not the certificate used to sign Play-distributed APKs.

Branding verification remains unresolved. Google rejected the Play listing as the homepage because it is inaccessible to reviewers, is not an owned website, does not provide the required app explanation/privacy link, and may require sign-in. Google also rejected the GitHub Pages privacy domain. The owner confirmed no owned domain is available yet. A public app homepage plus separate privacy policy and terms should be hosted on an owned domain, verified through Search Console DNS verification by a Cloud project owner. Do not claim these issues are fixed or resubmit review until that is done.

The name change alone does not resolve branding verification. The current Play build has not been tested end to end with live Drive backup and restore during this audit. Cloud client registration does not require changing the already bundled Web client ID or rebuilding the AAB.

## Debug configuration verified on 2026-09-01

- Android package: `com.itwrx.localscout`
- Debug signing SHA-1: `5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25`
- Google Drive API: enabled
- Google Auth Platform audience: External / Testing
- Android OAuth client: registered for the package and debug SHA-1
- `drive.appdata`: declared under Data Access
- Test account: added under Audience > Test users

The current implementation obtains an Android Google Sign-In access token and calls the Drive v3 REST API directly. It needs **no client secret** and **no `google-services.json`** — never add or commit an OAuth client secret — but it **does require a Web OAuth client ID** (see below).

## Source files

- `src/services/googleDriveBackup.ts`: sign-in, scoped token acquisition, upload, list, download, and retention pruning.
- `src/services/backup.ts`: encrypted backup serialization and restore.
- `src/services/autoBackup.ts`: automatic scheduling and one-backup retention per backup kind.
- `src/screens/ProfileScreen.tsx`: Backup & Restore UI and error mapping.

## Verified runtime behavior

Physical device: Samsung `SM_N975F`, debug APK package `com.itwrx.localscout`.

- Interactive Google Drive backup completed successfully.
- UI reported `Last successful backup: 9/1/2026, 7:02:26 PM`.
- Automatic Google Drive backup was enabled after the interactive authorization/backup.
- Google Drive restore downloaded, decrypted, and applied the backup successfully.
- The verified backup contained zero saved places, and the UI reported `Restored 0 places from Google Drive.` with no OAuth, Drive, React Native, or Android fatal error.

Evidence is under `test-artifacts/`:

- `google-drive-backup-scrolled.png`
- `google-drive-restore-modal.png`
- `google-drive-restore-result.png`
- `google-drive-restore-logcat.txt`

## Release / Play Store requirement

Debug OAuth registration does not authorize release builds. Before shipping:

1. Configure the release keystore or Play App Signing.
2. Obtain the SHA-1 of the certificate that signs the distributed APK/AAB.
3. Create a separate Android OAuth client using:
   - Package: `com.itwrx.localscout`
   - SHA-1: the release or Play App Signing certificate SHA-1
4. Keep the debug Android client for development builds.
5. Test sign-in, backup, retention, and restore using the release-signed build.

If Google Sign-In reports `DEVELOPER_ERROR`, code 10, or "application is not registered to use OAuth2.0", first verify the APK's actual package plus signing SHA-1 against the corresponding Android OAuth client. OAuth changes can take several minutes to propagate.

## Web OAuth client is required (verified 2026-09-17)

`@react-native-google-signin/google-signin` v16 signs in through Android
Credential Manager, and `GoogleSignin.configure()` is called with a
`webClientId`. **The Android client alone is not enough.** Supplying the Android
client ID as `webClientId` fails with `DEVELOPER_ERROR` / code 10 before any
account picker appears — which is exactly what a device shows as "Google
sign-in worked, but Drive access could not finish".

Required setup, all in the same Google Cloud project:

1. OAuth client, type **Android** — package `com.itwrx.localscout` + the signing
   certificate SHA-1 (the client below). This authorizes the app.
2. OAuth client, type **Web application** — its Client ID is the `webClientId`.
   This is the value that goes into the app.
3. `drive.appdata` declared under Data Access (non-sensitive, no verification).
4. Audience: External / Testing with the Google account added as a test user.

The Client ID is supplied at build time through the environment, never in source:

```bash
# .env.local (gitignored — see .gitignore: .env*.local)
EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=<web-client-id>.apps.googleusercontent.com
```

`.env.example` documents it. Expo inlines `EXPO_PUBLIC_*` values into the JS
bundle, so changing it requires a rebuild.

Verify what actually shipped rather than trusting the environment:

```bash
unzip -p android/app-build/outputs/apk/preview/app-preview.apk assets/index.android.bundle \
  | grep -c '<the-client-id-you-expect>'
```

Compare the APK's real signing identity against the Android client:

```bash
apksigner verify --print-certs <apk>   # SHA-1 must match the Android OAuth client
```

## Backup payload constraints (verified 2026-09-17)

- Photos are compressed to <=220 KB each and capped at **4 MB in total** across
  the backup. Photos past the cap are skipped and counted; the UI reports how
  many. They never abort the backup.
- The database snapshot is serialized **with the rollback journal**, not WAL. A
  serialized WAL image keeps the WAL flag in its header, so a copy deserialized
  from it cannot be read back (`SQLITE_CANTOPEN`, error 14) and a restore of one
  fails the same way. `exportPlaceDatabaseSnapshot` therefore checkpoints, leaves
  WAL for the copy, and restores WAL afterwards.
- If the snapshot is unreadable anyway, the backup still succeeds with the
  portable entries payload (places, photos, categories, notes) and the status
  line says the database snapshot was left out, instead of failing outright.

## Encryption and recovery

Google Drive backups use an XChaCha20-Poly1305 encrypted envelope. The app
stores a separate random recovery key in the same private
Drive `appDataFolder`. Each backup references that key file, so the same Google
account can restore it on a new device. Access to both files is sufficient to
decrypt the backup; the Drive account and app authorization must be protected.

Current local backups store an encrypted backup and a separate recovery key in
`Downloads/LocalScout`, so they survive uninstall. Android 10+ creates these
files through MediaStore. After reinstall, Android requires one-time system
folder authorization to regain access to files owned by the previous install.
Older app-private backups can still use the device SecureStore key.

Both local and Google Drive destinations retain one manual backup and one
automatic backup. Older backups of the same kind are pruned only after the
replacement has been written successfully; the recovery key is retained.
Older Drive backups made with a device key still require the original phone;
create a new Drive backup on that phone to make it portable. Earlier backups
made with a passphrase retain their format, but the current app no longer
offers a passphrase field to restore them.
