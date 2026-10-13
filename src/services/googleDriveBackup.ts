import { fetch } from "expo/fetch";
import { MAX_BACKUP_BYTES, readBoundedResponse } from "./backupLimits";
import { GoogleSignin } from "@react-native-google-signin/google-signin";
import { bytesToHex, randomBytes } from "@noble/ciphers/utils.js";
import {
  BACKUP_FILE_PREFIX,
  LEGACY_BACKUP_FILE_NAME,
  BackupKind,
  getBackupFileKind,
  isBackupFileName,
  makeBackupFileName,
} from "./backupFilePolicy";

const DRIVE_APPDATA_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
const DRIVE_API_BASE = "https://www.googleapis.com/drive/v3";
const DRIVE_UPLOAD_BASE = "https://www.googleapis.com/upload/drive/v3";
const BACKUP_MIME_TYPE = "application/json";
const RECOVERY_KEY_FILE_NAME = "localscout-recovery-key-v1.json";
const SIGN_IN_TIMEOUT_MS = 30000;
const TOKEN_TIMEOUT_MS = 15000;
const DRIVE_TIMEOUT_MS = 20000;

let configured = false;

type DriveFile = { id?: string; name?: string; modifiedTime?: string };

function configureGoogleSignIn() {
  if (configured) {
    return;
  }

  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
  GoogleSignin.configure({
    scopes: ["email", "profile", DRIVE_APPDATA_SCOPE],
    ...(webClientId ? { webClientId } : {}),
  });
  configured = true;
}

export async function uploadPrivateGoogleDriveBackup(
  contents: string,
  options: { interactive?: boolean; retention?: number; kind?: BackupKind } = {}
) {
  const accessToken = await getGoogleDriveAccessToken(options.interactive ?? true);
  const kind = options.kind ?? "manual";
  const backupName = makeBackupFileName(safeDriveTimestamp(), kind);
  const uploaded = await uploadPrivateDriveJson(accessToken, backupName, contents, "private-cloud-backup");
  if (!uploaded.id) throw new Error("GOOGLE_DRIVE_UPLOAD_UNCONFIRMED");
  try {
    await pruneGoogleDriveBackups(accessToken, kind, 1);
    return { cleanupWarning: false };
  } catch (error) {
    // The new backup is already durable. Retention can be retried on the next
    // backup without telling the user that this upload failed.
    console.error("[backup] Google Drive retention cleanup failed:", error);
    return { cleanupWarning: true };
  }
}

export async function getOrCreatePrivateGoogleDriveRecoveryKey(interactive = true) {
  const accessToken = await getGoogleDriveAccessToken(interactive);
  const query = encodeURIComponent(`name = '${RECOVERY_KEY_FILE_NAME}' and trashed = false`);
  const fields = encodeURIComponent("files(id,createdTime)");
  const parsed = await withTimeout(
    async (signal) => {
      const response = await driveFetch(
        `${DRIVE_API_BASE}/files?spaces=appDataFolder&q=${query}&fields=${fields}&orderBy=createdTime&pageSize=100`,
        accessToken,
        {},
        signal
      );
      return JSON.parse(await readBoundedResponse(response, 16 * 1024)) as { files?: { id?: string }[] };
    },
    "GOOGLE_DRIVE_KEY_LIST_TIMEOUT",
    DRIVE_TIMEOUT_MS
  );
  if (!Array.isArray(parsed.files)) throw new Error("GOOGLE_DRIVE_KEY_LIST_INVALID");
  const existingId = parsed.files.find((file) => file.id)?.id;
  if (existingId) {
    return { fileId: existingId, keyMaterial: await readPrivateGoogleDriveRecoveryKey(accessToken, existingId) };
  }

  const keyMaterial = bytesToHex(randomBytes(32));
  const uploaded = await uploadPrivateDriveJson(
    accessToken,
    RECOVERY_KEY_FILE_NAME,
    JSON.stringify({ app: "LocalScout", type: "drive-recovery-key", version: 1, keyMaterial }),
    "drive-recovery-key"
  );
  if (!uploaded.id) throw new Error("GOOGLE_DRIVE_KEY_UPLOAD_FAILED");
  return { fileId: uploaded.id, keyMaterial };
}

export async function downloadPrivateGoogleDriveRecoveryKey(fileId: string) {
  const accessToken = await getGoogleDriveAccessToken();
  return readPrivateGoogleDriveRecoveryKey(accessToken, fileId);
}

/** Delete only LocalScout-owned files in this app's private Drive data area,
 * then disconnect the Google account from LocalScout. */
