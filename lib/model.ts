// Token radar model, version radar-3.
//
// Implied value is calibrated from the snapshot itself, not from a fixed
// multiple and never from a protocol's name. Live-token protocols in the
// same snapshot (market cap and TVL both recorded) give the market's own
// price for a dollar of TVL, per category, shrunk toward the global median
// so thin categories cannot dominate. The same function scores every row:
//
//   ratio            = clamp(mcap_usd / tvl_usd, 0, 2) per live protocol
//   categoryMultiple = shrink(median(ratio in category), global median)
//   growthMult       = 1 + clamp(change_7d, -25, 25) / 100 * 0.5
//   maturityMult     = 0.75 + min(age_days, 1095) / 1095 * 0.45
//   breadthMult      = 1 + 0.015 * min(chains - 1, 4)
//   implied          = round(tvl_usd * categoryMultiple * growthMult
//                             * maturityMult * breadthMult)
//
// Why radar-3 tightened radar-2 (checked against this snapshot, as_of
// 2026-11-14, 144 live-token comparables, global median 0.169x):
// - Winsorising ratios at 2x: single live comparables sat at 400x
//   (Prediction Market), 12.2x (Collateral Management) and 3.0x (Chain),
//   and radar-2 let them push whole categories to the 0.80x cap — the
//   top three rows all shared one 0.73x multiple from a single 2.975x
//   Risk Curators comparable. A protocol with $1 of TVL and a $400
//   market cap is not a comparable; its ratio is capped at 2x first.
// - Stronger shrink (prior 4 -> 6) and a lower cap (0.80 -> 0.70):
//   with n = 1 live comparable the category median now only gets
//   weight 1/7, so thin categories sit near the global median instead
//   of near one outlier. Categories with fewer than 3 live comparables
//   are flagged in the dashboard's method tab.
// - Growth clamped to -25%..+25% at 0.5 weight: 95% of pre-token
//   protocols moved -16.6%..+8.3% in 7 days, while one moved +4448%,
//   which radar-2 rewarded with a +48% boost. A week's TVL swing is
//   mostly noise; it should not decide the ranking.
// - Maturity floor 0.70 -> 0.75, range 0.50 -> 0.45: a new protocol
//   is not worth 30% less than a three-year-old one for age alone.
// - Breadth 0.02 -> 0.015 per chain, max 5 -> 4: 172 of 614 pre-token
//   protocols already span 4+ chains, so the old step paid almost
//   everyone the full bonus.
//
// Age is days from listed_at to the snapshot's as_of date; unknown age
// counts as 365 days. A protocol records no token, never "has none": the
// snapshot is DefiLlama's record, not proof.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  breadth_per_chain: number;
  breadth_max: number;
  multiple_floor: number;
  multiple_cap: number;
  shrink_prior: number;
  /** Live mcap/TVL ratios above this are capped before the median. */
  ratio_cap: number;
  /** Categories with fewer live comparables than this are flagged thin. */
  thin_category_min: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.5,
  growth_floor: -25,
  growth_cap: 25,
  maturity_floor: 0.75,
  maturity_range: 0.45,
  maturity_days: 1095,
  unknown_age_days: 365,
  breadth_per_chain: 0.015,
  breadth_max: 4,
  multiple_floor: 0.08,
  multiple_cap: 0.7,
  shrink_prior: 6,
  ratio_cap: 2,
  thin_category_min: 3,
};

export const MODEL_VERSION = 'radar-3';

export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    category_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    breadth_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  category_multiple: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  breadth_multiplier: number;
  watchlist: boolean;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  global_multiple: number;
  category_multiples: Record<string, number>;
  /** Per-category calibration: live comparables, winsorised median, multiple. */
  category_stats: Record<string, CategoryStat>;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const n = s.length;
  if (n === 0) return NaN;
  return n % 2 === 1 ? s[(n - 1) / 2]! : (s[n / 2 - 1]! + s[n / 2]!) / 2;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

export interface CategoryStat {
  /** Live-token comparables in this category. */
  live_n: number;
  /** Median mcap/TVL after winsorising each ratio to [0, ratio_cap]. */
  median_ratio: number;
  /** Final multiple after shrinking toward the global median and clamping. */
  multiple: number;
  /** True when fewer than thin_category_min comparables back this multiple. */
  thin: boolean;
}

/** Category multiples calibrated from the snapshot's live-token protocols.
 * Each live ratio is winsorised to [0, ratio_cap] before the median, so
 * one protocol with a tiny TVL and a large market cap cannot set its
 * whole category's multiple; the category median is then shrunk toward
 * the global median with weight n / (n + shrink_prior). */
