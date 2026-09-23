import { fetch } from "expo/fetch";
import { MAX_BACKUP_BYTES, readBoundedResponse } from "./backupLimits";
import { GoogleSignin } from "@react-native-google-signin/google-signin";
import { BACKUP_FILE_PREFIX, LEGACY_BACKUP_FILE_NAME, BackupKind, backupsToPrune, makeBackupFileName } from "./backupFilePolicy";

const DRIVE_APPDATA_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
const DRIVE_API_BASE = "https://www.googleapis.com/drive/v3";
const DRIVE_UPLOAD_BASE = "https://www.googleapis.com/upload/drive/v3";
const BACKUP_MIME_TYPE = "application/json";
const SIGN_IN_TIMEOUT_MS = 30000;
const TOKEN_TIMEOUT_MS = 15000;
const DRIVE_TIMEOUT_MS = 20000;

let configured = false;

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

export async function uploadPrivateGoogleDriveBackup(contents: string, options: { interactive?: boolean; retention?: number; kind?: BackupKind } = {}) {
  const accessToken = await getGoogleDriveAccessToken(options.interactive ?? true);
  const boundary = `localscout-${Date.now().toString(36)}`;
  const kind = options.kind ?? "manual";
  const backupName = makeBackupFileName(safeDriveTimestamp(), kind);
  const metadata = {
    name: backupName,
    mimeType: BACKUP_MIME_TYPE,
    parents: ["appDataFolder"],
    appProperties: {
      app: "LocalScout",
      purpose: "private-cloud-backup",
    },
  };
  const body = [
    `--${boundary}`,
    "Content-Type: application/json; charset=UTF-8",
    "",
    JSON.stringify(metadata),
    `--${boundary}`,
    `Content-Type: ${BACKUP_MIME_TYPE}`,
    "",
    contents,
    `--${boundary}--`,
    "",
  ].join("\r\n");

  await withTimeout(
    (signal) =>
      driveFetch(
        `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,modifiedTime`,
        accessToken,
        {
          method: "POST",
          headers: {
            "Content-Type": `multipart/related; boundary=${boundary}`,
          },
          body,
        },
        signal
      ),
    "GOOGLE_DRIVE_UPLOAD_TIMEOUT",
    DRIVE_TIMEOUT_MS
  );
  await pruneGoogleDriveBackups(accessToken, kind, Math.max(1, options.retention ?? 4));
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
  const files = await listBackupFiles(accessToken);
  return files[0];
}

async function listBackupFiles(accessToken: string) {
  const query = encodeURIComponent(`(name contains '${BACKUP_FILE_PREFIX}' or name = '${LEGACY_BACKUP_FILE_NAME}') and trashed = false`);
  const fields = encodeURIComponent("files(id,name,modifiedTime)");
  const orderBy = encodeURIComponent("modifiedTime desc");
  const parsed = await withTimeout(
    async (signal) => {
      const response = await driveFetch(
        `${DRIVE_API_BASE}/files?spaces=appDataFolder&q=${query}&fields=${fields}&orderBy=${orderBy}&pageSize=100`,
        accessToken,
        {},
        signal
      );
      return JSON.parse(await readBoundedResponse(response, 256 * 1024)) as {
        files?: { id?: string; name?: string; modifiedTime?: string }[];
      };
    },
    "GOOGLE_DRIVE_LIST_TIMEOUT",
    DRIVE_TIMEOUT_MS
  );
  return parsed.files ?? [];
}

async function pruneGoogleDriveBackups(accessToken: string, kind: BackupKind, retention: number) {
  const files = await listBackupFiles(accessToken);
  const namesToPrune = backupsToPrune(files.map((file) => file.name ?? ""), kind, retention);
  for (const file of files.filter((entry) => namesToPrune.includes(entry.name ?? ""))) {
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
