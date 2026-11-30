// The year-ahead outlook. Every entry is a SCENARIO written in advance, not a forecast and not something that happened.
// Replace the text with your real outlook (or load it from the backend later). The screens only read this file.

export const OUTLOOK_YEAR = 2027;
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The month shown big first: this month during the outlook year, otherwise January. */
export function featuredMonth(now = new Date()) {
  return now.getFullYear() === OUTLOOK_YEAR ? now.getMonth() : 0;
}
export const isNowMonth = (i, now = new Date()) => now.getFullYear() === OUTLOOK_YEAR && now.getMonth() === i;

// markets: [name, direction ('up' | 'down' | 'volatile' | 'flat'), short reason]
export const OUTLOOK = [
  {
    theme: 'rates', title: 'Rates and fresh starts', tone: 'Mixed',
    summary: 'New-year positioning meets the first central bank meetings. Direction depends on how fast rate cuts are priced.',
    expect: ['Thin early-month liquidity, then sharp moves once big funds return.', 'First rate decisions of the year set the tone for the dollar.'],
    moments: [['rates', 'First central bank meetings', 'Tone on cuts matters more than the decision.'], ['markets', 'Jobs data week', 'Strong data can lift yields and the dollar.']],
    markets: [['USD', 'flat', 'Waits for rate clues'], ['Gold', 'up', 'Softer yields help'], ['Oil', 'flat', 'Demand outlook unclear'], ['Stocks', 'up', 'New-year inflows']],
    gold: { bias: 'Supportive', why: 'If rate cuts stay on the table, lower yields tend to help gold.', plan: 'A month to plan entries around meeting dates rather than chase early-January spikes.', risk: 'A hot inflation print would push yields up and weigh on gold.' },
  },
  {
    theme: 'election', title: 'Politics take the stage', tone: 'Risk-off',
    summary: 'Election campaigns and budget fights add headline risk. Currencies of the countries involved can swing.',
    expect: ['More headline-driven moves and wider spreads around votes.', 'Investors may move into safer assets when polls surprise.'],
    moments: [['election', 'Key votes and campaign events', 'Surprises move local currencies first.'], ['markets', 'Budget debates', 'Spending plans can shift bond yields.']],
    markets: [['USD', 'up', 'Safe-haven demand'], ['Gold', 'up', 'Uncertainty bid'], ['Oil', 'flat', 'Little direct link'], ['Stocks', 'volatile', 'Headline swings']],
    gold: { bias: 'Supportive', why: 'Political uncertainty often brings buyers to gold as a store of value.', plan: 'Could suit adding on dips if it fits your own rules. Keep size smaller around vote days.', risk: 'A calm outcome can fade the safe-haven bid quickly.' },
  },
  {
    theme: 'ai', title: 'AI and tech earnings', tone: 'Risk-on',
    summary: 'Big technology companies report. Strong AI spending can lift indices, while any disappointment hits them hard.',
    expect: ['Index moves are driven by a handful of large tech names.', 'Chip and data-centre news spills into energy and metals demand.'],
    moments: [['ai', 'Major tech earnings', 'Guidance matters more than the quarter.'], ['markets', 'Quarter-end rebalancing', 'Funds adjust positions into month end.']],
    markets: [['USD', 'flat', 'No clear driver'], ['Gold', 'flat', 'Risk appetite caps it'], ['Oil', 'up', 'Power demand story'], ['Stocks', 'up', 'Tech leadership']],
    gold: { bias: 'Neutral', why: 'When stocks lead, gold often moves sideways as money chases growth.', plan: 'Not a month to force gold trades. Wait for a clear level or event.', risk: 'A sharp tech sell-off could flip the month to a safe-haven bid.' },
  },
  {
    theme: 'trade', title: 'Trade and tariffs', tone: 'Risk-off',
    summary: 'Trade talks and possible new tariffs put supply chains and export currencies in focus.',
    expect: ['Currencies tied to exports react first to tariff news.', 'Shipping costs and goods prices become the inflation story.'],
    moments: [['trade', 'Trade talks deadline', 'Extensions calm markets, breakdowns do not.'], ['rates', 'Inflation data', 'Tariffs can feed into prices.']],
    markets: [['USD', 'up', 'Defensive flows'], ['Gold', 'up', 'Trade-war hedge'], ['Oil', 'down', 'Growth worries'], ['Stocks', 'down', 'Margin pressure']],
    gold: { bias: 'Supportive', why: 'Trade tension has often helped gold, but a stronger dollar can cancel it out.', plan: 'Watch the dollar alongside gold. If both rise together, the move is stronger.', risk: 'A trade deal would remove the support quickly.' },
  },
  {
    theme: 'energy', title: 'Oil and energy supply', tone: 'Mixed',
    summary: 'Producer meetings decide how much oil reaches the market. Fuel prices feed straight into inflation hopes.',
    expect: ['Oil can gap on meeting headlines, especially at the open.', 'Oil-linked currencies like CAD follow crude.'],
    moments: [['energy', 'Producer group meeting', 'Output cuts lift crude, increases drop it.'], ['markets', 'Inventory reports', 'Weekly surprises move prices.']],
    markets: [['USD', 'flat', 'Mixed signals'], ['Gold', 'flat', 'Moves with yields'], ['Oil', 'volatile', 'Meeting driven'], ['Stocks', 'flat', 'Energy shares lead']],
    gold: { bias: 'Neutral', why: 'Higher oil can lift inflation worries, which helps gold, but it can also lift yields.', plan: 'Use oil as a clue, not a trigger. Let price confirm before acting.', risk: 'Falling oil would reduce the inflation argument for gold.' },
  },
  {
    theme: 'rates', title: 'Central banks mid-year', tone: 'Mixed',
    summary: 'Several central banks update their rate paths. Summer trading can be thinner, so surprises hit harder.',
    expect: ['Decision days bring fast spikes, then quiet stretches.', 'Updated forecasts matter more than the rate itself.'],
    moments: [['rates', 'Rate decisions and projections', 'Watch the dot plot style forecasts.'], ['markets', 'Half-year end flows', 'Funds close books at month end.']],
    markets: [['USD', 'volatile', 'Decision driven'], ['Gold', 'volatile', 'Sensitive to yields'], ['Oil', 'flat', 'Range bound'], ['Stocks', 'flat', 'Waits for guidance']],
    gold: { bias: 'Neutral', why: 'Gold reacts to what central banks hint about future cuts or hikes.', plan: 'Plan around decision days. Many traders step aside until the press conference ends.', risk: 'A surprise hawkish tone can drop gold in minutes.' },
  },
  {
    theme: 'war', title: 'Geopolitical tension', tone: 'Risk-off',
    summary: 'Regional conflicts and security headlines could rise. Safe havens and oil are the first to react.',
    expect: ['Sudden headline gaps, especially over weekends.', 'Shipping and insurance costs may rise on key routes.'],
    moments: [['war', 'Security summits and flashpoints', 'Escalation lifts oil and gold, calm fades them.'], ['energy', 'Supply route risks', 'Shipping lanes drive crude.']],
    markets: [['USD', 'up', 'Safe-haven demand'], ['Gold', 'up', 'Flight to safety'], ['Oil', 'up', 'Supply fears'], ['Stocks', 'down', 'Risk reduced']],
    gold: { bias: 'Supportive', why: 'Conflict headlines have often pushed money into gold and the dollar.', plan: 'Weekend gaps are a risk. Keep stops sensible and size smaller than usual.', risk: 'De-escalation can reverse the whole move within days.' },
  },
  {
    theme: 'climate', title: 'Weather and harvests', tone: 'Mixed',
    summary: 'Storm season and heat can disrupt crops, ports and power. Commodities react before currencies do.',
    expect: ['Farm and energy prices respond to storm tracks.', 'Insurance and rebuilding costs become the news story.'],
    moments: [['climate', 'Storm season peak', 'Gulf and port disruptions lift energy prices.'], ['markets', 'Crop reports', 'Yield surprises move grain markets.']],
    markets: [['USD', 'flat', 'Little direct link'], ['Gold', 'flat', 'Quiet drift'], ['Oil', 'up', 'Disruption risk'], ['Stocks', 'flat', 'Summer lull']],
    gold: { bias: 'Neutral', why: 'Weather rarely moves gold directly. Quiet summer months often mean smaller ranges.', plan: 'A good month to review your journal and trade less.', risk: 'A major disaster can bring a short safe-haven bid.' },
  },
  {
    theme: 'markets', title: 'Debt and budgets', tone: 'Risk-off',
    summary: 'Governments plan next year spending. Heavy borrowing can push bond yields and worry markets.',
    expect: ['Bond yields lead, stocks and currencies follow.', 'Historically a weaker month for stocks.'],
    moments: [['markets', 'Budget and debt headlines', 'Rising yields can pressure stocks.'], ['rates', 'Central bank meetings', 'Cut or hold decisions steer the dollar.']],
    markets: [['USD', 'up', 'Defensive demand'], ['Gold', 'up', 'Debt worries help'], ['Oil', 'down', 'Demand concerns'], ['Stocks', 'down', 'Seasonal weakness']],
    gold: { bias: 'Supportive', why: 'Concern about government debt has been a long-running argument for holding gold.', plan: 'Could be a month to prepare a buy zone in advance rather than react to a spike.', risk: 'Rising real yields would work against gold.' },
  },
  {
    theme: 'trade', title: 'Supply chains and shipping', tone: 'Mixed',
    summary: 'Companies stock up before the holidays. Ports, freight rates and factory data set the tone.',
    expect: ['Freight and shipping costs get more attention.', 'Factory surveys hint at the year-end growth picture.'],
    moments: [['trade', 'Port and freight updates', 'Delays raise goods prices.'], ['ai', 'Earnings season', 'Company outlooks guide the year-end mood.']],
    markets: [['USD', 'flat', 'No clear driver'], ['Gold', 'flat', 'Range bound'], ['Oil', 'flat', 'Waits for demand'], ['Stocks', 'up', 'Earnings lift']],
    gold: { bias: 'Neutral', why: 'Few big gold drivers this month, so the market can chop sideways.', plan: 'Let your own levels and alerts do the work. Avoid forcing trades in a range.', risk: 'A surprise policy move can end the range.' },
  },
  {
    theme: 'energy', title: 'Winter energy demand', tone: 'Mixed',
    summary: 'Cold weather lifts heating demand. Energy supply and prices become a headline topic again.',
    expect: ['Gas and oil react to temperature forecasts.', 'Energy costs feed into the last inflation reports of the year.'],
    moments: [['energy', 'Winter supply outlook', 'Cold snaps lift gas and oil.'], ['rates', 'Late-year central bank meetings', 'Sets the tone for year end.']],
    markets: [['USD', 'flat', 'Waits for central banks'], ['Gold', 'up', 'Year-end demand'], ['Oil', 'up', 'Heating demand'], ['Stocks', 'up', 'Seasonal strength']],
    gold: { bias: 'Supportive', why: 'Gold has often seen seasonal demand into the end of the year.', plan: 'Could be a month to hold winners with a trailing stop if your rules allow it.', risk: 'A strong dollar after central bank meetings can reverse gains.' },
  },
  {
    theme: 'markets', title: 'Year-end rebalancing', tone: 'Mixed',
    summary: 'Funds book profits and reset portfolios. Liquidity thins into the holidays, so moves can look odd.',
    expect: ['Big moves on low volume, especially in the last week.', 'Many traders reduce risk and review the year.'],
    moments: [['markets', 'Portfolio rebalancing', 'Large funds sell winners and buy laggards.'], ['rates', 'Final rate decisions', 'Last signals before the new year.']],
    markets: [['USD', 'volatile', 'Thin liquidity'], ['Gold', 'flat', 'Book-squaring'], ['Oil', 'flat', 'Holiday lull'], ['Stocks', 'up', 'Year-end rally tendency']],
    gold: { bias: 'Neutral', why: 'Thin holiday markets can create false breakouts in either direction.', plan: 'A good time to cut size, review your journal and set next year\'s rules.', risk: 'Low liquidity makes stops easier to hit.' },
  },
];