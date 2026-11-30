// Filter options and per-event details for the economic calendar.
// Events come from the backend (Forex Factory feed via /v1/calendar).

export const IMPACTS = ['High', 'Medium', 'Low'];
export const EVENT_TYPES = ['Growth', 'Inflation', 'Employment', 'Central Bank', 'Bonds', 'Housing', 'Consumer Surveys', 'Business Surveys', 'Speeches', 'Misc'];
export const CURRENCIES = ['AUD', 'CAD', 'CHF', 'CNY', 'EUR', 'GBP', 'JPY', 'NZD', 'USD', 'ZAR'];
export const VIEWS = ['Today', 'Tomorrow', 'Today+Tomorrow', 'Yesterday', 'This Week'];

export const DEFAULT_FILTER = { impacts: [...IMPACTS], types: [...EVENT_TYPES], ccys: [...CURRENCIES], view: 'This Week' };

// Live events (from the backend) carry their own type, currency and day offset.
export const metaOf = (e) => ({
  type: EVENT_TYPES.includes(e.type) ? e.type : 'Misc',
  ccy: e.ccy || e.tag,
  offset: e.offset !== undefined ? e.offset : 0,
});

const inView = (offset, view) => {
  if (view === 'Today') return offset === 0;
  if (view === 'Tomorrow') return offset === 1;
  if (view === 'Today+Tomorrow') return offset === 0 || offset === 1;
  if (view === 'Yesterday') return offset === -1;
  return offset >= -6 && offset <= 7; // This Week
};

const minutes = (e) => { if (e.ts) return e.ts; const m = /^(\d{1,2}):(\d{2})$/.exec(e.time); return m ? Number(m[1]) * 60 + Number(m[2]) : -1; };

/** Filters the events and puts them in order: today first, then the days ahead, then yesterday. */
export function applyFilter(events, f) {
  const rank = (o) => (o < 0 ? 99 : o);
  return events
    .filter((e) => {
      const m = metaOf(e);
      return f.impacts.includes(e.impact) && f.types.includes(m.type) && f.ccys.includes(m.ccy) && inView(m.offset, f.view);
    })
    .sort((a, b) => rank(metaOf(a).offset) - rank(metaOf(b).offset) || minutes(a) - minutes(b));
}

/** How many filter groups differ from the defaults. */
export function countActive(f) {
  return (f.impacts.length !== IMPACTS.length ? 1 : 0)
    + (f.types.length !== EVENT_TYPES.length ? 1 : 0)
    + (f.ccys.length !== CURRENCIES.length ? 1 : 0)
    + (f.view !== DEFAULT_FILTER.view ? 1 : 0);
}