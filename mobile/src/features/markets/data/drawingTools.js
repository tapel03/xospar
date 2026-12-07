// Every drawing tool in one place: [id, label, feather icon]. Used by the rail, the Drawings sheet and the object menu.
export const TOOL_GROUPS = [
  { id: 'cursor', icon: 'mouse-pointer', label: 'Cursors', tools: [['cursor', 'Cursor', 'mouse-pointer'], ['crosshair', 'Crosshair', 'crosshair']] },
  { id: 'lines', icon: 'minus', label: 'Trend lines', tools: [['trend', 'Trend line', 'corner-up-right'], ['ray', 'Ray', 'arrow-up-right'], ['ext', 'Extended line', 'maximize-2'], ['hline', 'Horizontal line', 'minus'], ['hray', 'Horizontal ray', 'arrow-right'], ['vline', 'Vertical line', 'more-vertical'], ['path', 'Path', 'trending-up']] },
  { id: 'channels', icon: 'menu', label: 'Channels', tools: [['parallel', 'Parallel channel', 'menu'], ['regression', 'Regression channel', 'bar-chart']] },
  { id: 'shapes', icon: 'square', label: 'Shapes', tools: [['rect', 'Rectangle', 'square'], ['triangle', 'Triangle', 'triangle'], ['ellipse', 'Circle', 'circle'], ['brush', 'Brush', 'edit-3'], ['arrow', 'Arrow', 'arrow-up-right']] },
  { id: 'text', icon: 'type', label: 'Annotation', tools: [['text', 'Text', 'type']] },
  { id: 'fib', icon: 'align-justify', label: 'Gann and Fib', tools: [['fibr', 'Fib retracement', 'align-justify'], ['fibe', 'Fib extension', 'align-left'], ['fibc', 'Fib channel', 'align-center'], ['pitch', 'Pitchfork', 'git-branch']] },
  { id: 'pos', icon: 'git-commit', label: 'Forecasting', tools: [['long', 'Long position', 'arrow-up'], ['short', 'Short position', 'arrow-down'], ['rr', 'Risk / reward', 'percent']] },
  { id: 'measure', icon: 'maximize', label: 'Measurement', tools: [['pmeasure', 'Price range', 'code'], ['tmeasure', 'Time range', 'clock']] },
  { id: 'adv', icon: 'sliders', label: 'Visuals', tools: [['avwap', 'Anchored VWAP', 'anchor'], ['vprofile', 'Volume profile', 'bar-chart-2'], ['elliott', 'Elliott waves', 'activity']] },
];

export const ALL_TOOLS = TOOL_GROUPS.flatMap((g) => g.tools);
export const toolLabel = (id) => (ALL_TOOLS.find((t) => t[0] === id) || [])[1] || 'Drawing';
export const toolIcon = (id) => (id === 'dots' ? 'more-horizontal' : (ALL_TOOLS.find((t) => t[0] === id) || [])[2] || 'edit-3');

// Pinned to the rail until the user changes them in the Drawings sheet.
export const DEFAULT_FAVS = ['cursor', 'crosshair', 'trend', 'hline', 'vline', 'parallel', 'fibr', 'long', 'short', 'rect', 'brush', 'text', 'pmeasure'];

// The style keys a template saves and a reset clears.
export const STYLE_KEYS = ['color', 'fillColor', 'fillOn', 'fillOpacity', 'width', 'dash', 'targetColor', 'stopColor'];