// AI receives the completed, deterministic analysis object only.
// Raw candle data is deliberately not passed to the AI.

import { aiApi } from '../../chat/aiApi';

export async function explainMarketAnalysis(analysis) {
  if (!analysis?.ready) {
    throw new Error('A completed technical analysis is required.');
  }

  const computedAnalysis = {
    symbol: analysis.symbol,
    timeframe: analysis.timeframe,
    trend: analysis.trend,
    currentPrice: analysis.currentPrice,
    swings: analysis.swings,
    labels: analysis.labels,
    trendlines: analysis.trendlines,
    levels: analysis.levels,
    pullbacks: analysis.pullbacks,
    candlestickPatterns: analysis.candlestickPatterns,
    confluences: analysis.confluences,
    events: analysis.events,
    invalidation: analysis.invalidation,
    confidence: analysis.confidence,
    risk: analysis.risk,
  };

  const prompt = [
    'Explain this completed MarketPulse technical analysis to the trader.',
    'The supplied object was calculated by deterministic JavaScript.',
    'Do not recalculate, change, add, or invent technical levels.',
    'Do not reinterpret the swing classifications or candlestick patterns.',
    'Do not invent a probability of success.',
    'Do not invent contract sizes, pip values, position sizes or risk amounts.',
    'Explain observed facts separately from possible scenarios.',
    'Explain what would invalidate the current structure.',
    'Mention that a structural invalidation level is not a guaranteed stop execution price.',
    'If data is insufficient or conflicting, say so clearly.',
    '',
    'COMPUTED ANALYSIS OBJECT:',
    JSON.stringify(computedAnalysis),
  ].join('\n');

  const response = await aiApi.chat({
    persona: 'mentor',
    context: {
      symbol: analysis.symbol,
    },
    messages: [
      {
        role: 'user',
        text: prompt,
      },
    ],
  });

  if (!response?.reply) {
    throw new Error('The AI service returned no commentary.');
  }

  return {
    text: response.reply,
    provider: response.provider || null,
  };
}

export default explainMarketAnalysis;