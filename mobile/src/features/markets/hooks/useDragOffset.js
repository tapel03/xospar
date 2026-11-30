import { useRef, useState } from 'react';
import { PanResponder } from 'react-native';

/**
 * Lets a floating panel (the tool rail, the drawing toolbar) be dragged by its grip.
 * Returns the offset to translate the panel by and the touch handlers to put on the grip.
 * bounds: { minX, maxX, minY, maxY } keeps the panel on screen (read on every move, so it may change).
 */
export default function useDragOffset(bounds) {
  const [off, setOff] = useState({ x: 0, y: 0 });
  const cur = useRef({ x: 0, y: 0 });
  const start = useRef({ x: 0, y: 0 });
  const lim = useRef(bounds);
  lim.current = bounds;

  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { start.current = cur.current; },
    onPanResponderMove: (_, g) => {
      const b = lim.current || {};
      const x = Math.max(b.minX != null ? b.minX : -4000, Math.min(b.maxX != null ? b.maxX : 4000, start.current.x + g.dx));
      const y = Math.max(b.minY != null ? b.minY : -4000, Math.min(b.maxY != null ? b.maxY : 4000, start.current.y + g.dy));
      cur.current = { x, y };
      setOff(cur.current);
    },
  })).current;

  return { off, handlers: pan.panHandlers };
}