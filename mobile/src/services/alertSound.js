import { Platform } from 'react-native';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { File, Paths } from 'expo-file-system';

/**
 * Rings the sound the user chose from their phone (or a built-in two-tone beep) and always stops it
 * after the time limit, so a long song never plays on and on.
 */

export const RING_OPTIONS = [3, 5, 10, 30, 60]; // seconds
export const ringLabel = (s) => (s >= 60 ? `${s / 60} min` : `${s}s`);
export const ringSeconds = (settings, key, fallback) => {
  const v = Number(settings && settings[key]);
  return RING_OPTIONS.includes(v) ? v : fallback;
};

let player = null;
let timer = null;
const listeners = new Set();
const emit = (on) => listeners.forEach((fn) => fn(on));
export const onRingingChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

/* ---------- built-in sound: two short beeps, made in code so the app needs no audio asset ---------- */
const tone = (freq, secs, rate) => Array.from({ length: Math.floor(secs * rate) }, (_, i) => {
  const t = i / rate;
  const fade = Math.min(1, t / 0.01, (secs - t) / 0.03);
  return Math.sin(2 * Math.PI * freq * t) * 0.6 * Math.max(0, fade);
});
function wavBytes() {
  const rate = 22050;
  const gap = new Array(Math.floor(rate * 0.12)).fill(0);
  const tail = new Array(Math.floor(rate * 0.5)).fill(0);
  const samples = [...tone(880, 0.18, rate), ...gap, ...tone(1175, 0.18, rate), ...tail];
  const data = new Uint8Array(44 + samples.length * 2);
  const v = new DataView(data.buffer);
  const str = (o, s) => { for (let i = 0; i < s.length; i += 1) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, samples.length * 2, true);
  samples.forEach((x, i) => v.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, x)) * 32767), true));
  return data;
}
let builtIn = null;
function builtInUri() {
  if (builtIn) return builtIn;
  try {
    if (Platform.OS === 'web') {
      let bin = ''; wavBytes().forEach((b) => { bin += String.fromCharCode(b); });
      builtIn = `data:audio/wav;base64,${btoa(bin)}`;
    } else {
      const f = new File(Paths.cache, 'xospar-default-sound.wav');
      if (!f.exists) { f.create(); f.write(wavBytes()); }
      builtIn = f.uri;
    }
  } catch (e) { builtIn = null; }
  return builtIn;
}

/* ---------- playing ---------- */
export function stopSound() {
  clearTimeout(timer); timer = null;
  if (player) {
    try { player.pause(); player.remove(); } catch (e) { /* already gone */ }
    player = null;
    emit(false);
  }
}

/** uri: the file the user chose (or empty for the built-in beep). It repeats until maxSeconds, then stops. */
export async function playSound({ uri, maxSeconds = 10 } = {}) {
  stopSound();
  const source = uri || builtInUri();
  if (!source) return false;
  try {
    await setAudioModeAsync({ playsInSilentMode: false, allowsRecording: false });
  } catch (e) { /* keep the current audio mode */ }
  try {
    const p = createAudioPlayer({ uri: source });
    p.loop = true;
    p.play();
    player = p;
    emit(true);
    timer = setTimeout(stopSound, Math.max(1, maxSeconds) * 1000);
    return true;
  } catch (e) {
    stopSound();
    return false;
  }
}
