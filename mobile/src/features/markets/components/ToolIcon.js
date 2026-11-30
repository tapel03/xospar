import React from 'react';
import { Icon } from '../../../components/ui';
import { toolIcon } from '../data/drawingTools';

/** The icon of a drawing tool. id 'dots' is the "···" button. */
export default function ToolIcon({ id, size = 20, color }) {
  return <Icon name={toolIcon(id)} size={size} color={color} />;
}