export function categoryMultiples(
  protocols: SnapshotProtocol[],
  model: ModelConstants = MODEL,
): { global: number; byCategory: Map<string, number>; stats: Map<string, CategoryStat> } {
  const live = protocols.filter((p) => p.mcap_usd !== null && p.tvl_usd > 0);
  const ratio = (p: SnapshotProtocol): number =>
    clamp(p.mcap_usd! / p.tvl_usd, 0, model.ratio_cap);
  const global = median(live.map(ratio));
  const byCat = new Map<string, number[]>();
  for (const p of live) {
    const key = p.category ?? 'Uncategorized';
    const arr = byCat.get(key) ?? [];
    arr.push(ratio(p));
    byCat.set(key, arr);
  }
  const out = new Map<string, number>();
  const stats = new Map<string, CategoryStat>();
  for (const [cat, ratios] of byCat) {
    const med = median(ratios);
    const w = ratios.length / (ratios.length + model.shrink_prior);
    const m = w * med + (1 - w) * global;
    const multiple = clamp(m, model.multiple_floor, model.multiple_cap);
    out.set(cat, multiple);
    stats.set(cat, {
      live_n: ratios.length,
      median_ratio: Math.round(med * 1e4) / 1e4,
      multiple: Math.round(multiple * 1e4) / 1e4,
      thin: ratios.length < model.thin_category_min,
    });
  }
  return { global, byCategory: out, stats };
}

export function multipleFor(
  p: SnapshotProtocol,
  multiples: { global: number; byCategory: Map<string, number> },
  model: ModelConstants = MODEL,
): number {
  const cat = multiples.byCategory.get(p.category ?? 'Uncategorized');
  const m = cat ?? multiples.global;
  return clamp(m, model.multiple_floor, model.multiple_cap);
}

