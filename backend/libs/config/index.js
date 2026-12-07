const num = (v, d) => (v === undefined || v === '' || Number.isNaN(Number(v)) ? d : Number(v));
// Accept the old EXPO_PUBLIC_ names too: the Savanai .env used them, and a key under the wrong
// name used to switch its provider off without a word.
const key = (env, name) => env[name] || env[`EXPO_PUBLIC_${name}`] || '';
const bool = (v, d) => (v === undefined || v === '' ? d : ['1', 'true', 'yes'].includes(String(v).toLowerCase()));

/** OpenRouter slots from OPENROUTER_API_KEY_1..20 (and a plain OPENROUTER_API_KEY as slot 1). */
function openRouterSlots(env) {
  const slots = [];
  for (let n = 1; n <= 20; n++) {
    const k = key(env, `OPENROUTER_API_KEY_${n}`) || (n === 1 ? key(env, 'OPENROUTER_API_KEY') : '');
    if (k) slots.push({ n, key: k, model: env[`OPENROUTER_MODEL_${n}`] || env.OPENROUTER_MODEL || 'openrouter/free',
      // Used instead of `model` for messages that include photos. Empty = keep using `model`.
      visionModel: env[`OPENROUTER_VISION_MODEL_${n}`] || env.OPENROUTER_VISION_MODEL || '' });
  }
  return slots;
}

/** Read config lazily so tests can set process.env first. */
export function loadConfig(env = process.env) {
  return {
    port: num(env.PORT, 4000),
    host: env.HOST || '0.0.0.0',
    logLevel: env.LOG_LEVEL || 'info',
    corsOrigin: env.CORS_ORIGIN || '*',
    rateLimitPerMinute: num(env.RATE_LIMIT_PER_MINUTE, 120),
    correlationGapMs: num(env.CORRELATION_FETCH_GAP_MS, 8000),   // pause between candle requests when building the correlation matrix
    // Biquote: free live prices and 1m-1D candles for forex, metals, oil and indices. No key. Twelve Data is the backup.
    biquote: {
      enabled: bool(env.BIQUOTE_ENABLED, true),
      baseUrl: env.BIQUOTE_BASE_URL || 'https://biquote.io',
      pollIntervalMs: num(env.BIQUOTE_POLL_INTERVAL_MS, 3000),   // one batched request for all assets each time
    },
    // Weekly candles for every asset are fetched from Twelve Data once, in the background, and saved.
    weeklyPrefetch: bool(env.WEEKLY_PREFETCH, true),
    monthlyPrefetch: bool(env.MONTHLY_PREFETCH, true),
    twelveData: {
      key: key(env, 'TWELVE_DATA_API_KEY'),
      baseUrl: env.TWELVE_DATA_BASE_URL || 'https://api.twelvedata.com',
      chunkSize: num(env.TWELVE_DATA_CHUNK_SIZE, 8),
      pollIntervalMs: num(env.TWELVE_DATA_POLL_INTERVAL_MS, 15000),
      // Your Twelve Data plan. Free Basic = 8 a minute and 800 a day. 0 means no limit (paid plans have no daily cap).
      creditsPerMinute: num(env.TWELVE_DATA_CREDITS_PER_MIN, 8),
      creditsPerDay: num(env.TWELVE_DATA_CREDITS_PER_DAY, 800),
    },
    finnhub: {
      key: key(env, 'FINNHUB_API_KEY'),
      baseUrl: env.FINNHUB_BASE_URL || 'https://finnhub.io/api/v1',
      wsUrl: env.FINNHUB_WS_URL || 'wss://ws.finnhub.io',
    },
    binance: {
      enabled: bool(env.ENABLE_BINANCE, true),
      wsUrl: env.BINANCE_WS_URL || 'wss://stream.binance.com:9443/stream',
    },
    ws: { reconnectBaseMs: num(env.WS_RECONNECT_BASE_MS, 1000), reconnectMaxMs: num(env.WS_RECONNECT_MAX_MS, 30000) },
    news: {
      baseUrl: env.GDELT_BASE_URL || 'https://api.gdeltproject.org/api/v2/doc/doc',
      timespan: env.NEWS_TIMESPAN || '6h',
      cacheSeconds: num(env.NEWS_CACHE_SECONDS, 120),
      maxRecords: num(env.NEWS_MAX_RECORDS, 50),
    },
    calendar: {
      url: env.CALENDAR_URL || 'https://nfs.faireconomy.media/ff_calendar_thisweek.json',
      cacheSeconds: num(env.CALENDAR_CACHE_SECONDS, 1800),
    },
    data: {
      file: env.DATA_FILE || 'data/edgeline.db',   // SQLite file for accounts and journals; ':memory:' for throwaway runs
      seedSample: bool(env.SEED_SAMPLE_DATA, false),  // true = new accounts start with the demo journal (demo servers only)
    },
    icons: {
      coingeckoBaseUrl: env.COINGECKO_BASE_URL || 'https://api.coingecko.com/api/v3',
      coingeckoKey: key(env, 'COINGECKO_API_KEY'),   // optional demo key; works without one at low limits
      cacheSeconds: num(env.ICON_CACHE_SECONDS, 86400),
    },
    // Voice typing (speech to text). Groq's Whisper model; the key stays on the server.
    groq: {
      key: key(env, 'GROQ_API_KEY'),
      baseUrl: env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1',
      sttModel: env.GROQ_STT_MODEL || 'whisper-large-v3-turbo',
      dailyQuota: num(env.VOICE_DAILY_QUOTA, 100),   // recordings per client per day
    },
    ai: {
      // OpenRouter only. OPENROUTER_API_KEY_1 is the main key; _2, _3... are backups, tried in order.
      // (A plain OPENROUTER_API_KEY counts as slot 1.) Each slot can have its own OPENROUTER_MODEL_n.
      openRouters: openRouterSlots(env),
      openRouterBaseUrl: env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1',
      openRouterMaxTokens: num(env.OPENROUTER_MAX_TOKENS, 2048),
      // How OpenRouter reads PDFs: 'pdf-text' (free, text PDFs), 'mistral-ocr' (paid, scanned PDFs), 'native' (the model reads it).
      pdfEngine: env.OPENROUTER_PDF_ENGINE || 'pdf-text',
      openRouterReferer: env.OPENROUTER_REFERER || 'https://edgeline.app',
      dailyQuota: num(env.AI_DAILY_QUOTA, 60),
      // A slot that answers 429/402 (out of tokens or credit) or 401/403 (bad key) is skipped for this long.
      quotaCooldownMs: num(env.AI_QUOTA_COOLDOWN_MINUTES, 10) * 60_000,
      authCooldownMs: num(env.AI_AUTH_COOLDOWN_MINUTES, 60) * 60_000,
    },
  };
}