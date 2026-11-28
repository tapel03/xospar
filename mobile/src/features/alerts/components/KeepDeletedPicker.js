import React from 'react';
import { View } from 'react-native';
import { T, Segmented } from '../../../components/ui';
import { useStore } from '../../../app/store';

export const KEEP_OPTIONS = [['Delete now', 0], ['7 days', 7], ['14 days', 14], ['30 days', 30], ['60 days', 60], ['90 days', 90]];

/** How long deleted alerts and dismissed notifications stay recoverable before they are removed for good. */
export default function KeepDeletedPicker() {
  const { keepDays, setSetting } = useStore();
  const cur = KEEP_OPTIONS.find(([, d]) => d === keepDays) || KEEP_OPTIONS[3];
  return (
    <View style={{ gap: 8 }}>
      <T v="label">Keep deleted items for</T>
      <Segmented
        scroll
        options={KEEP_OPTIONS.map((o) => o[0])}
        value={cur[0]}
        onChange={(label) => setSetting('keepDeletedDays', KEEP_OPTIONS.find((o) => o[0] === label)[1])}
      />
      <T v="caption" muted>Deleted alerts and dismissed notifications can be restored until then, and are removed for good after. "Delete now" removes them straight away.</T>
    </View>
  );
}