export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  multiples: { global: number; byCategory: Map<string, number> },
  model: ModelConstants = MODEL,
): { implied: number; multiple: number; growthPct: number; growthMult: number; maturityMult: number; breadthMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = clamp(rawGrowth, model.growth_floor, model.growth_cap);
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult =
    model.maturity_floor +
    (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const breadthMult = 1 + model.breadth_per_chain * Math.min(Math.max(protocol.chains.length - 1, 0), model.breadth_max);
  const multiple = multipleFor(protocol, multiples, model);
  const implied = Math.max(1, Math.round(protocol.tvl_usd * multiple * growthMult * maturityMult * breadthMult));
  return { implied, multiple, growthPct, growthMult, maturityMult, breadthMult, age };
}

const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

const NO_TOKEN_LAUNCH = new Set(['Bridge', 'Canonical Bridge', 'Cross Chain Bridge']);
const WRAPPED_OR_STAKED = /\b(wrapped|staked|staking)\b/i;

/** A bridge's token, if one ever existed, would be its chain's, not the
 * bridge's; the watchlist rule leaves bridges out for the same reason, so
 * the board does not rank them either. A name carrying a whole word
 * wrapped, staked or staking is a wrapped or staked product of a token
 * that already trades, not a protocol waiting to launch one. */
export function isRankable(p: SnapshotProtocol): boolean {
  return (
    isPreToken(p) &&
    p.category !== 'CEX' &&
    (p.category === null || !NO_TOKEN_LAUNCH.has(p.category)) &&
    !WRAPPED_OR_STAKED.test(p.name) &&
    !VERSIONED.test(p.name)
  );
}

function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

interface CategoryPlan {
  primary: string;
  secondary: string;
}

/** Category-specific actions. Placeholders: {N} name, {C} chain, {K} capital. */
function planFor(p: SnapshotProtocol): CategoryPlan {
  const c = (p.category ?? '').toLowerCase();
  const lend = {
    primary: 'Supply ${K} of USDC to {N} on {C} as collateral and borrow a small amount against it so both sides of the position are active.',
    secondary: 'Repay part of the borrow and re-supply the freed collateral, keeping the health factor above the level the app shows.',
  };
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral') || c.includes('uncollateralized'))
    return lend;
  if (c.includes('dex'))
    return {
      primary: 'Provide ${K} of liquidity to {N} main pool on {C} in a narrow range and collect the trading fees it earns.',
      secondary: 'Swap a small amount through {N} on {C} each week so the wallet shows trading activity as well as liquidity.',
    };
  if (c.includes('liquid staking') || c.includes('liquid restaking') || c.includes('restak') || c.includes('staking'))
    return {
      primary: 'Stake ${K} of the chain staking asset through {N} on {C} and keep the liquid receipt token in the same wallet.',
      secondary: 'Use the receipt token once in a lending or liquidity pool on {C} so the position earns a second yield stream.',
    };
  if (c.includes('bridge') || c.includes('canonical'))
    return {
      primary: 'Bridge ${K} of USDC into {C} through {N} and deploy the bridged funds in one app on the destination chain.',
      secondary: 'Bridge a smaller amount back through {N} the following week so the wallet shows use in both directions.',
    };
  if (c.includes('yield') || c.includes('farm') || c.includes('leveraged'))
    return {
      primary: 'Deposit ${K} of USDC into {N} yield vault on {C} and let the strategy compound for the full hold.',
      secondary: 'Harvest the vault rewards once a week and redeposit them into the same vault instead of selling them.',
    };
  if (c.includes('risk curator') || c.includes('allocator') || c.includes('curator'))
    return {
      primary: 'Deposit ${K} into a {N} curated vault on {C} and hold the vault shares for the full qualifying period.',
      secondary: 'Move a quarter of the position into a second {N} vault on {C} so the wallet touches two of its strategies.',
    };
  if (c.includes('rwa'))
    return {
      primary: 'Mint ${K} of the yield-bearing asset {N} issues on {C} and hold it in the farming wallet.',
      secondary: 'Use the minted asset as collateral in one lending market on {C} and keep the loan small enough to stay safe.',
    };
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('basis'))
    return {
      primary: 'Deposit ${K} of USDC as margin on {N} and open one small hedged position on {C}, sized so a bad week cannot liquidate it.',
      secondary: 'Close the hedge and reopen it once a week, keeping the margin balance topped up from the same wallet.',
    };
  if (c.includes('prediction'))
    return {
      primary: 'Fund {N} with ${K} on {C} and take one small position in a market that settles after the hold period.',
      secondary: 'Place a second, opposite-sized position in a later market so the wallet shows repeated participation.',
    };
  if (c === 'chain' || c.includes('chain'))
    return {
      primary: 'Bridge ${K} of USDC to the {N} chain and use it in two of the chain native apps within the same week.',
      secondary: 'Stake a small amount of the chain gas token through a native validator and keep the delegation for the full hold.',
    };
  if (c.includes('liquidity manager'))
    return {
      primary: 'Deposit ${K} into a {N} managed liquidity position on {C} and let it rebalance for the full hold.',
      secondary: 'Withdraw and redeposit a quarter of the position once so the wallet shows an active rebalance cycle.',
    };
  if (c.includes('stable'))
    return {
      primary: 'Mint or deposit ${K} of the stable asset through {N} on {C} and hold it in the farming wallet.',
      secondary: 'Swap half of it into a second stable asset through {N} once a week to show repeated use.',
    };
  if (c.includes('insurance'))
    return {
      primary: 'Buy ${K} of cover from {N} on {C} for a position you already hold, and keep the policy for the full hold.',
      secondary: 'Renew or extend the cover once before it lapses so the wallet shows a second purchase.',
    };
  if (c.includes('payment') || c.includes('card'))
    return {
      primary: 'Top up ${K} through {N} on {C} and make one real payment with it each week for the full hold.',
      secondary: 'Settle a second payment in a different asset through {N} so the wallet shows more than one rail.',
    };
  if (c.includes('index'))
    return {
      primary: 'Buy ${K} of the {N} index token on {C} and hold it for the full qualifying period.',
      secondary: 'Rebalance into the index once a week with a small top-up instead of selling the whole position.',
    };
  if (c.includes('btc'))
    return {
      primary: 'Deposit ${K} of BTC-backed collateral through {N} on {C} and keep the position open for the full hold.',
      secondary: 'Use the receipt token once in a lending pool on {C} so the position earns yield on top of the deposit.',
    };
  if (c.includes('cedefi') || c.includes('otc'))
    return {
      primary: 'Place ${K} with {N} on {C} through its quoted trade and hold the resulting position for the full hold.',
      secondary: 'Execute one smaller follow-up trade through {N} the next week to keep the account active.',
    };
  if (c.includes('governance'))
    return {
      primary: 'Lock ${K} in {N} governance on {C} and vote on every proposal that opens during the hold.',
      secondary: 'Delegate a small part of the locked position to a second voter so the wallet shows two governance actions.',
    };
  return {
    primary: 'Deposit ${K} of USDC into {N} on {C} and keep the position open for the full hold.',
    secondary: 'Use the deposited position once in a second feature of {N} on {C}, such as a swap, a vote or a claim.',
  };
}

