/* Token Radar dashboard (model radar-2). Renders window.RADAR, the sealed
   snapshot's board, with no network: search, category and chain filters,
   watchlist-only view, five sorts, a detail view per protocol with its
   value breakdown and farm plan, a live-token comparison, and the method. */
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
    }[sort] || by.implied;
    rows.sort(by);
    return rows;
  }

  var selected = null;
  function render() {
    var rows = filtered();
    $('count').textContent = rows.length + ' of ' + D.board_size + ' protocols shown · ' +
      rows.filter(function (r) { return r.watchlist; }).length + ' from the watchlist · sorted by ' + $('sort').selectedOptions[0].textContent;
    var html = '';
    rows.forEach(function (r) {
      html += '<tr data-slug="' + esc(r.slug) + '"' + (selected === r.slug ? ' class="sel"' : '') + '>' +
        '<td>' + r.rank + '</td>' +
        '<td><strong>' + esc(r.name) + '</strong><br><span style="color:var(--muted)">' + esc(r.slug) + '</span> ' +
        (r.watchlist ? '<span class="pill watch">watchlist</span>' : '') + '</td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td>' + r.chains.slice(0, 3).map(function (c) { return '<span class="pill">' + esc(c) + '</span>'; }).join('') +
        (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num ' + cls(r.change_7d) + '">' + pct(r.change_7d) + '</td>' +
        '<td class="num"><strong>' + money(r.implied_value_usd) + '</strong></td>' +
        '<td><button type="button" data-detail="' + esc(r.slug) + '">Details</button></td></tr>';
    });
    $('rows').innerHTML = html || '<tr><td colspan="8">No protocols match these filters.</td></tr>';
  }

  /* ---- farm plan, generated in the page from the protocol's own record ---- */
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
      other: ['Deposit $' + k + ' of USDC into ' + n + ' on ' + ch + ' and keep the position open for the full hold.',
        'Use the deposited position once in a second feature of ' + n + ' on ' + ch + ', such as a swap, a vote or a claim.'],
    };
    if (/lend|cdp|collateral/.test(c)) return P.lend;
    if (/dex/.test(c)) return P.dex;
    if (/stak|restak/.test(c)) return P.stake;
    if (/bridge/.test(c)) return P.bridge;
    if (/yield|farm|leveraged/.test(c)) return P.yield;
    if (/curator|allocator/.test(c)) return P.vault;
    if (/rwa/.test(c)) return P.rwa;
    if (/deriv|perpetual|basis/.test(c)) return P.deriv;
    return P.other;
  }
  function farmSteps(r) {
    var k = capitalFor(r), hold = holdFor(r), ch = r.chains[0] || 'its main chain', gas = k >= 150 ? 8 : 4;
    var pair = planFor(r);
    var steps = [
      ['Open a fresh wallet that holds only the funds you plan to farm, fund it with gas money on ' + ch + ', and keep its seed phrase offline.', 'about $3 of gas for the first transaction', '5 minutes'],
      [pair[0], '$' + k + ' of capital and about $' + gas + ' of gas', '15 minutes to set up'],
      [pair[1], 'about $' + gas + ' of gas', '10 minutes'],
      ['Do one qualifying action each week on ' + r.name + ', such as a deposit, a swap, a vote or a claim, so the wallet stays active in every snapshot window.', 'about $2 of gas a week', '10 minutes a week'],
      ['Hold the position for at least ' + hold + ' days, then open ' + r.name + '\u2019s own points or rewards page and check the balance before you move anything.', 'the $' + k + ' stays in the position', hold + ' days'],
      ['Write the wallet, the dates and every transaction hash in a farm log, and plan the exit: unwind in two steps so you do not pay the full spread at once.', 'nothing but the log', '5 minutes'],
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
    $('detail').innerHTML =
      '<h2>#' + r.rank + ' · ' + esc(r.name) + (r.watchlist ? ' <span class="pill watch">watchlist</span>' : '') + '</h2>' +
      '<p>' + esc(r.category || 'Uncategorized') + ' · ' + r.chains.map(esc).join(', ') +
      ' · listed ' + esc(r.listed_at || 'unknown') + ' · ' + (r.age_days == null ? 'age unknown' : r.age_days + ' days old') +
      ' · TVL ' + moneyFull(r.tvl_usd) + ' · 7d ' + pct(r.change_7d) + '</p>' +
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
  var mHtml = '<p>Bridges are not ranked: a bridge\u2019s token, if one ever existed, would be its chain\u2019s, and the watchlist rule leaves them out for the same reason. ' +
    'Implied value = TVL × category multiple × growth × maturity × breadth. ' +
    'The category multiple is the median market-cap-per-TVL-dollar of live-token protocols in the same category, ' +
    'shrunk toward the global median ' + D.global_multiple.toFixed(3) + '× (weight n / (n + 4)) and clamped to 0.05–0.80×. ' +
    'Growth uses the 7-day TVL change, clamped to −40%…+80%, at 0.6 weight. Maturity runs 0.70× for a new protocol to 1.20× at 3 years. ' +
    'Breadth adds 0.02× per extra chain, up to 5. No protocol name is special-cased: the same formula scores every row.</p>' +
    '<table><thead><tr><th>Category</th><th class="num">Multiple</th></tr></thead><tbody>';
  Object.keys(D.category_multiples).sort().forEach(function (c) {
    mHtml += '<tr><td>' + esc(c) + '</td><td class="num">' + D.category_multiples[c].toFixed(3) + '×</td></tr>';
  });
  $('method').innerHTML = mHtml + '</tbody></table>';

  /* ---- events ---- */
  ['q', 'cat', 'chain', 'minTvl', 'watch', 'sort'].forEach(function (id) {
    $(id).addEventListener('input', render);
    $(id).addEventListener('change', render);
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
