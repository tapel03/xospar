// The symbols and periods on the correlation screens. The numbers come from the backend
// (/v1/correlation), which works them out from real candle returns.
export const corrSyms = [
  'AUDCAD', 'AUDCHF', 'AUDUSD', 'AUDJPY', 'AUDNZD', 'CADCHF', 'CADJPY', 'CHFJPY', 'NZDUSD', 'GBPJPY',
  'GBPUSD', 'GBPCAD', 'USDCHF', 'USDJPY', 'USDCAD', 'EURUSD', 'EURJPY', 'EURAUD', 'EURCAD', 'EURNZD',
  'EURGBP', 'GBPAUD', 'NZDJPY', 'GBPNZD', 'GBPCHF', 'NZDCAD', 'NZDCHF', 'SILVER', 'XAUUSD', 'DXY',
];
export const corrPeriods = ['1D', '7D', '30D', '90D', '1Y'];

/** Screen label -> app symbol, for charts. */
export const appSymOf = (label) => (label === 'SILVER' ? 'XAG/USD' : label === 'DXY' ? 'DXY' : `${label.slice(0, 3)}/${label.slice(3)}`);
