// Voice typing: record from the microphone, send the recording to the backend (Groq Whisper), get the words back.
// Phone: expo-audio records an .m4a file. Web: expo-audio records with the browser (usually webm).
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { useAudioRecorder, useAudioRecorderState, RecordingPresets, setAudioModeAsync, requestRecordingPermissionsAsync } from 'expo-audio';
import { aiApi } from '../aiApi';
import { readAsBase64, approxBytes } from '../attachments';
import { friendlyError } from '../../../utils/errorMessages';

// Metering makes the recorder report the loudness of your voice, which drives the live waveform.
const RECORDING_OPTIONS = { ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true };

export const MAX_SECONDS = 180;   // the recording stops by itself here
const MIN_SECONDS = 1;            // anything shorter is treated as an accidental tap
const MAX_BYTES = 10 * 1024 * 1024;   // keep in step with VOICE_MAX_BYTES in backend/services/ai-gateway/src/transcribe.js

const MIME_BY_EXT = { m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/mp4', mp3: 'audio/mpeg', wav: 'audio/wav', webm: 'audio/webm', ogg: 'audio/ogg', flac: 'audio/flac' };
const mimeFromUri = (uri) => MIME_BY_EXT[(String(uri).split('?')[0].split('.').pop() || '').toLowerCase()] || 'audio/mp4';

/** @returns {Promise<{ data: string, mime: string }>} the recording as base64 plus its type */
async function readRecording(uri) {
  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob();
    const data = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(',')[1] || '');
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
    return { data, mime: blob.type || 'audio/webm' };
  }
  return { data: await readAsBase64(uri), mime: mimeFromUri(uri) };
}

/**
 * @param {{ onText: (text: string) => void, onError: (message: string) => void }} handlers
 * @returns {{ state: 'idle'|'recording'|'transcribing', seconds: number, metering: number|null, tick: number, toggle: () => void, finish: () => void, cancel: () => void }}
 * metering is the loudness in dB (about -60 quiet to 0 loud), or null where the device does not report it; tick changes on every update.
 */
export function useVoiceInput({ onText, onError }) {
  const recorder = useAudioRecorder(RECORDING_OPTIONS);
  const status = useAudioRecorderState(recorder, 100);
  const [state, setState] = useState('idle');
  const stateRef = useRef('idle');
  const alive = useRef(true);
  const handlers = useRef({ onText, onError });
  handlers.current = { onText, onError };

  const set = (s) => { stateRef.current = s; if (alive.current) setState(s); };
  const seconds = Math.floor((status?.durationMillis || 0) / 1000);

  const start = useCallback(async () => {
    if (stateRef.current !== 'idle') return;
    set('starting');
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) { set('idle'); handlers.current.onError('Allow microphone access in your phone settings to use voice typing.'); return; }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      set('recording');
    } catch (e) {
      set('idle');
      handlers.current.onError('Could not start the microphone. Please try again.');
    }
  }, [recorder]);

  /** discard: stop and throw the recording away. Otherwise stop, transcribe, and hand the text over. */
  const finish = useCallback(async (discard) => {
    if (stateRef.current !== 'recording') return;
    const length = recorder.currentTime || 0;
    set(discard ? 'discarding' : 'transcribing');
    try { await recorder.stop(); } catch { /* already stopped */ }
    try { await setAudioModeAsync({ allowsRecording: false }); } catch { /* not important */ }
    const uri = recorder.uri;
    if (discard || !uri) { set('idle'); return; }
    if (length < MIN_SECONDS) { set('idle'); handlers.current.onError('That was too short. Tap the microphone and speak for a moment.'); return; }
    try {
      const { data, mime } = await readRecording(uri);
      if (approxBytes(data) > MAX_BYTES) throw Object.assign(new Error('too large'), { status: 413 });
      const res = await aiApi.transcribe({ audio: data, mime });
      const text = String(res?.text || '').trim();
      if (text) handlers.current.onText(text);
      else handlers.current.onError('I could not hear anything. Try again closer to the microphone.');
    } catch (err) {
      handlers.current.onError(friendlyError(err, 'voice'));
    } finally {
      set('idle');
    }
  }, [recorder]);

  // A long recording stops by itself and is transcribed.
  useEffect(() => { if (state === 'recording' && seconds >= MAX_SECONDS) finish(false); }, [seconds, state, finish]);

  // Leaving the screen while recording throws the recording away.
  useEffect(() => () => {
    alive.current = false;
    if (stateRef.current === 'recording') { try { recorder.stop(); } catch { /* already stopped */ } }
  }, [recorder]);

  const toggle = useCallback(() => { if (stateRef.current === 'recording') finish(false); else start(); }, [start, finish]);
  const cancel = useCallback(() => finish(true), [finish]);

  // 'starting' is only a moment while the permission and the microphone are set up; the button treats it as busy.
  const done = useCallback(() => finish(false), [finish]);
  const shown = state === 'starting' ? 'transcribing' : state === 'discarding' ? 'idle' : state;
  const metering = typeof status?.metering === 'number' ? status.metering : null;
  return { state: shown, seconds, metering, tick: status?.durationMillis || 0, toggle, finish: done, cancel };
}