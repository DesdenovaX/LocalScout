import { GoogleSignin } from "@react-native-google-signin/google-signin";

const DRIVE_APPDATA_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
const DRIVE_API_BASE = "https://www.googleapis.com/drive/v3";
const DRIVE_UPLOAD_BASE = "https://www.googleapis.com/upload/drive/v3";
const BACKUP_FILE_PREFIX = "localscout-backup-";
const LEGACY_BACKUP_FILE_NAME = "localscout-backup.localscoutbackup";
const BACKUP_EXTENSION = ".localscoutbackup";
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

export async function uploadPrivateGoogleDriveBackup(contents: string, options: { interactive?: boolean; retention?: number } = {}) {
  const accessToken = await getGoogleDriveAccessToken(options.interactive ?? true);
  const boundary = `localscout-${Date.now().toString(36)}`;
  const backupName = `${BACKUP_FILE_PREFIX}${safeDriveTimestamp()}${BACKUP_EXTENSION}`;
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
    driveFetch(`${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,modifiedTime`, accessToken, {
      method: "POST",
      headers: {
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body,
    }),
    "GOOGLE_DRIVE_UPLOAD_TIMEOUT",
    DRIVE_TIMEOUT_MS
  );
  await pruneGoogleDriveBackups(accessToken, Math.max(1, options.retention ?? 4));
}

export async function downloadPrivateGoogleDriveBackup() {
  const accessToken = await getGoogleDriveAccessToken();
  const file = await findLatestBackupFile(accessToken);
  if (!file?.id) {
    return { canceled: true as const, empty: true as const, contents: "" };
  }

  const response = await withTimeout(
    driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(file.id)}?alt=media`, accessToken),
    "GOOGLE_DRIVE_DOWNLOAD_TIMEOUT",
    DRIVE_TIMEOUT_MS
  );
  return { canceled: false as const, empty: false as const, contents: await response.text() };
}

async function getGoogleDriveAccessToken(interactive = true) {
  configureGoogleSignIn();
  await withTimeout(
    GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: interactive }),
    "GOOGLE_PLAY_SERVICES_TIMEOUT",
    TOKEN_TIMEOUT_MS
  ).catch((error) => {
    throw normalizeGoogleAuthError(error);
  });

  let scopes: string[] = [];
  const silentResponse = await withTimeout(GoogleSignin.signInSilently(), "GOOGLE_SILENT_SIGN_IN_TIMEOUT", TOKEN_TIMEOUT_MS).catch(
    () => undefined
  );
  if (silentResponse?.type === "success") {
    scopes = silentResponse.data.scopes ?? [];
  } else {
    if (!interactive) {
      throw new Error("GOOGLE_DRIVE_AUTO_SIGN_IN_REQUIRED");
    }
    const signInResponse = await withTimeout(GoogleSignin.signIn(), "GOOGLE_DRIVE_AUTH_SETUP_REQUIRED", SIGN_IN_TIMEOUT_MS).catch(
      (error) => {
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
    const scopedResponse = await withTimeout(
      GoogleSignin.addScopes({ scopes: [DRIVE_APPDATA_SCOPE] }),
      "GOOGLE_DRIVE_AUTH_SETUP_REQUIRED",
      SIGN_IN_TIMEOUT_MS
    ).catch((error) => {
      throw normalizeGoogleAuthError(error);
    });
    if (!scopedResponse || scopedResponse.type !== "success") {
      throw new Error("GOOGLE_DRIVE_SCOPE_DENIED");
    }
  }

  const tokens = await withTimeout(GoogleSignin.getTokens(), "GOOGLE_DRIVE_TOKEN_TIMEOUT", TOKEN_TIMEOUT_MS).catch((error) => {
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
  const response = await withTimeout(
    driveFetch(`${DRIVE_API_BASE}/files?spaces=appDataFolder&q=${query}&fields=${fields}&orderBy=${orderBy}&pageSize=100`, accessToken),
    "GOOGLE_DRIVE_LIST_TIMEOUT",
    DRIVE_TIMEOUT_MS
  );
  const parsed = (await response.json()) as { files?: { id?: string; name?: string; modifiedTime?: string }[] };
  return parsed.files ?? [];
}

async function pruneGoogleDriveBackups(accessToken: string, retention: number) {
  const files = await listBackupFiles(accessToken);
  for (const file of files.slice(retention)) {
    if (!file.id) continue;
    await withTimeout(
      driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(file.id)}`, accessToken, { method: "DELETE" }),
      "GOOGLE_DRIVE_DELETE_TIMEOUT",
      DRIVE_TIMEOUT_MS
    );
  }
}

function safeDriveTimestamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

async function driveFetch(url: string, accessToken: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${accessToken}`);

  const response = await fetch(url, {
    ...init,
    headers,
  });

  if (!response.ok) {
    throw new Error(`GOOGLE_DRIVE_${response.status}`);
  }
  return response;
}

function withTimeout<T>(promise: Promise<T>, code: string, timeoutMs: number) {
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

function normalizeGoogleAuthError(error: unknown) {
  const message = getErrorMessage(error);
  const lowerMessage = message.toLowerCase();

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
