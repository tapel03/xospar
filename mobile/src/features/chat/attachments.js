// Reads a picked photo or file into base64 so it can be sent to the mentor with the message.
// The base64 is kept in memory only (never in the saved chat): the chat keeps just the file's name and size.
import { Platform } from 'react-native';

// Keep these in step with packages/shared-types/src/ai.js (the server enforces them).
export const MAX_FILE_BYTES = 3 * 1024 * 1024;     // each photo or document
export const MAX_TOTAL_BYTES = 15 * 1024 * 1024;   // all files of one message
export const MAX_FILE_MB = MAX_FILE_BYTES / (1024 * 1024);

/** 2.4 MB, 850 KB */
export const fmtSize = (b) => (!b ? '' : b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / (1024 * 1024)).toFixed(1)} MB`);

/** Size of the original file, worked out from its base64 text. */
export const approxBytes = (b64) => (b64 ? Math.floor((b64.length * 3) / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0) : 0);

/** @returns {Promise<string>} the file's content as base64 (no data: prefix) */
export async function readAsBase64(uri) {
  if (/^data:/.test(uri)) return uri.split(',')[1] || '';   // a picture pasted from the clipboard
  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob();
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(',')[1] || '');
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
  }
  try {
    const { File } = require('expo-file-system');          // SDK 54+ API
    return await new File(uri).base64();
  } catch (e) {
    const FS = require('expo-file-system/legacy');          // older API, still shipped
    return FS.readAsStringAsync(uri, { encoding: FS.EncodingType.Base64 });
  }
}