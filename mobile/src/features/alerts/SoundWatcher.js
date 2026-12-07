import { useEffect, useRef } from 'react';
import { useStore } from '../../app/store';
import { useAppState } from '../../hooks/useAppState';
import { playSound, stopSound, ringSeconds } from '../../services/alertSound';

/**
 * Rings when something new arrives while the app is open: a price alert that has just fired (with the sound
 * chosen for alerts) or a new notification (with the sound chosen for notifications). What is already there
 * when the app opens stays quiet. Each ring stops by itself at the time limit set in Settings.
 */
export default function SoundWatcher() {
  const { ready, alerts, notifications, settings } = useStore();
  const appState = useAppState();
  const seenAlerts = useRef(null);
  const seenNotes = useRef(null);

  useEffect(() => { if (appState !== 'active') stopSound(); }, [appState]);

  useEffect(() => {
    if (!ready) return;
    const fired = alerts.filter((a) => a.status === 'triggered');
    const notes = notifications;
    if (seenAlerts.current === null) {
      seenAlerts.current = new Set(fired.map((a) => a.id));
      seenNotes.current = new Set(notes.map((n) => n.id));
      return;
    }
    const newAlerts = fired.filter((a) => !seenAlerts.current.has(a.id));
    const newNotes = notes.filter((n) => !seenNotes.current.has(n.id));
    newAlerts.forEach((a) => seenAlerts.current.add(a.id));
    newNotes.forEach((n) => seenNotes.current.add(n.id));
    if (appState !== 'active') return;

    // An alert rings unless it was set up without the Sound option.
    const ringing = newAlerts.filter((a) => !a.notify || String(a.notify).includes('Sound'));
    if (ringing.length) {
      playSound({ uri: settings.alertSoundUri, maxSeconds: ringSeconds(settings, 'alertRingSeconds', 10) });
    } else if (newNotes.length) {
      playSound({ uri: settings.notifSoundUri, maxSeconds: ringSeconds(settings, 'notifRingSeconds', 5) });
    }
  }, [ready, alerts, notifications]);   // eslint-disable-line react-hooks/exhaustive-deps

  return null;
}