export async function deleteAllPrivateGoogleDriveBackupData() {
  const accessToken = await getGoogleDriveAccessToken();
  const backupFiles = await listBackupFiles(accessToken);
  const recoveryKeyIds = await listRecoveryKeyFileIds(accessToken);
  const fileIds = [
    ...new Set(
      [...backupFiles.filter((file) => isBackupFileName(file.name ?? "")).map((file) => file.id), ...recoveryKeyIds].filter(
        (id): id is string => Boolean(id)
      )
    ),
  ];

  for (const fileId of fileIds) {
    await withTimeout(
      (signal) => driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, accessToken, { method: "DELETE" }, signal),
      "GOOGLE_DRIVE_DELETE_TIMEOUT",
      DRIVE_TIMEOUT_MS
    );
  }

  let disconnected = true;
  try {
    await withNativeTimeout(GoogleSignin.revokeAccess(), "GOOGLE_DRIVE_REVOKE_TIMEOUT", TOKEN_TIMEOUT_MS);
  } catch (error) {
    disconnected = false;
    console.error("[backup] Google Drive access revocation failed:", error);
  }
  try {
    await withNativeTimeout(GoogleSignin.signOut(), "GOOGLE_DRIVE_SIGNOUT_TIMEOUT", TOKEN_TIMEOUT_MS);
  } catch (error) {
    disconnected = false;
    console.error("[backup] Google Drive sign-out failed:", error);
  }

  return { deletedFiles: fileIds.length, disconnected };
}

async function readPrivateGoogleDriveRecoveryKey(accessToken: string, fileId: string) {
  const raw = await withTimeout(
    async (signal) => {
      const response = await driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`, accessToken, {}, signal);
      return readBoundedResponse(response, 4096);
    },
    "GOOGLE_DRIVE_KEY_DOWNLOAD_TIMEOUT",
    DRIVE_TIMEOUT_MS
  ).catch((error) => {
    if (error instanceof Error && error.message === "GOOGLE_DRIVE_404") throw new Error("GOOGLE_DRIVE_KEY_MISSING");
    throw error;
  });
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("GOOGLE_DRIVE_KEY_INVALID");
  }
  if (
    !parsed ||
    typeof parsed !== "object" ||
    (parsed as Record<string, unknown>).app !== "LocalScout" ||
    (parsed as Record<string, unknown>).type !== "drive-recovery-key" ||
    (parsed as Record<string, unknown>).version !== 1 ||
    typeof (parsed as Record<string, unknown>).keyMaterial !== "string" ||
    !/^[a-f0-9]{64}$/i.test((parsed as Record<string, string>).keyMaterial)
  ) {
    throw new Error("GOOGLE_DRIVE_KEY_INVALID");
  }
  return (parsed as { keyMaterial: string }).keyMaterial;
}

async function listRecoveryKeyFileIds(accessToken: string) {
  const query = encodeURIComponent(`name = '${RECOVERY_KEY_FILE_NAME}' and trashed = false`);
  const fields = encodeURIComponent("nextPageToken,files(id)");
  const fileIds: string[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 100; page += 1) {
    const pageParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : "";
    const parsed = await withTimeout(
      async (signal) => {
        const response = await driveFetch(
          `${DRIVE_API_BASE}/files?spaces=appDataFolder&q=${query}&fields=${fields}&pageSize=100${pageParam}`,
          accessToken,
          {},
          signal
        );
        return JSON.parse(await readBoundedResponse(response, 16 * 1024)) as {
          files?: { id?: string }[];
          nextPageToken?: string;
        };
      },
      "GOOGLE_DRIVE_KEY_LIST_TIMEOUT",
      DRIVE_TIMEOUT_MS
    );
    if (!Array.isArray(parsed.files)) throw new Error("GOOGLE_DRIVE_KEY_LIST_INVALID");
    fileIds.push(...parsed.files.map((file) => file.id).filter((id): id is string => Boolean(id)));
    pageToken = parsed.nextPageToken;
    if (!pageToken) return fileIds;
  }
  throw new Error("GOOGLE_DRIVE_KEY_LIST_TOO_LARGE");
}

async function uploadPrivateDriveJson(accessToken: string, name: string, contents: string, purpose: string) {
  const boundary = `localscout-${bytesToHex(randomBytes(8))}`;
  const body = [
    `--${boundary}`,
    "Content-Type: application/json; charset=UTF-8",
    "",
    JSON.stringify({ name, mimeType: BACKUP_MIME_TYPE, parents: ["appDataFolder"], appProperties: { app: "LocalScout", purpose } }),
    `--${boundary}`,
    `Content-Type: ${BACKUP_MIME_TYPE}`,
    "",
    contents,
    `--${boundary}--`,
    "",
  ].join("\r\n");
  return withTimeout(
    async (signal) => {
      const response = await driveFetch(
        `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,modifiedTime`,
        accessToken,
        { method: "POST", headers: { "Content-Type": `multipart/related; boundary=${boundary}` }, body },
        signal
      );
      return JSON.parse(await readBoundedResponse(response, 4096)) as DriveFile;
    },
    "GOOGLE_DRIVE_UPLOAD_TIMEOUT",
    DRIVE_TIMEOUT_MS
  );
}

export async function downloadPrivateGoogleDriveBackup() {
  const accessToken = await getGoogleDriveAccessToken();
  const file = await findLatestBackupFile(accessToken);
  if (!file?.id) {
    return { canceled: true as const, empty: true as const, contents: "" };
  }

  // CR-28: the body read is part of the download and must live under the
  // same deadline (a stalled body previously kept the screen busy forever),
  // and the declared size is bounded before the payload is resident.
  const fileId = file.id;
  if (!fileId) {
    throw new Error("GOOGLE_DRIVE_DOWNLOAD_MISSING_FILE");
  }
  const result = await withTimeout(
    async (signal) => {
      const response = await driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`, accessToken, {}, signal);
      return readBoundedResponse(response, MAX_BACKUP_BYTES);
    },
    "GOOGLE_DRIVE_DOWNLOAD_TIMEOUT",
    DRIVE_TIMEOUT_MS
  );
  return { canceled: false as const, empty: false as const, contents: result };
}

