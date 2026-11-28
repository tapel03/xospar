import React, { useEffect, useRef, useState } from 'react';
import { Modal, View, ScrollView, Image, Pressable, Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { T, Icon } from '../../../components/ui';

/**
 * Full-screen viewer for the photos in a chat message. Tap a photo in the chat to open it, swipe left or right
 * to move between the photos of that message, tap anywhere or the cross to close.
 * `index` is the photo to show first; null keeps the viewer closed.
 */
export default function ImageViewer({ images, index, onClose }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const scroll = useRef(null);
  const [page, setPage] = useState(0);
  const [broken, setBroken] = useState({});
  const open = index !== null && index !== undefined && images.length > 0;

  useEffect(() => {
    if (!open) return;
    setPage(index);
    setBroken({});
    const t = setTimeout(() => scroll.current && scroll.current.scrollTo({ x: index * width, animated: false }), 0);
    return () => clearTimeout(t);
  }, [open, index]);

  if (!open) return null;
  const top = Platform.OS === 'web' ? 14 : Math.max(insets.top, 12) + 4;
  const current = images[Math.min(page, images.length - 1)];

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.96)' }}>
        <ScrollView
          ref={scroll}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          contentOffset={{ x: index * width, y: 0 }}
          onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
        >
          {images.map((im, i) => (
            <Pressable key={im.id || i} onPress={onClose} accessibilityLabel="Close photo" style={{ width, height, alignItems: 'center', justifyContent: 'center' }}>
              {broken[i] ? (
                <View style={{ alignItems: 'center', gap: 8, padding: 24 }}>
                  <Icon name="image" size={34} color="#9CA3AF" />
                  <T style={{ color: '#E5E7EB', textAlign: 'center' }}>This photo is no longer on this device.</T>
                </View>
              ) : (
                <Image source={{ uri: im.uri }} style={{ width, height: height * 0.82 }} resizeMode="contain" accessibilityLabel={im.name} onError={() => setBroken((b) => ({ ...b, [i]: true }))} />
              )}
            </Pressable>
          ))}
        </ScrollView>

        <View pointerEvents="box-none" style={{ position: 'absolute', top, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 12 }}>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close"
            style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="x" size={20} color="#FFFFFF" />
          </Pressable>
          <T numberOfLines={1} style={{ flex: 1, color: '#FFFFFF', fontWeight: '600' }}>{current && current.name}</T>
          {images.length > 1 ? <T v="caption" style={{ color: '#D1D5DB' }}>{Math.min(page, images.length - 1) + 1} / {images.length}</T> : null}
        </View>
      </View>
    </Modal>
  );
}
