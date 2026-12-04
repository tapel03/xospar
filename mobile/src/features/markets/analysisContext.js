// Keeps the most recently selected chart symbol and timeframe available
// when the user switches between the Markets screen and AI Mentor.
//
// This module stores context only. It does not store or send raw candles.

let currentChartContext = null;
let latestAnalysis = null;

export function setCurrentAnalysisContext(context) {
  if (!context?.symbol || !context?.timeframe) return;

  currentChartContext = {
    symbol: context.symbol,
    timeframe: context.timeframe,
    updatedAt: Date.now(),
  };
}

export function getCurrentAnalysisContext() {
  return currentChartContext ? { ...currentChartContext } : null;
}

export function setLatestAnalysis(result) {
  latestAnalysis = result || null;
}

export function getLatestAnalysis() {
  return latestAnalysis ? { ...latestAnalysis } : null;
}

export function clearLatestAnalysis() {
  latestAnalysis = null;
}