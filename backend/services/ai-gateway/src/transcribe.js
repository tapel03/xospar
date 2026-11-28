// Voice typing: turns a short recording into text with Groq's Whisper speech-to-text.
// The Groq key stays on the server. The app sends the recording as base64 and gets the text back.

export const VOICE_MAX_BYTES = 10 * 1024 * 1024;       // about ten minutes of phone audio
export const VOICE_BODY_BYTES = 16 * 1024 * 1024;      // request limit for /v1/ai/transcribe only (base64 is ~33% bigger)

// Groq decides the format from the file name, so each accepted type maps to a name Groq understands.
const EXTENSION = {
  'audio/mp4': 'm4a', 'audio/m4a': 'm4a', 'audio/x-m4a': 'm4a', 'video/mp4': 'mp4',
  'audio/mpeg': 'mp3', 'audio/mp3': 'mp3',
  'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav',
  'audio/webm': 'webm', 'video/webm': 'webm',
  'audio/ogg': 'ogg', 'audio/flac': 'flac',
};

export class VoiceError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

/** Checks the request body and returns the audio ready to send. Throws VoiceError with a message the app can show. */
export function prepareAudio(body) {
  const audio = body && typeof body.audio === 'string' ? body.audio : '';
  if (!audio) throw new VoiceError(400, 'empty_audio', 'No recording was sent.');
  const mime = String(body.mime || '').split(';')[0].trim().toLowerCase();   // "audio/webm;codecs=opus" -> "audio/webm"
  const ext = EXTENSION[mime];
  if (!ext) throw new VoiceError(415, 'unsupported_audio', 'That recording format is not supported.');
  const bytes = Buffer.from(audio, 'base64');
  if (!bytes.length) throw new VoiceError(400, 'empty_audio', 'The recording was empty.');
  if (bytes.length > VOICE_MAX_BYTES) throw new VoiceError(413, 'audio_too_large', 'That recording is too long.');
  const language = typeof body.language === 'string' && /^[a-z]{2,3}$/i.test(body.language) ? body.language.toLowerCase() : '';
  return { bytes, mime, ext, language };
}

/** @returns {Promise<string>} the spoken words, trimmed (empty when nothing was heard) */
export async function transcribe(config, audio, { fetchImpl = fetch, timeoutMs = 30000 } = {}) {
  const groq = config.groq;
  if (!groq?.key) throw new VoiceError(424, 'voice_not_configured', 'Voice typing is not set up on the server yet.');

  const form = new FormData();
  form.append('file', new Blob([audio.bytes], { type: audio.mime }), `voice.${audio.ext}`);
  form.append('model', groq.sttModel);
  form.append('response_format', 'json');
  form.append('temperature', '0');
  if (audio.language) form.append('language', audio.language);   // empty = Whisper detects the language

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res;
  try {
    res = await fetchImpl(`${groq.baseUrl}/audio/transcriptions`, {
      method: 'POST', headers: { authorization: `Bearer ${groq.key}` }, body: form, signal: ctrl.signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw new VoiceError(504, 'voice_timeout', 'Transcribing took too long.');
    throw new VoiceError(502, 'voice_unreachable', `Could not reach the speech service: ${err.message}`);
  } finally { clearTimeout(timer); }

  if (res.status === 429) throw new VoiceError(429, 'voice_busy', 'Voice typing is busy. Try again in a minute.');
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new VoiceError(502, 'voice_failed', `Speech service answered ${res.status}: ${detail.slice(0, 200)}`);
  }
  const data = await res.json().catch(() => null);
  return String(data?.text || '').trim();
}