async function getGoogleDriveAccessToken(interactive = true) {
  configureGoogleSignIn();
  await withNativeTimeout(
    GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: interactive }),
    "GOOGLE_PLAY_SERVICES_TIMEOUT",
    TOKEN_TIMEOUT_MS
  ).catch((error) => {
    throw normalizeGoogleAuthError(error);
  });

  let scopes: string[] = [];
  const silentResponse = await withNativeTimeout(GoogleSignin.signInSilently(), "GOOGLE_SILENT_SIGN_IN_TIMEOUT", TOKEN_TIMEOUT_MS).catch(
    (error) => {
      // Expected on a first run (no cached session) — but the reason matters
      // when a signed-in user still cannot reach Drive.
      console.error("[backup] google silent sign-in unavailable:", error);
      return undefined;
    }
  );
  if (silentResponse?.type === "success") {
    scopes = silentResponse.data.scopes ?? [];
  } else {
    if (!interactive) {
      throw new Error("GOOGLE_DRIVE_AUTO_SIGN_IN_REQUIRED");
    }
    const signInResponse = await withNativeTimeout(GoogleSignin.signIn(), "GOOGLE_DRIVE_AUTH_SETUP_REQUIRED", SIGN_IN_TIMEOUT_MS).catch(
      (error) => {
        console.error("[backup] google sign-in step failed:", error);
        throw normalizeGoogleAuthError(error);
      }
    );
    if (signInResponse.type !== "success") {
      throw new Error("GOOGLE_SIGN_IN_CANCELLED");
    }
    scopes = signInResponse.data.scopes ?? [];
  }
  if (!scopes.includes(DRIVE_APPDATA_SCOPE)) {
    if (!interactive) {
      throw new Error("GOOGLE_DRIVE_AUTO_SIGN_IN_REQUIRED");
    }
    const scopedResponse = await withNativeTimeout(
      GoogleSignin.addScopes({ scopes: [DRIVE_APPDATA_SCOPE] }),
      "GOOGLE_DRIVE_AUTH_SETUP_REQUIRED",
      SIGN_IN_TIMEOUT_MS
    ).catch((error) => {
      // The Drive scope is what makes the backup possible; report exactly why
      // the extra authorization was refused instead of a generic code.
      console.error("[backup] google drive scope request failed:", error);
      throw normalizeGoogleAuthError(error);
    });
    if (!scopedResponse || scopedResponse.type !== "success") {
      throw new Error("GOOGLE_DRIVE_SCOPE_DENIED");
    }
  }

  const tokens = await withNativeTimeout(GoogleSignin.getTokens(), "GOOGLE_DRIVE_TOKEN_TIMEOUT", TOKEN_TIMEOUT_MS).catch((error) => {
    console.error("[backup] google token request failed:", error);
    throw normalizeGoogleAuthError(error);
  });
  if (!tokens.accessToken) {
    throw new Error("GOOGLE_DRIVE_TOKEN_MISSING");
  }
  return tokens.accessToken;
}

