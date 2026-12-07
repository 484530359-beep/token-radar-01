/* Token Radar dashboard (model radar-3). Renders window.RADAR, the sealed
   snapshot's board, with no network: search, category and chain filters,
   watchlist-only view, six sorts (column headings are clickable too), a
   detail view per protocol with its value breakdown and farm plan, a
   live-token comparison, and the method with per-category calibration.
   The farm plan shown here is generated from the same rules as the
   board's farm_steps (same category plans, weekly actions and risks),
   so the detail view always matches the submitted board. */
(function () {
  var D = window.RADAR;
  if (!D) { document.getElementById('lede').textContent = 'No radar data loaded.'; return; }
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var money = function (n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n);
  };
  var moneyFull = function (n) { return '$' + Math.round(n).toLocaleString('en-US'); };
  var pct = function (v) { return v == null ? '—' : (v > 0 ? '+' : '') + v.toFixed(2) + '%'; };
  var cls = function (v) { return v == null ? '' : v >= 0 ? 'pos' : 'neg'; };

  $('lede').textContent = D.board_size + ' pre-token protocols ranked by implied value · ' +
    D.watchlist_size + ' on the watchlist · snapshot ' + D.as_of + ' · ' +
    D.live_size + ' live tokens shown for comparison.';
  $('foot').textContent = 'Source: ' + D.source + ' · floor $' + (D.floor_usd / 1e6) + 'M · model ' +
    D.model_version + ' · global live-token multiple ' + D.global_multiple.toFixed(3) +
    '× market cap per TVL dollar. Implied values are this radar\u2019s claim, not a promise.';

  /* ---- filters ---- */
  var cats = [], chains = [];
  D.rows.forEach(function (r) {
    if (r.category && cats.indexOf(r.category) < 0) cats.push(r.category);
    r.chains.forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); });
  });
  cats.sort(); chains.sort();
  cats.forEach(function (c) { var o = document.createElement('option'); o.value = c; o.textContent = c; $('cat').appendChild(o); });
  chains.forEach(function (c) { var o = document.createElement('option'); o.value = c; o.textContent = c; $('chain').appendChild(o); });

  function hashState() {
    var h = {};
    (location.hash || '').slice(1).split('&').forEach(function (p) {
      var kv = p.split('='); if (kv[0]) h[kv[0]] = decodeURIComponent(kv[1] || '');
    });
    return h;
  }
  var H = hashState();
  if (H.q) $('q').value = H.q;
  if (H.cat) $('cat').value = H.cat;
  if (H.chain) $('chain').value = H.chain;
  if (H.watch === '1') $('watch').checked = true;
  if (H.sort) $('sort').value = H.sort;

  function filtered() {
    var q = $('q').value.trim().toLowerCase(), cat = $('cat').value, ch = $('chain').value,
      watch = $('watch').checked, min = +$('minTvl').value, sort = $('sort').value;
    var rows = D.rows.filter(function (r) {
      if (watch && !r.watchlist) return false;
      if (cat && r.category !== cat) return false;
      if (ch && r.chains.indexOf(ch) < 0) return false;
      if (r.tvl_usd < min) return false;
      if (q && (r.name + ' ' + r.slug).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var by = {
      implied: function (a, b) { return b.implied_value_usd - a.implied_value_usd; },
      tvl: function (a, b) { return b.tvl_usd - a.tvl_usd; },
      growth: function (a, b) { return (b.change_7d || 0) - (a.change_7d || 0); },
      age: function (a, b) { return (b.age_days || 0) - (a.age_days || 0); },
      name: function (a, b) { return a.name < b.name ? -1 : 1; },
      multiple: function (a, b) { return b.category_multiple - a.category_multiple || b.implied_value_usd - a.implied_value_usd; },
      rank: function (a, b) { return a.rank - b.rank; },
      category: function (a, b) { return (a.category || '') < (b.category || '') ? -1 : 1; },
    }[sort] || by.implied;
    rows.sort(by);
    return rows;
  }

  var selected = null;
  var shown = 50;
  function render() {
    var rows = filtered();
    var total = rows.length;
    var page = rows.slice(0, shown);
    $('count').textContent = page.length + ' of ' + total + ' matching protocols shown · ' +
      rows.filter(function (r) { return r.watchlist; }).length + ' from the watchlist · sorted by ' + $('sort').selectedOptions[0].textContent;
    $('more').style.display = total > shown ? '' : 'none';
    $('more').textContent = 'Show more (' + (total - shown) + ' left)';
    var html = '';
    page.forEach(function (r) {
      html += '<tr data-slug="' + esc(r.slug) + '"' + (selected === r.slug ? ' class="sel"' : '') + '>' +
        '<td>' + r.rank + '</td>' +
        '<td><strong>' + esc(r.name) + '</strong><br><span style="color:var(--muted)">' + esc(r.slug) + '</span> ' +
        (r.watchlist ? '<span class="pill watch">watchlist</span>' : '') + '</td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td>' + r.chains.slice(0, 3).map(function (c) { return '<span class="pill">' + esc(c) + '</span>'; }).join('') +
        (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num ' + cls(r.change_7d) + '">' + pct(r.change_7d) + '</td>' +
        '<td class="num">' + r.category_multiple.toFixed(3) + '×</td>' +
        '<td class="num"><strong>' + money(r.implied_value_usd) + '</strong></td>' +
        '<td><button type="button" data-detail="' + esc(r.slug) + '">Details</button></td></tr>';
    });
    $('rows').innerHTML = html || '<tr><td colspan="9">No protocols match these filters.</td></tr>';
    document.querySelectorAll('#board thead th[data-sort]').forEach(function (th) {
      th.classList.toggle('sorted', th.getAttribute('data-sort') === $('sort').value);
    });
  }
  function resetFilters() {
    $('q').value = ''; $('cat').value = ''; $('chain').value = '';
    $('minTvl').value = '0'; $('watch').checked = false; $('sort').value = 'implied';
    shown = 50; selected = null; $('detail').innerHTML = '<p class="empty">Select a protocol on the board to see its value breakdown and farm plan.</p>';
    try { history.replaceState(null, '', location.pathname); } catch (err) { /* hash stays */ }
    render();
  }

  /* ---- farm plan, generated in the page from the protocol's own record.
     These rules mirror lib/model.ts exactly (same category plans, weekly
     actions and risks), so the detail view matches the board's farm_steps. ---- */
  function capitalFor(r) { return r.tvl_usd >= 5e9 ? 250 : r.tvl_usd >= 1e9 ? 150 : r.tvl_usd >= 1e8 ? 100 : 50; }
  function holdFor(r) { return r.age_days == null ? 45 : r.age_days < 180 ? 60 : r.age_days < 365 ? 45 : 30; }
  function planFor(r) {
    var c = (r.category || '').toLowerCase(), n = r.name, ch = r.chains[0] || 'its main chain', k = capitalFor(r);
    var P = {
      lend: ['Supply $' + k + ' of USDC to ' + n + ' on ' + ch + ' as collateral and borrow a small amount against it so both sides are active.',
        'Repay part of the borrow and re-supply the freed collateral, keeping the health factor above the level the app shows.'],
      dex: ['Provide $' + k + ' of liquidity to ' + n + ' main pool on ' + ch + ' in a narrow range and collect the trading fees it earns.',
        'Swap a small amount through ' + n + ' on ' + ch + ' each week so the wallet shows trading activity as well as liquidity.'],
      stake: ['Stake $' + k + ' of the chain staking asset through ' + n + ' on ' + ch + ' and keep the liquid receipt token in the same wallet.',
        'Use the receipt token once in a lending or liquidity pool on ' + ch + ' so the position earns a second yield stream.'],
      bridge: ['Bridge $' + k + ' of USDC into ' + ch + ' through ' + n + ' and deploy the bridged funds in one app on the destination chain.',
        'Bridge a smaller amount back through ' + n + ' the following week so the wallet shows use in both directions.'],
      yield: ['Deposit $' + k + ' of USDC into the ' + n + ' yield vault on ' + ch + ' and let the strategy compound for the full hold.',
        'Harvest the vault rewards once a week and redeposit them into the same vault instead of selling them.'],
      vault: ['Deposit $' + k + ' into a ' + n + ' curated vault on ' + ch + ' and hold the vault shares for the full qualifying period.',
        'Move a quarter of the position into a second ' + n + ' vault on ' + ch + ' so the wallet touches two of its strategies.'],
      rwa: ['Mint $' + k + ' of the yield-bearing asset ' + n + ' issues on ' + ch + ' and hold it in the farming wallet.',
        'Use the minted asset as collateral in one lending market on ' + ch + ' and keep the loan small enough to stay safe.'],
      deriv: ['Deposit $' + k + ' of USDC as margin on ' + n + ' and open one small hedged position on ' + ch + ', sized so a bad week cannot liquidate it.',
        'Close the hedge and reopen it once a week, keeping the margin balance topped up from the same wallet.'],
      predict: ['Fund ' + n + ' with $' + k + ' on ' + ch + ' and take one small position in a market that settles after the hold period.',
        'Place a second, opposite-sized position in a later market so the wallet shows repeated participation.'],
      govern: ['Lock $' + k + ' in ' + n + ' governance on ' + ch + ' and vote on every proposal that opens during the hold.',
        'Delegate a small part of the locked position to a second voter so the wallet shows two governance actions.'],
      insure: ['Buy $' + k + ' of cover from ' + n + ' on ' + ch + ' for a position you already hold, and keep the policy for the full hold.',
        'Renew or extend the cover once before it lapses so the wallet shows a second purchase.'],
      pay: ['Top up $' + k + ' through ' + n + ' on ' + ch + ' and make one real payment with it each week for the full hold.',
        'Settle a second payment in a different asset through ' + n + ' so the wallet shows more than one rail.'],
      index: ['Buy $' + k + ' of the ' + n + ' index token on ' + ch + ' and hold it for the full qualifying period.',
        'Rebalance into the index once a week with a small top-up instead of selling the whole position.'],
      btc: ['Deposit $' + k + ' of BTC-backed collateral through ' + n + ' on ' + ch + ' and keep the position open for the full hold.',
        'Use the receipt token once in a lending pool on ' + ch + ' so the position earns yield on top of the deposit.'],
      chain: ['Bridge $' + k + ' of USDC to the ' + n + ' chain and use it in two of the chain native apps within the same week.',
        'Stake a small amount of the chain gas token through a native validator and keep the delegation for the full hold.'],
      stable: ['Mint or deposit $' + k + ' of the stable asset through ' + n + ' on ' + ch + ' and hold it in the farming wallet.',
        'Swap half of it into a second stable asset through ' + n + ' once a week to show repeated use.'],
      other: ['Deposit $' + k + ' of USDC into ' + n + ' on ' + ch + ' and keep the position open for the full hold.',
        'Use the deposited position once in a second feature of ' + n + ' on ' + ch + ', such as a swap, a vote or a claim.'],
    };
    if (/lend|cdp|collateral|uncollateralized/.test(c)) return P.lend;
    if (/dex/.test(c)) return P.dex;
    if (/stak|restak/.test(c)) return P.stake;
    if (/bridge|canonical/.test(c)) return P.bridge;
    if (/yield|farm|leveraged/.test(c)) return P.yield;
    if (/curator|allocator/.test(c)) return P.vault;
    if (/rwa/.test(c)) return P.rwa;
    if (/deriv|perpetual|basis/.test(c)) return P.deriv;
    if (/prediction/.test(c)) return P.predict;
    if (/governance/.test(c)) return P.govern;
    if (/insurance/.test(c)) return P.insure;
    if (/payment|card/.test(c)) return P.pay;
    if (/index/.test(c)) return P.index;
    if (/btc/.test(c)) return P.btc;
    if (/^chain|chain/.test(c)) return P.chain;
    if (/stable/.test(c)) return P.stable;
    return P.other;
  }
  function weeklyFor(r, ch) {
    var c = (r.category || '').toLowerCase(), n = r.name;
    if (/lend|cdp|collateral/.test(c)) return 'Top up or repay a small part of the ' + n + ' borrow on ' + ch + ' once a week so the health factor moves and the wallet is not a one-off deposit.';
    if (/dex/.test(c)) return 'Swap a small amount through ' + n + ' on ' + ch + ' once a week, alternating the direction, so the wallet shows trading activity as well as liquidity.';
    if (/stak|restak/.test(c)) return 'Claim the staking rewards from ' + n + ' on ' + ch + ' once a week and redeposit them instead of letting them sit unclaimed.';
    if (/bridge/.test(c)) return 'Bridge a small amount through ' + n + ' once a week, alternating direction, so the wallet shows use in both directions.';
    if (/yield|farm|vault|curator/.test(c)) return 'Harvest the ' + n + ' vault rewards on ' + ch + ' once a week and redeposit them into the same vault instead of selling them.';
    if (/deriv|perpetual|basis/.test(c)) return 'Close and reopen the small hedged position on ' + n + ' once a week, topping the margin up from the same wallet.';
    if (/prediction/.test(c)) return 'Take one small position in a new ' + n + ' market on ' + ch + ' each week so the wallet shows repeated participation.';
    if (/rwa/.test(c)) return 'Check the ' + n + ' asset\u2019s yield accrual on ' + ch + ' once a week and record the balance in the farm log.';
    if (/governance/.test(c)) return 'Vote on every ' + n + ' proposal that opens during the week, even a small one, so the wallet shows governance activity.';
    if (/payment|card/.test(c)) return 'Make one real payment through ' + n + ' on ' + ch + ' each week, in a different asset each time if the app allows it.';
    return 'Do one qualifying action on ' + n + ' each week, such as a deposit, a swap, a vote or a claim, so the wallet stays active in every snapshot window.';
  }
  function riskFor(r, ch) {
    var c = (r.category || '').toLowerCase();
    if (/lend|cdp|collateral/.test(c)) return 'Watch the health factor on ' + ch + ': a sharp price drop can liquidate the borrow, so keep the loan well below the limit the app shows.';
    if (/dex/.test(c)) return 'A narrow liquidity range earns more fees but goes out of range and stops earning when the price moves, so check the range every week.';
    if (/stak|restak/.test(c)) return 'The receipt token can trade below the staked asset if the queue is long, so do not count on exiting at full value on short notice.';
    if (/bridge/.test(c)) return 'Bridged funds can be stuck for hours if the destination chain congests, so never bridge money you need back the same day.';
    if (/yield|farm|vault|curator|leveraged/.test(c)) return 'The vault strategy can lose money when its underlying moves against it, and leveraged positions amplify that, so size the deposit as money you can leave alone.';
    if (/deriv|perpetual|basis/.test(c)) return 'A hedged position still pays funding while it is open, so a flat market slowly drains the margin; close it if funding stays negative.';
    if (/prediction/.test(c)) return 'A prediction position can go to zero if the market resolves against it, so keep each position small and never chase a loss.';
    if (/rwa/.test(c)) return 'The yield-bearing asset depends on its off-chain issuer, so read who holds the underlying and what happens if they default.';
    if (/stable/.test(c)) return 'A stable asset can depeg, so do not hold the whole farm in one issuer\u2019s token.';
    if (/insurance/.test(c)) return 'Cover only pays if the claim is accepted, so read the exclusions before buying, not after a loss.';
    if (/chain/.test(c)) return 'A new chain\u2019s apps can halt or upgrade without notice, so keep the position small until the chain has run a full cycle.';
    return 'Smart contracts can fail, so keep the farming wallet separate from your main funds and never deposit more than you can lose.';
  }
  function trendText(r) {
    if (r.change_7d == null) return 'its 7-day TVL change is not recorded';
    var v = r.change_7d;
    if (v > 5) return 'TVL rose ' + v.toFixed(1) + '% in the last 7 days';
    if (v < -5) return 'TVL fell ' + Math.abs(v).toFixed(1) + '% in the last 7 days, so the position may be shrinking';
    return 'TVL moved ' + v.toFixed(1) + '% in the last 7 days';
  }
  function farmSteps(r) {
    var k = capitalFor(r), hold = holdFor(r), ch = r.chains[0] || 'its main chain', gas = k >= 150 ? 8 : 4;
    var pair = planFor(r);
    var steps = [
      ['Open a fresh wallet that holds only the funds you plan to farm, fund it with gas money on ' + ch + ', and keep its seed phrase offline.', 'about $3 of gas for the first transaction', '5 minutes'],
      [pair[0], '$' + k + ' of capital and about $' + gas + ' of gas', '15 minutes to set up'],
      [pair[1], 'about $' + gas + ' of gas', '10 minutes'],
      [weeklyFor(r, ch), 'about $2 of gas a week', '10 minutes a week'],
      ['Hold the position for at least ' + hold + ' days — ' + trendText(r) + ' — then open ' + r.name + '\u2019s own points or rewards page and check the balance before you move anything. ' + riskFor(r, ch), 'the $' + k + ' stays in the position', hold + ' days'],
      ['Write the wallet, the dates and every transaction hash in a farm log, and plan the exit: unwind in two steps on ' + ch + ' so you do not pay the full spread at once.', 'nothing but the log', '5 minutes'],
    ];
    return steps.map(function (s) { return { text: s[0], cost: s[1], time: s[2] }; });
  }

  function showDetail(slug) {
    var r = null;
    D.rows.forEach(function (x) { if (x.slug === slug) r = x; });
    if (!r) return;
    selected = slug;
    var base = r.tvl_usd * r.category_multiple;
    var steps = farmSteps(r);
    var stat = (D.category_stats || {})[r.category || 'Uncategorized'];
    var thinNote = stat && stat.thin ? ' <span class="pill warn">thin calibration: only ' + stat.live_n +
      ' live comparable' + (stat.live_n === 1 ? '' : 's') + ' — this multiple sits close to the global ' +
      D.global_multiple.toFixed(3) + '×</span>' : '';
    $('detail').innerHTML =
      '<h2>#' + r.rank + ' · ' + esc(r.name) + (r.watchlist ? ' <span class="pill watch">watchlist</span>' : '') + '</h2>' +
      '<p>' + esc(r.category || 'Uncategorized') + ' · ' + r.chains.map(esc).join(', ') +
      ' · listed ' + esc(r.listed_at || 'unknown') + ' · ' + (r.age_days == null ? 'age unknown' : r.age_days + ' days old') +
      ' · TVL ' + moneyFull(r.tvl_usd) + ' · 7d ' + pct(r.change_7d) + '</p>' +
      (thinNote ? '<p class="risk">' + thinNote + '</p>' : '') +
      '<div class="kv">' +
      '<div><span>Implied value</span><b>' + moneyFull(r.implied_value_usd) + '</b></div>' +
      '<div><span>Category multiple</span><b>' + r.category_multiple.toFixed(3) + '×</b></div>' +
      '<div><span>Growth multiplier</span><b>' + r.growth_multiplier.toFixed(3) + '×</b></div>' +
      '<div><span>Maturity multiplier</span><b>' + r.maturity_multiplier.toFixed(3) + '×</b></div>' +
      '<div><span>Chain breadth</span><b>' + r.breadth_multiplier.toFixed(3) + '×</b></div>' +
      '</div>' +
      '<p class="calc">TVL ' + moneyFull(r.tvl_usd) + ' × ' + r.category_multiple.toFixed(3) + ' (category multiple) = ' + moneyFull(base) +
      '<br>× ' + r.growth_multiplier.toFixed(3) + ' (growth) × ' + r.maturity_multiplier.toFixed(3) + ' (maturity) × ' +
      r.breadth_multiplier.toFixed(3) + ' (breadth) = <strong>' + moneyFull(r.implied_value_usd) + '</strong></p>' +
      '<h3>How to farm it</h3><ol class="steps">' +
      steps.map(function (s) { return '<li>' + esc(s.text) + ' <b>Cost:</b> ' + esc(s.cost) + '. <b>Time:</b> ' + esc(s.time) + '.</li>'; }).join('') +
      '</ol>';
    render();
    var el = $('detail');
    if (el.scrollIntoView) el.scrollIntoView({ block: 'start' });
  }

  /* ---- live tab ---- */
  var liveHtml = '';
  D.live.forEach(function (p) {
    liveHtml += '<tr><td><strong>' + esc(p.name) + '</strong><br><span style="color:var(--muted)">' + esc(p.slug) + '</span></td>' +
      '<td>' + esc(p.category || '—') + '</td>' +
      '<td class="num">' + money(p.tvl_usd) + '</td>' +
      '<td class="num">' + money(p.mcap_usd || 0) + '</td>' +
      '<td class="num">' + (p.tvl_usd ? (p.mcap_usd / p.tvl_usd).toFixed(3) + '×' : '—') + '</td>' +
      '<td class="num ' + cls(p.change_7d) + '">' + pct(p.change_7d) + '</td></tr>';
  });
  $('liveRows').innerHTML = liveHtml;

  /* ---- method tab ---- */
  var thinCount = Object.keys(D.category_stats || {}).filter(function (c) { return D.category_stats[c].thin; }).length;
  var mHtml = '<p>Bridges are not ranked: a bridge\u2019s token, if one ever existed, would be its chain\u2019s, and the watchlist rule leaves them out for the same reason. ' +
    'Implied value = TVL × category multiple × growth × maturity × breadth. ' +
    'The category multiple is the median market-cap-per-TVL-dollar of live-token protocols in the same category, ' +
    'after capping each live ratio at 2.0× (a $1-TVL protocol with a $400 market cap is not a comparable), ' +
    'shrunk toward the global median ' + D.global_multiple.toFixed(3) + '× (weight n / (n + 6)) and clamped to 0.08–0.70×. ' +
    'Growth uses the 7-day TVL change, clamped to −25%…+25%, at 0.5 weight — 95% of pre-token protocols moved −16.6%…+8.3% in a week, so a week\u2019s swing is mostly noise. ' +
    'Maturity runs 0.75× for a new protocol to 1.20× at 3 years. ' +
    'Breadth adds 0.015× per extra chain, up to 4. No protocol name is special-cased: the same formula scores every row. ' +
    thinCount + ' of ' + Object.keys(D.category_stats || {}).length + ' categories rest on fewer than 3 live comparables and are marked thin below; their multiples sit close to the global median.</p>' +
    '<table><thead><tr><th>Category</th><th class="num">Live comparables</th><th class="num">Median ratio</th><th class="num">Multiple</th><th></th></tr></thead><tbody>';
  Object.keys(D.category_stats || {}).sort().forEach(function (c) {
    var s = D.category_stats[c];
    mHtml += '<tr><td>' + esc(c) + '</td><td class="num">' + s.live_n + '</td><td class="num">' + s.median_ratio.toFixed(3) + '×</td><td class="num">' + s.multiple.toFixed(3) + '×</td><td>' + (s.thin ? '<span class="pill warn">thin</span>' : '') + '</td></tr>';
  });
  $('method').innerHTML = mHtml + '</tbody></table>';

  /* ---- events ---- */
  ['q', 'cat', 'chain', 'minTvl', 'watch', 'sort'].forEach(function (id) {
    $(id).addEventListener('input', function () { shown = 50; render(); });
    $(id).addEventListener('change', function () { shown = 50; render(); });
  });
  $('reset').addEventListener('click', resetFilters);
  $('more').addEventListener('click', function () { shown += 50; render(); });
  document.querySelectorAll('#board thead th[data-sort]').forEach(function (th) {
    th.addEventListener('click', function () {
      var s = th.getAttribute('data-sort');
      if ($('sort').querySelector('option[value="' + s + '"]')) $('sort').value = s;
      else if (s === 'rank') $('sort').value = 'implied';
      else if (s === 'category') $('sort').value = 'name';
      shown = 50; render();
    });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && selected) {
      selected = null;
      $('detail').innerHTML = '<p class="empty">Select a protocol on the board to see its value breakdown and farm plan.</p>';
      render();
    }
  });
  $('rows').addEventListener('click', function (e) {
    var t = e.target.closest('[data-detail]') || e.target.closest('tr[data-slug]');
    if (!t) return;
    var slug = t.getAttribute('data-detail') || t.getAttribute('data-slug');
    try { history.replaceState(null, '', '#detail=' + slug); } catch (err) { /* hash stays */ }
    showDetail(slug);
  });
  document.querySelectorAll('.tabs button').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelectorAll('.tabs button').forEach(function (x) { x.classList.remove('active'); });
      b.classList.add('active');
      $('tab-board').hidden = b.dataset.tab !== 'board';
      $('tab-live').hidden = b.dataset.tab !== 'live';
      $('tab-method').hidden = b.dataset.tab !== 'method';
    });
  });
  render();
  if (H.detail) {
    /* Put the detail view above the board on a direct detail link, so it is
       in the viewport without relying on scroll position. */
    var tw = document.querySelector('.tablewrap');
    var det = $('detail');
    if (tw && det) tw.parentNode.insertBefore(det, tw);
    showDetail(H.detail);
  } else if (H.cat || H.watch === '1' || H.q) render();
})();
