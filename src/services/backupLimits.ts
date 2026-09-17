// Full-buffer SQLite and AEAD operations need room for several simultaneous copies.
export const MAX_BACKUP_BYTES = 32 * 1024 * 1024;
export const MAX_BACKUP_PAYLOAD_BYTES = 12 * 1024 * 1024;
export const MAX_DATABASE_BACKUP_BYTES = 4 * 1024 * 1024;
export const MAX_AGGREGATE_PHOTO_BYTES = 4 * 1024 * 1024;
/**
 * Decoded size of a base64 payload without allocating it.
 */
export function base64ByteLength(value: string) {
  return Math.floor(value.length / 4) * 3;
}

/**
 * Reserves room for one compressed photo inside the aggregate photo budget.
 * Returns false when this photo would not fit: the caller skips that photo and
 * carries on, because aborting the whole backup for one image loses the places
 * (and the notes and categories) along with it.
 */
export function reservePhotoBytes(budget: { bytes: number }, base64: string, maxBytes = MAX_AGGREGATE_PHOTO_BYTES) {
  const bytes = base64ByteLength(base64);
  if (budget.bytes + bytes > maxBytes) {
    return false;
  }
  budget.bytes += bytes;
  return true;
}

export function utf8ByteLength(value: string) {
  let bytes = 0;
  for (const char of value) {
    const code = char.codePointAt(0)!;
    bytes += code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4;
  }
  return bytes;
}
export function assertTextBudget(value: string, max: number) {
  if (value.length > max || utf8ByteLength(value) > max) throw new Error("BACKUP_TOO_LARGE");
}
export async function readBoundedResponse(response: Response, max: number): Promise<string> {
  if (Number(response.headers.get("content-length") ?? 0) > max) {
    await response.body?.cancel();
    throw new Error("BACKUP_TOO_LARGE");
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error("BACKUP_RESPONSE_BODY_MISSING");
  const decoder = new TextDecoder();
  const parts: string[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > max) throw new Error("BACKUP_TOO_LARGE");
      parts.push(decoder.decode(value, { stream: true }));
    }
    parts.push(decoder.decode());
    return parts.join("");
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }
}
