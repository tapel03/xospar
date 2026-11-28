// Turns the files a user attached to a chat message into OpenAI-style content parts that
// OpenRouter understands:
//   photos      -> { type: 'image_url' }  (needs a vision-capable model; see OPENROUTER_VISION_MODEL)
//   PDF         -> { type: 'file' }       (OpenRouter's file-parser plugin reads it; see OPENROUTER_PDF_ENGINE)
//   txt/csv/... -> plain text, read here
//   docx        -> plain text, read here with mammoth
// Everything is checked for type and size first so a client can't push arbitrary payloads at a paid model.
import {
  AI_MAX_ATTACHMENTS, AI_MAX_ATTACHMENT_BYTES, AI_MAX_TOTAL_ATTACHMENT_BYTES, AI_MAX_FILE_TEXT_CHARS,
} from '@edgeline/shared-types';
import { AiRequestError } from './safety.js';

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const IMAGE_MIMES = { 'image/jpeg': 'image/jpeg', 'image/jpg': 'image/jpeg', 'image/png': 'image/png', 'image/webp': 'image/webp', 'image/gif': 'image/gif' };
const TEXT_EXT = /\.(txt|csv|tsv|md|json|log|xml)$/i;

const cleanName = (n) => String(n || 'file').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 100) || 'file';
const unprefix = (d) => String(d || '').replace(/^data:[^;,]*(;base64)?,/i, '');

/** @returns {'image'|'pdf'|'docx'|'text'|'doc'|null} */
export function kindOf({ name, mime }) {
  const m = String(mime || '').toLowerCase().split(';')[0].trim();
  if (IMAGE_MIMES[m]) return 'image';
  if (m === 'application/pdf' || /\.pdf$/i.test(name)) return 'pdf';
  if (m === DOCX_MIME || /\.docx$/i.test(name)) return 'docx';
  if (m === 'application/msword' || /\.doc$/i.test(name)) return 'doc';
  if (m.startsWith('text/') || m === 'application/json' || TEXT_EXT.test(name)) return 'text';
  return null;
}

async function docxText(buffer) {
  let mammoth;
  try { mammoth = (await import('mammoth')).default; } catch { throw new AiRequestError('unsupported_file', 'Word files are not enabled on this server (run npm install).', 501); }
  try { return (await mammoth.extractRawText({ buffer })).value; } catch { throw new AiRequestError('bad_file', 'That Word file could not be read. Is it damaged?', 422); }
}

const clip = (s, name) => {
  const t = String(s).replace(/\u0000/g, '').trim();
  return t.length > AI_MAX_FILE_TEXT_CHARS ? `${t.slice(0, AI_MAX_FILE_TEXT_CHARS)}\n[... ${name} was cut here, it is longer than ${AI_MAX_FILE_TEXT_CHARS} characters]` : t;
};

/**
 * @param {unknown} raw  body.attachments
 * @returns {Promise<null | { parts: object[], hasImages: boolean, hasPdf: boolean, count: number }>}
 */
export async function prepareAttachments(raw) {
  if (raw === undefined || raw === null || (Array.isArray(raw) && raw.length === 0)) return null;
  if (!Array.isArray(raw)) throw new AiRequestError('bad_attachments', 'attachments must be an array');
  if (raw.length > AI_MAX_ATTACHMENTS) throw new AiRequestError('too_many_files', `Up to ${AI_MAX_ATTACHMENTS} attachments per message`, 413);

  const parts = [];
  let total = 0, hasImages = false, hasPdf = false;
  for (const a of raw) {
    const name = cleanName(a?.name);
    const b64 = unprefix(a?.data);
    if (!b64) throw new AiRequestError('bad_attachments', `${name} has no data`);
    const buf = Buffer.from(b64, 'base64');
    if (!buf.length) throw new AiRequestError('bad_attachments', `${name} is empty`);
    if (buf.length > AI_MAX_ATTACHMENT_BYTES) throw new AiRequestError('file_too_large', `${name} is larger than ${Math.round(AI_MAX_ATTACHMENT_BYTES / 1048576)} MB`, 413);
    total += buf.length;
    if (total > AI_MAX_TOTAL_ATTACHMENT_BYTES) throw new AiRequestError('file_too_large', `The files together are larger than ${Math.round(AI_MAX_TOTAL_ATTACHMENT_BYTES / 1048576)} MB`, 413);

    const kind = kindOf({ name, mime: a?.mime });
    if (kind === 'image') {
      const mime = IMAGE_MIMES[String(a.mime).toLowerCase().split(';')[0].trim()];
      parts.push({ type: 'text', text: `[Attached photo: ${name}]` }, { type: 'image_url', image_url: { url: `data:${mime};base64,${buf.toString('base64')}` } });
      hasImages = true;
    } else if (kind === 'pdf') {
      parts.push({ type: 'file', file: { filename: name, file_data: `data:application/pdf;base64,${buf.toString('base64')}` } });
      hasPdf = true;
    } else if (kind === 'docx') {
      parts.push({ type: 'text', text: `--- Attached file: ${name} ---\n${clip(await docxText(buf), name) || '(no text found in this file)'}\n--- end of ${name} ---` });
    } else if (kind === 'text') {
      parts.push({ type: 'text', text: `--- Attached file: ${name} ---\n${clip(buf.toString('utf8'), name) || '(the file is empty)'}\n--- end of ${name} ---` });
    } else if (kind === 'doc') {
      throw new AiRequestError('unsupported_file', `${name} is an old .doc file. Save it as .docx or PDF and attach that.`, 415);
    } else {
      throw new AiRequestError('unsupported_file', `${name}: this file type is not supported. Use a photo, PDF, Word (.docx), or text/CSV file.`, 415);
    }
  }
  return { parts, hasImages, hasPdf, count: raw.length };
}

/** Puts the prepared files on the last user message. Earlier turns stay plain text. */
export function attachToLastMessage(messages, prepared) {
  if (!prepared) return messages;
  const out = messages.slice();
  const last = out[out.length - 1];
  out[out.length - 1] = { ...last, parts: [{ type: 'text', text: last.text }, ...prepared.parts] };
  return out;
}
