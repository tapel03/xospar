# Production pass — 27 Nov 2026

## AI: OpenRouter with numbered backups
- The AI runs on OpenRouter only. Groq, Gemini, Anthropic and Free.ai were removed.
- `OPENROUTER_API_KEY_1` is the main key; `OPENROUTER_API_KEY_2`, `_3`... (up to `_20`) are backups, tried in order. They show as "OpenRouter 1", "OpenRouter 2"... in `/v1/ai/status` and the server log.
- A key that runs out of tokens/credit (429/402) is skipped for 10 minutes, a bad key (401/403) for 60; empty replies and timeouts fall through to the next key.
- Each key uses `OPENROUTER_MODEL` (default `openrouter/free`), or its own `OPENROUTER_MODEL_n`.
- The app's "Mentor ready" pill now reflects the server; AI errors show plain messages (daily limit, all keys busy, not set up) instead of raw server text.

## Mock data removed
- `mobile/src/mocks/mock.js` deleted. Asset catalogue (names/decimals only) now mirrors the backend; prices come only from `/v1/quotes` + the socket.
- App store starts empty: no sample trades, alerts, strategies, chats, positions, broker account or "Mpho" profile.
- New accounts start empty (`SEED_SAMPLE_DATA` now defaults to false); strategies are only seeded on demo servers.
- Replaced hardcoded content with real data: trade review and pre-trade check (your strategies, risk settings, positions, journal, live calendar), trade context timeline (`/v1/trades/:id/context` from real calendar releases), asset brief (from that market's candles) with AI-written scenarios, My edge, news & events, market mood (`/v1/mood`), correlations (new `/v1/correlation` from real candle returns), events map and chart event markers (from the economic calendar), weekly/monthly review, analytics insight, edge builder (rules saved per strategy, tested against live conditions), Test my edge, economics results (from monthly candles), markets list (real high/low; no simulated bid/ask/spread).

## Fixes
- Cross-pair P&L/risk was valued as if the quote currency were USD (EUR/JPY etc. off by ~150x); fixed in app and backend.
- Journal stats showed NaN with no trades and a hardcoded −3.2% drawdown.
- Events map failed to load on web (MapLibre worker missing from the build).
- Trade entry crashed/NaN with no live price; trade IDs could collide; session/timeframe were always "London"/"15m".
- Markets screen subscribed to more symbols than the socket allows.
- Cooling-off mode, plan switching and "Version history" were non-functional; cooling-off now works, the others are honest.
- Calendar/news are fetched once and shared across screens.
- Release builds can no longer run in offline demo mode.
- Journal had no way to log a trade once it had trades in it (the only Add trade button was in the empty state); it now has a permanent Add trade button.
- Search lists your own markets first, then symbols that start with what you typed.
- Exported journals no longer say the values are simulated.
- Docker: `.dockerignore`, healthcheck, non-root user, restart policy.
