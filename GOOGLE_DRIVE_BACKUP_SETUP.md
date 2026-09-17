# Google Drive backup setup

LocalScout stores private cloud backups in Google Drive's hidden `appDataFolder` using the least-privilege OAuth scope:

```text
https://www.googleapis.com/auth/drive.appdata
```

The app cannot browse or modify the user's normal Google Drive files.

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
- `src/services/autoBackup.ts`: automatic scheduling and four-backup retention.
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

## Encryption (2026-09-05)

Google Drive backups support optional passphrase encryption. When a passphrase
is provided at backup time, the uploaded payload is an XChaCha20-Poly1305
envelope whose key is derived from the passphrase (PBKDF2-HMAC-SHA256, 210k
iterations) — the Drive token alone cannot decrypt it, and the same passphrase
restores the backup on any device. Without a passphrase, the payload is
plaintext JSON protected only by the Drive appDataFolder scope (unchanged
legacy behavior).