async function findLatestBackupFile(accessToken: string): Promise<{ id?: string } | undefined> {
  const files = await listBackupFiles(accessToken, false);
  return files.find((file) => isBackupFileName(file.name ?? ""));
}

async function listBackupFiles(accessToken: string, allPages = true): Promise<DriveFile[]> {
  const query = encodeURIComponent(`(name contains '${BACKUP_FILE_PREFIX}' or name = '${LEGACY_BACKUP_FILE_NAME}') and trashed = false`);
  const fields = encodeURIComponent("nextPageToken,files(id,name,modifiedTime)");
  const orderBy = encodeURIComponent("modifiedTime desc");
  const files: DriveFile[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 100; page += 1) {
    const tokenParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : "";
    const parsed = await withTimeout(
      async (signal) => {
        const response = await driveFetch(
          `${DRIVE_API_BASE}/files?spaces=appDataFolder&q=${query}&fields=${fields}&orderBy=${orderBy}&pageSize=100${tokenParam}`,
          accessToken,
          {},
          signal
        );
        return JSON.parse(await readBoundedResponse(response, 256 * 1024)) as {
          files?: DriveFile[];
          nextPageToken?: string;
        };
      },
      "GOOGLE_DRIVE_LIST_TIMEOUT",
      DRIVE_TIMEOUT_MS
    );
    if (!Array.isArray(parsed.files)) throw new Error("GOOGLE_DRIVE_LIST_INVALID");
    files.push(...parsed.files);
    pageToken = parsed.nextPageToken;
    if (!allPages || !pageToken) return files;
  }
  throw new Error("GOOGLE_DRIVE_LIST_TOO_LARGE");
}

async function pruneGoogleDriveBackups(accessToken: string, kind: BackupKind, retention: number) {
  const files = (await listBackupFiles(accessToken)).filter(
    (file) => isBackupFileName(file.name ?? "") && getBackupFileKind(file.name ?? "") === kind
  );
  for (const file of files.slice(retention)) {
    const fileId = file.id;
    if (!fileId) continue;
    await withTimeout(
      (signal) => driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, accessToken, { method: "DELETE" }, signal),
      "GOOGLE_DRIVE_DELETE_TIMEOUT",
      DRIVE_TIMEOUT_MS
    );
  }
}

function safeDriveTimestamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

async function driveFetch(url: string, accessToken: string, init: RequestInit = {}, signal?: AbortSignal) {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${accessToken}`);

  const response = await fetch(url, {
    ...init,
    headers,
    signal,
  });

  if (!response.ok) {
    throw new Error(`GOOGLE_DRIVE_${response.status}`);
  }
  return response;
}

// CR-28: timeouts must ABORT the underlying work, not merely race it. A
// rejected wrapper while the request keeps running could complete the
// upload out-of-band (creating surprise backups) or keep a stalled body
// download alive forever. Every network helper below creates an
// AbortController whose signal is forwarded to fetch; the timer both
// rejects the wrapper and fires abort().
// Native-module promises (GoogleSignin.*) cannot be aborted; they keep the
// race-only wrapper semantics.
function withNativeTimeout<T>(promise: Promise<T>, code: string, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(code)), timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

function withTimeout<T>(promise: (signal: AbortSignal) => Promise<T>, code: string, timeoutMs: number): Promise<T> {
  const controller = new AbortController();
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      controller.abort();
      reject(new Error(code));
    }, timeoutMs);
    promise(controller.signal).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

function normalizeGoogleAuthError(error: unknown) {
  const message = getErrorMessage(error);
  const lowerMessage = message.toLowerCase();
  // Preserve the native text: the mapped code alone cannot distinguish a
  // developer-error (misconfigured OAuth client) from a timeout.
  console.error("[backup] google auth error:", message);

  if (lowerMessage.includes("cancel")) {
    return new Error("GOOGLE_SIGN_IN_CANCELLED");
  }
  if (
    message.includes("GOOGLE_DRIVE_AUTH_SETUP_REQUIRED") ||
    message.includes("GOOGLE_DRIVE_TOKEN_TIMEOUT") ||
    message.includes("GOOGLE_DRIVE_TOKEN_MISSING") ||
    lowerMessage.includes("oauth2") ||
    lowerMessage.includes("developer_error") ||
    lowerMessage.includes("api exception 10") ||
    lowerMessage.includes("status{statuscode=developer_error")
  ) {
    return new Error("GOOGLE_DRIVE_AUTH_SETUP_REQUIRED");
  }
  return error instanceof Error ? error : new Error(message);
}

function getErrorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "string") {
    return error;
  }
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}
