// Reuses MarketPulse's existing market-data API and price WebSocket.
// The existing WebSocket provides quote ticks, not complete OHLC candles.
// Therefore candle history is refreshed through the existing candles endpoint.

import { marketsApi } from '../marketsApi';
import { priceSocket } from '../../../services/socket/PriceSocket';

const MAX_ANALYSIS_CANDLES = 500;

function normalizeCandles(list) {
  if (!Array.isArray(list)) return [];

  return list
    .filter((item) => (
      Number.isFinite(Number(item.open))
      && Number.isFinite(Number(item.high))
      && Number.isFinite(Number(item.low))
      && Number.isFinite(Number(item.close))
    ))
    .slice(-MAX_ANALYSIS_CANDLES)
    .map((item, index) => ({
      i: index,
      time: item.time,
      o: Number(item.open),
      h: Number(item.high),
      l: Number(item.low),
      c: Number(item.close),
    }));
}

export async function loadAnalysisCandles(symbol, timeframe) {
  const response = await marketsApi.candles(symbol, timeframe);

  if (response?.status !== 'ready' || !Array.isArray(response.candles)) {
    throw new Error('Candle data is not available for this market and timeframe.');
  }

  const candles = normalizeCandles(response.candles);

  if (candles.length < 12) {
    throw new Error('The market returned too few candles for analysis.');
  }

  return candles;
}

export function subscribeToMarketQuotes(symbol, onQuote) {
  if (!symbol || typeof onQuote !== 'function') return () => {};

  return priceSocket.subscribe([symbol], onQuote);
}

export async function refreshAnalysisCandles(symbol, timeframe) {
  return loadAnalysisCandles(symbol, timeframe);
}