function fill(template: string, p: SnapshotProtocol, capital: number, chain: string): string {
  return template.replaceAll('{N}', p.name).replaceAll('{C}', chain).replaceAll('${K}', `$${capital}`);
}

export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The weekly action that keeps a wallet looking active, per category. */
function weeklyFor(p: SnapshotProtocol, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral'))
    return `Top up or repay a small part of the ${p.name} borrow on ${chain} once a week so the health factor moves and the wallet is not a one-off deposit.`;
  if (c.includes('dex'))
    return `Swap a small amount through ${p.name} on ${chain} once a week, alternating the direction, so the wallet shows trading activity as well as liquidity.`;
  if (c.includes('staking') || c.includes('restak'))
    return `Claim the staking rewards from ${p.name} on ${chain} once a week and redeposit them instead of letting them sit unclaimed.`;
  if (c.includes('bridge'))
    return `Bridge a small amount through ${p.name} once a week, alternating direction, so the wallet shows use in both directions.`;
  if (c.includes('yield') || c.includes('farm') || c.includes('vault') || c.includes('curator'))
    return `Harvest the ${p.name} vault rewards on ${chain} once a week and redeposit them into the same vault instead of selling them.`;
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('basis'))
    return `Close and reopen the small hedged position on ${p.name} once a week, topping the margin up from the same wallet.`;
  if (c.includes('prediction'))
    return `Take one small position in a new ${p.name} market on ${chain} each week so the wallet shows repeated participation.`;
  if (c.includes('rwa'))
    return `Check the ${p.name} asset's yield accrual on ${chain} once a week and record the balance in the farm log.`;
  if (c.includes('governance'))
    return `Vote on every ${p.name} proposal that opens during the week, even a small one, so the wallet shows governance activity.`;
  if (c.includes('payment') || c.includes('card'))
    return `Make one real payment through ${p.name} on ${chain} each week, in a different asset each time if the app allows it.`;
  return `Do one qualifying action on ${p.name} each week, such as a deposit, a swap, a vote or a claim, so the wallet stays active in every snapshot window.`;
}

/** The risk that actually bites for this category — and the guardrail. */
function riskFor(p: SnapshotProtocol, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral'))
    return `Watch the health factor on ${chain}: a sharp price drop can liquidate the borrow, so keep the loan well below the limit the app shows.`;
  if (c.includes('dex'))
    return `A narrow liquidity range earns more fees but goes out of range and stops earning when the price moves, so check the range every week.`;
  if (c.includes('staking') || c.includes('restak'))
    return `The receipt token can trade below the staked asset if the queue is long, so do not count on exiting at full value on short notice.`;
  if (c.includes('bridge'))
    return `Bridged funds can be stuck for hours if the destination chain congests, so never bridge money you need back the same day.`;
  if (c.includes('yield') || c.includes('farm') || c.includes('vault') || c.includes('curator') || c.includes('leveraged'))
    return `The vault strategy can lose money when its underlying moves against it, and leveraged positions amplify that, so size the deposit as money you can leave alone.`;
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('basis'))
    return `A hedged position still pays funding while it is open, so a flat market slowly drains the margin; close it if funding stays negative.`;
  if (c.includes('prediction'))
    return `A prediction position can go to zero if the market resolves against it, so keep each position small and never chase a loss.`;
  if (c.includes('rwa'))
    return `The yield-bearing asset depends on its off-chain issuer, so read who holds the underlying and what happens if they default.`;
  if (c.includes('stable'))
    return `A stable asset can depeg, so do not hold the whole farm in one issuer's token.`;
  if (c.includes('insurance'))
    return `Cover only pays if the claim is accepted, so read the exclusions before buying, not after a loss.`;
  if (c.includes('chain'))
    return `A new chain's apps can halt or upgrade without notice, so keep the position small until the chain has run a full cycle.`;
  return `Smart contracts can fail, so keep the farming wallet separate from your main funds and never deposit more than you can lose.`;
}

function trendText(p: SnapshotProtocol): string {
  if (p.change_7d === null) return 'its 7-day TVL change is not recorded';
  const v = p.change_7d;
  if (v > 5) return `TVL rose ${v.toFixed(1)}% in the last 7 days`;
  if (v < -5) return `TVL fell ${Math.abs(v).toFixed(1)}% in the last 7 days, so the position may be shrinking`;
  return `TVL moved ${v.toFixed(1)}% in the last 7 days`;
}

