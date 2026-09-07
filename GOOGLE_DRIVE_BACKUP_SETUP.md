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

The current implementation obtains an Android Google Sign-In access token and calls the Drive v3 REST API directly. It does **not** require a client secret, `google-services.json`, or a web OAuth client ID. Do not add or commit OAuth client secrets.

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

## Encryption (2026-09-05)

Google Drive backups support optional passphrase encryption. When a passphrase
is provided at backup time, the uploaded payload is an XChaCha20-Poly1305
envelope whose key is derived from the passphrase (PBKDF2-HMAC-SHA256, 210k
iterations) — the Drive token alone cannot decrypt it, and the same passphrase
restores the backup on any device. Without a passphrase, the payload is
plaintext JSON protected only by the Drive appDataFolder scope (unchanged
legacy behavior).
