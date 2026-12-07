import { useCallback, useEffect, useRef, useState } from 'react';
import { runMarketAnalysis } from '../services/analysisService';
import { loadAnalysisCandles, refreshAnalysisCandles, subscribeToMarketQuotes } from '../services/marketDataService';
import { explainMarketAnalysis } from '../services/aiAnalysisService';
import { createAnalysisShapes } from '../analysis/analysisShapes';
import { buildHtfContext } from '../analysis/htfZones';
import { findEntrySignal } from '../analysis/entrySignal';
import { loadCandles } from './useAssetCandles';

const PROGRESS_STEPS = [
  'Loading market candles',
  'Detecting confirmed swing points',
  'Classifying HH, HL, LH and LL',
  'Identifying market direction',
  'Checking pullbacks',
  'Checking candlestick confirmations',
  'Reading weekly and daily bias',
  'Identifying support and resistance',
  'Checking BOS and CHoCH',
  'Calculating confluence',
  'Calculating structural risk',
  'Generating AI commentary',
];

const STAGE_FOR_STEP = [
  'loading',
  'structure',
  'structure',
  'structure',
  'pullback',
  'candlesticks',
  'trendlines',
  'levels',
  'events',
  'confluence',
  'invalidation',
  'commentary',
];

const STEP_DELAY_MS = 350;

export function useLiveAnalysis({
  symbol,
  timeframe,
  asset,
  settings,
  valuePerUnit,
  psychologicalStep,
}) {
  const [status, setStatus] = useState('idle');
  const [step, setStep] = useState(-1);
  const [analysis, setAnalysis] = useState(null);
  const [commentary, setCommentary] = useState('');
  const [commentaryError, setCommentaryError] = useState('');
  const [candles, setCandles] = useState([]);
  const [visibleShapes, setVisibleShapes] = useState([]);
  const [live, setLive] = useState(false);
  const [error, setError] = useState('');
  const runId = useRef(0);
  const activeRef = useRef(false);

  const clear = useCallback(() => {
    runId.current += 1;
    activeRef.current = false;
    setStatus('idle');
    setStep(-1);
    setAnalysis(null);
    setCommentary('');
    setCommentaryError('');
    setCandles([]);
    setVisibleShapes([]);
    setError('');
    setLive(false);
  }, []);

  const run = useCallback(async (sourceCandles) => {
    const currentRun = ++runId.current;
    activeRef.current = true;

    setStatus('running');
    setStep(0);
    setError('');
    setCommentary('');
    setCommentaryError('');
    setAnalysis(null);
    setVisibleShapes([]);

    try {
      const loadedCandles = Array.isArray(sourceCandles) && sourceCandles.length
        ? sourceCandles.slice(-500)
        : await loadAnalysisCandles(symbol, timeframe);

      if (currentRun !== runId.current) return null;

      setCandles(loadedCandles);

      // Weekly and daily candles give the bias and the zones; the chart's own timeframe gives the entry.
      let mtf = null;
      try {
        const [weekly, daily] = await Promise.all([
          timeframe === '1W' ? loadedCandles : loadCandles(symbol, '1W'),
          timeframe === '1D' ? loadedCandles : loadCandles(symbol, '1D'),
        ]);
        mtf = buildHtfContext({ weekly, daily, chart: loadedCandles, label: timeframe, price: loadedCandles[loadedCandles.length - 1].c });
      } catch { mtf = null; }
      if (currentRun !== runId.current) return null;

      const result = runMarketAnalysis({
        symbol,
        timeframe,
        candles: loadedCandles,
        asset,
        settings,
        valuePerUnit,
        options: {
          psychologicalStep,
        },
      });

      result.mtf = mtf;
      result.plan = result.ready ? findEntrySignal(result, loadedCandles, asset?.dec ?? 5) : null;

      if (!result.ready) {
        throw new Error(result.reason || 'The chart could not be analysed.');
      }

      const shapes = createAnalysisShapes(result, loadedCandles);
      setAnalysis(result);

      // Reveal the drawings in stages so the user can follow the analysis.
      for (let index = 0; index < PROGRESS_STEPS.length - 1; index += 1) {
        if (currentRun !== runId.current) return null;

        setStep(index);

        const stage = STAGE_FOR_STEP[index];
        setVisibleShapes((previous) => [
          ...previous,
          ...shapes.filter((shape) => shape.analysisStage === stage
            && !previous.some((item) => item.id === shape.id)),
        ]);

        await new Promise((resolve) => setTimeout(resolve, STEP_DELAY_MS));
      }

      if (currentRun !== runId.current) return null;

      setStep(PROGRESS_STEPS.length - 1);

      try {
        const ai = await explainMarketAnalysis(result);

        if (currentRun !== runId.current) return null;

        setCommentary(ai.text);
      } catch (aiError) {
        if (currentRun !== runId.current) return null;

        setCommentaryError(
          aiError?.message || 'AI commentary is unavailable. The deterministic analysis and chart drawings are still available.',
        );
        setCommentary(
          `Market direction: ${result.trend}. ${result.confidence.description} ${result.confidence.reasons.join(' ')}`,
        );
      }

      if (currentRun !== runId.current) return null;

      // Include any final shapes not revealed by an earlier stage.
      setVisibleShapes(shapes);
      setStatus('complete');
      return result;
    } catch (runError) {
      if (currentRun !== runId.current) return null;

      setStatus('error');
      setError(runError?.message || 'The analysis could not be completed.');
      return null;
    }
  }, [symbol, timeframe, asset, settings, valuePerUnit, psychologicalStep]);

  const start = useCallback(() => {
    setLive(false);
    return run(null);
  }, [run]);

  const startWithCandles = useCallback((list) => {
    setLive(false);
    return run(list);
  }, [run]);

  const stop = useCallback(() => {
    runId.current += 1;
    activeRef.current = false;
    setStatus((current) => current === 'running' ? 'idle' : current);
    setLive(false);
  }, []);

  const toggleLive = useCallback(() => {
    setLive((current) => !current);
  }, []);

  // The existing MarketPulse WebSocket streams quotes, not candle OHLC.
  // Quote ticks trigger a throttled candle refresh; polling is the fallback.
  useEffect(() => {
    if (!live || !analysis || status !== 'complete') return undefined;

    let mounted = true;
    let refreshTimer = null;
    let lastRefresh = 0;
    let refreshing = false;

    const refresh = async () => {
      if (!mounted || refreshing) return;

      refreshing = true;
      lastRefresh = Date.now();

      try {
        const nextCandles = await refreshAnalysisCandles(symbol, timeframe);

        if (!mounted) return;

        setCandles(nextCandles);
        await run(nextCandles);
      } catch {
        // Keep the last completed analysis if a live refresh fails.
      } finally {
        refreshing = false;
      }
    };

    const onQuote = () => {
      if (!mounted || Date.now() - lastRefresh < 15000) return;

      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(refresh, 1000);
    };

    const unsubscribe = subscribeToMarketQuotes(symbol, onQuote);
    const poll = setInterval(refresh, 30000);

    return () => {
      mounted = false;
      clearTimeout(refreshTimer);
      clearInterval(poll);
      unsubscribe();
    };
  }, [live, analysis, status, symbol, timeframe, run]);

  useEffect(() => () => {
    runId.current += 1;
    activeRef.current = false;
  }, []);

  return {
    status,
    step,
    steps: PROGRESS_STEPS,
    analysis,
    commentary,
    commentaryError,
    candles,
    visibleShapes,
    live,
    error,
    start,
    startWithCandles,
    stop,
    clear,
    toggleLive,
  };
}

export default useLiveAnalysis;