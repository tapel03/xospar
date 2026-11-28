# Edgeline

Trading intelligence, journal and AI mentor. React Native (Expo SDK 57), strictly monochrome.

> Understand your market. Follow your edge. Learn from every trade.

## Run

```bash
npm install
npx expo install --fix     # aligns native package versions with your Expo CLI
npx expo start             # press i / a for simulators, or scan with Expo Go
npx expo start --web       # desktop layout: widen the window past 1024px for the sidebar
```

Layouts: ≥1024px shows the persistent sidebar (12 items); below that, a bottom bar (Home, Markets, Journal, AI, More) with the rest under More. Tablet (700–1023px) uses wider multi-column cards with the bottom bar.

## Prototype flow

Splash → Onboarding (5 pages) → Overview → Markets → EUR/USD chart → pick the Rectangle tool, drag a zone → Create alert → Events Map → open an event → Ask mentor → Check trade (8 checks) → Add trade with setup "Fair Value Gap" → edge conflict → Journal → trade detail (valid loss vs bad trade) → Analytics → Alerts center. Turn on Settings → AI settings → Hard rule to see the 10-second cooldown and written override reason.

## Structure

```
App.js                              renders <AppProviders><RootNavigator/></AppProviders>
src/app/                            AppProviders, store (in-memory state), config (API_BASE_URL, WS_URL, flags)
src/navigation/                     stack + shell, sidebar / bottom nav / top bar
src/theme/tokens.js                 greyscale tokens, radius, 8px spacing, motion, mono font
src/components/ui/                  design system (index.js) + Dropdown, FilterBar, ActionMenu
src/components/charts/CandleChart.js  SVG candles, zones, lines, crosshair, magnet, event markers
src/components/sheet/ExportSheet.js
src/components/domain.js            trade rows, insight cards, scenario cards, event rows
src/features/<feature>/             each feature owns its screens, components, hooks and API file
  splash  onboarding  home  markets  trading  alerts  calendar  events  news  chat  strategy  journal  more
src/features/markets/               marketsApi, hooks/useAssetCandles, hooks/useLiveAssets
src/features/news/                  newsApi, hooks/useMarketNews
src/features/chat/                  aiApi (mentor), Composer
src/services/http/                  one client for our backend (base URL, timeout, errors)
src/services/socket/PriceSocket.js  one reconnecting socket to the price gateway
src/hooks/                          useAppState, useDebounce
src/data/assets.js                  asset catalogue (names, categories, decimals); prices come from the backend
```

## Backend

Everything comes from `../backend`: prices, candles, news, mood, calendar, correlations, AI and the user's own journal. The app holds no provider keys and no bundled sample data; set `EXPO_PUBLIC_API_BASE_URL` (see `.env.example`) or leave it empty in development. With no connection the app shows the last data saved on the device, or empty states. In development only, `EXPO_PUBLIC_USE_BACKEND=false` runs the screens with no server.

## Data sources

Live from the backend: prices, candles, news, market mood, the economic calendar (also drives the events map and
event markers on charts), correlations (from real candle returns), economic-outlook results (from monthly candles),
the AI mentor and scenarios, and the user's journal, strategies, alerts and settings. Trade checks, trade reviews,
weekly/monthly reviews and analytics are worked out from the user's own journal and rules.
Not connected yet: broker sync and order sending, in-app subscriptions, and reading attached documents.

## UI refresh — October 2026
The interface has been refreshed to the approved Edgeline direction without removing application features. The shared design system now uses a premium charcoal/black base, larger rounded surfaces, compact pill controls, pastel gradient primary actions, subtle pastel status accents, and updated mobile/desktop navigation styling. The Overview equity card and onboarding selection states were refined to match the approved mockups while retaining the existing trading workflows and data model.

## UI aesthetic update
This build uses the approved premium Edgeline visual direction: charcoal/black canvas, rounded elevated cards, soft pastel glow accents, gradient highlight panels, pill controls, low-contrast borders and compact navigation. No product features were removed for this visual pass.