/** Six-step farm plan, derived from the protocol's category, chains, TVL, age and 7-day trend. */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const plan = planFor(p);
  const gas = capital >= 150 ? 8 : 4;
  return [
    {
      text: `Open a fresh wallet that holds only the funds you plan to farm, fund it with gas money on ${chain}, and keep its seed phrase offline.`,
      cost: 'about $3 of gas for the first transaction',
      time: '5 minutes',
    },
    { text: fill(plan.primary, p, capital, chain), cost: `$${capital} of capital and about $${gas} of gas`, time: '15 minutes to set up' },
    { text: fill(plan.secondary, p, capital, chain), cost: `about $${gas} of gas`, time: '10 minutes' },
    {
      text: weeklyFor(p, chain),
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days — ${trendText(p)} — then open ${p.name}'s own points or rewards page and check the balance before you move anything. ${riskFor(p, chain)}`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Write the wallet, the dates and every transaction hash in a farm log, and plan the exit: unwind in two steps on ${chain} so you do not pay the full spread at once.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The board: every watchlist protocol, plus every other rankable pre-token protocol. */
export function buildBoard(
  snapshot: Snapshot,
  model: ModelConstants = MODEL,
): { board: BoardRow[]; multiples: { global: number; byCategory: Map<string, number> } } {
  const multiples = categoryMultiples(snapshot.protocols, model);
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }
  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, multiples, model);
    return { p, ...v };
  });
  scored.sort(
    (a, b) =>
      b.implied - a.implied ||
      b.p.tvl_usd - a.p.tvl_usd ||
      (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0),
  );
  const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
  const board: BoardRow[] = scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      category_multiple: round4(s.multiple),
      growth_pct: round4(s.growthPct),
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      breadth_multiplier: round4(s.breadthMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
  return { board, multiples };
}

export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, 24)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

function radarRow(row: BoardRow, watchlist: Set<string>): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    category_multiple: row.model.category_multiple,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    breadth_multiplier: row.model.breadth_multiplier,
    watchlist: watchlist.has(row.slug),
  };
}

export function buildRadar(
  snapshot: Snapshot,
  model: ModelConstants = MODEL,
): { board: BoardRow[]; radar: RadarData } {
  const { board, multiples } = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const watch = new Set(snapshot.watchlist);
  const early = board.filter((r) => !watch.has(r.slug)).length;
  const catMult: Record<string, number> = {};
  for (const [k, v] of [...multiples.byCategory.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    catMult[k] = Math.round(v * 1e4) / 1e4;
  }
  const catStats: Record<string, CategoryStat> = {};
  for (const [k, v] of [...multiples.stats.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    catStats[k] = v;
  }
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    global_multiple: Math.round(multiples.global * 1e4) / 1e4,
    category_multiples: catMult,
    category_stats: catStats,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map((r) => radarRow(r, watch)),
    live,
  };
  return { board, radar };
}

/** The dashboard's data file: one assignment, deterministic, no timestamps. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR = ${JSON.stringify(radar)};\n`;
}

export function parseSnapshot(text: string): Snapshot {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot is not JSON');
  }
  if (typeof data !== 'object' || data === null) throw new SnapshotError('snapshot is not an object');
  const s = data as Record<string, unknown>;
  if (!Array.isArray(s.protocols) || !Array.isArray(s.watchlist)) {
    throw new SnapshotError('snapshot holds no protocols or watchlist');
  }
  return data as Snapshot;
}

/** The gate's shape, checked before anything is written. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `board holds ${board.length} rows, not 100 to 4000`;
  const seen = new Set<string>();
  let prev = Number.POSITIVE_INFINITY;
  for (let i = 0; i < board.length; i++) {
    const r = board[i]!;
    if (r.rank !== i + 1) return `row ${i} has rank ${r.rank}, not ${i + 1}`;
    if (seen.has(r.slug)) return `slug ${r.slug} appears twice`;
    seen.add(r.slug);
    if (!Number.isInteger(r.implied_value_usd) || r.implied_value_usd < 1 || r.implied_value_usd > 100_000_000_000_000)
      return `row ${r.slug} has an implied value outside 1 to 100000000000000`;
    if (r.implied_value_usd > prev) return `implied value rises at rank ${r.rank}`;
    prev = r.implied_value_usd;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `row ${r.slug} holds ${r.farm_steps.length} farm steps`;
    for (const step of r.farm_steps) {
      const t = step.trim();
      if (t.length < 20 || t.length > 600) return `row ${r.slug} holds a farm step of ${t.length} characters`;
    }
  }
  for (const slug of snapshot.watchlist) {
    if (!seen.has(slug)) return `watchlist slug ${slug} is missing from the board`;
  }
  return null;
}
