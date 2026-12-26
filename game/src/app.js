// BotArena app: Arena, Replay, Leaderboard, Version comparison, Developer.
// Every screen is driven by the real engine in engine.js — no canned results.
import { runDuel, explainOrder, ORDERS_PER_SEQUENCE, START_CAPACITY } from './engine.js';
import { BOT_CATALOG, BOT_VERSIONS, botName } from './bots.js';
import { computeLeaderboard, compareBotVersions, LEADERBOARD_SEEDS, COMPARISON_SEEDS } from './analysis.js';
import { exportDuelLog, importDuelLog } from './duel-log.js';

const params = new URLSearchParams(location.search);
const state = {
  screen: params.get('screen') || 'arena',
  seed: params.get('seed') || '42',
  botA: params.get('a') || 'taktik-v1',
  botB: params.get('b') || 'sprint',
  step: clampStep(Number(params.get('step') ?? 34)),
  versionX: params.get('x') || 'taktik-v1',
  versionY: params.get('y') || 'taktik-v2',
  importedLog: null,
  importMessage: '',
  playing: false,
};
let timer = null;

function clampStep(n) {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(ORDERS_PER_SEQUENCE * 2, Math.floor(n)));
}
function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}
function currentLog() {
  if (state.screen === 'replay' && state.importedLog) return state.importedLog;
  return runDuel(state.seed, state.botA, state.botB);
}
function botOptions(selected, versions = false) {
  const list = versions ? BOT_VERSIONS : BOT_CATALOG;
  return list.map((b) => `<option value="${b.id}"${b.id === selected ? ' selected' : ''}>${b.name}</option>`).join('');
}

// Cumulative score/capacity per bot after `step` revealed events (0..60).
function progressAt(log, step) {
  const totals = { [log.botA.id]: 0, [log.botB.id]: 0 };
  let capacity = { [log.botA.id]: START_CAPACITY, [log.botB.id]: START_CAPACITY };
  let revealed = 0;
  for (const playing of log.playings) {
    if (revealed >= step) break;
    capacity = { [playing.seatA]: START_CAPACITY, [playing.seatB]: START_CAPACITY };
    for (const event of playing.events) {
      if (revealed >= step) break;
      if (event.winnerBotId) totals[event.winnerBotId] += event.profit;
      capacity[playing.seatA] = event.capacityAfter.A;
      capacity[playing.seatB] = event.capacityAfter.B;
      revealed++;
    }
  }
  return { totals, capacity };
}
function eventAt(log, step) {
  if (step <= 0) return null;
  const idx = step - 1;
  const playing = log.playings[Math.floor(idx / ORDERS_PER_SEQUENCE)];
  return { playing, event: playing.events[idx % ORDERS_PER_SEQUENCE] };
}

function header() {
  const tabs = [
    ['arena', 'Arena'], ['replay', 'Replay'], ['leaderboard', 'Leaderboard'],
    ['compare', 'Version compare'], ['developer', 'Developer'],
  ];
  return `<header class="top">
    <div><div class="logo">BOT<span>ARENA</span></div>
    <div class="tagline">Sealed-bid delivery duels for autonomous bots — deterministic, replayable, seat-swapped.</div></div>
    <nav class="tabs">${tabs.map(([id, label]) =>
      `<button data-screen="${id}" class="${state.screen === id ? 'active' : ''}">${label}</button>`).join('')}</nav>
  </header>
  <div class="rules">
    <span>30 orders per sequence</span><span>size 1–5 units</span><span>ceiling 8–28 pts</span>
    <span>start capacity 24 each</span><span>cost 3 pts / unit</span>
    <span>valid bid: &gt; cost, ≤ ceiling, enough capacity</span>
    <span>lowest valid bid wins</span><span>equal bids: Seat A priority</span>
    <span>same sequence twice, seats swapped</span>
  </div>`;
}

function seedHashStrip(log, big = false) {
  return `<div class="seedhash${big ? ' big' : ''}">
    <span><span class="label">Seed&nbsp;</span><span class="seed">${esc(log.seed)}</span></span>
    <span><span class="label">Duel log hash&nbsp;</span><span class="hash">#${esc(log.hash)}</span></span>
    <span class="label">Same seed + bots = same log</span>
  </div>`;
}

function duelControls(prefix) {
  return `<div class="controls">
    <label>Bot A<select id="${prefix}-a">${botOptions(state.botA)}</select></label>
    <label>Bot B<select id="${prefix}-b">${botOptions(state.botB)}</select></label>
    <label>Seed<input id="${prefix}-seed" type="text" value="${esc(state.seed)}" size="8"></label>
    <button class="action" id="${prefix}-load">Load duel</button>
    <button class="ghost" id="${prefix}-back">◀ Step back</button>
    <button class="ghost" id="${prefix}-play">${state.playing ? '❚❚ Pause' : '▶ Play'}</button>
    <button class="ghost" id="${prefix}-fwd">Step forward ▶</button>
    <button class="ghost" id="${prefix}-finish">Finish ⏭</button>
    <label>Order ${state.step} / 60<input id="${prefix}-range" type="range" min="0" max="60" value="${state.step}"></label>
  </div>`;
}

function trackHtml(log) {
  return log.playings.map((playing, p) => {
    const chips = playing.events.map((event, i) => {
      const globalIdx = p * ORDERS_PER_SEQUENCE + i;
      let cls = 'chip';
      if (globalIdx < state.step) {
        cls += event.winnerSeat === 'A' ? ' won-a' : event.winnerSeat === 'B' ? ' won-b' : ' none';
      }
      if (globalIdx === state.step - 1) cls += ' current';
      return `<div class="${cls}" title="Order ${i + 1}">${i + 1}</div>`;
    }).join('');
    return `<div class="rowlabel">Playing ${p + 1} of 2 — Seat A: ${esc(botName(playing.seatA))} · Seat B: ${esc(botName(playing.seatB))}${p === 1 ? ' (seats swapped)' : ''}</div>
      <div class="chips">${chips}</div>`;
  }).join('');
}

function arenaScreen() {
  const log = currentLog();
  const { totals, capacity } = progressAt(log, state.step);
  const current = eventAt(log, state.step);
  const playingNo = state.step === 0 ? 1 : Math.floor((state.step - 1) / ORDERS_PER_SEQUENCE) + 1;
  const seatOf = (botId) => (log.playings[playingNo - 1].seatA === botId ? 'Seat A' : 'Seat B');
  const botCard = (bot, cls) => `<div class="card botcard ${cls}">
      <div class="seat">${seatOf(bot.id)}${seatOf(bot.id) === 'Seat A' ? ' · tie priority' : ''}</div>
      <div class="name">${esc(bot.name)}</div>
      <div class="score">${totals[bot.id]} <small style="font-size:16px;color:var(--muted)">pts total</small></div>
      <div class="sub">Capacity left this playing: <b>${capacity[bot.id]}</b> / ${START_CAPACITY} units</div>
      <div class="capbar"><i style="width:${(capacity[bot.id] / START_CAPACITY) * 100}%"></i></div>
    </div>`;
  let orderHtml;
  if (!current) {
    const first = log.orders[0];
    orderHtml = `<div class="card ordercard"><div><div class="kpilabel">Next order</div>
      <div class="big">Order 1 · size ${first.size} · ceiling ${first.ceiling}</div></div>
      <div class="explain">Press Play or Step forward to reveal the sealed bids.</div></div>`;
  } else {
    const { playing, event } = current;
    const bidHtml = (seat) => {
      const bid = seat === 'A' ? event.bidA : event.bidB;
      const valid = seat === 'A' ? event.validA : event.validB;
      const cls = event.winnerSeat === seat ? 'win' : bid === null ? 'pass' : valid ? '' : 'invalid';
      const label = `Seat ${seat} · ${botName(seat === 'A' ? playing.seatA : playing.seatB)}`;
      const value = bid === null ? 'PASS' : bid;
      const note = event.winnerSeat === seat ? `wins · +${event.profit} pts` : valid ? 'valid, outbid' : (seat === 'A' ? event.reasonA : event.reasonB);
      return `<div class="bid ${cls}"><small>${esc(label)}</small>${value}<small>${esc(note)}</small></div>`;
    };
    orderHtml = `<div class="card ordercard">
      <div><div class="kpilabel">Playing ${playing.playing} of 2 · Order ${event.orderIndex + 1} / 30</div>
      <div class="big">Size ${event.size} · ceiling ${event.ceiling}</div>
      <div class="sub" style="color:var(--muted)">Cost ${event.cost} pts · valid bids ${event.cost + 1}–${event.ceiling}</div></div>
      ${bidHtml('A')}${bidHtml('B')}
      <div class="explain">${esc(explainOrder(event, playing))}</div>
    </div>`;
  }
  const finished = state.step >= 60;
  const banner = finished ? (log.winnerBotId
    ? `<div class="banner">🏆 ${esc(botName(log.winnerBotId))} wins the duel ${log.totals[log.botA.id]} – ${log.totals[log.botB.id]} over both playings.</div>`
    : `<div class="banner draw">Draw ${log.totals[log.botA.id]} – ${log.totals[log.botB.id]} over both playings.</div>`) : '';
  return `${duelControls('arena')}${seedHashStrip(log)}
    <div class="arena-grid">${botCard(log.botA, 'a')}<div class="vs">VS</div>${botCard(log.botB, 'b')}</div>
    ${orderHtml}${banner}
    <div class="card track">${trackHtml(log)}
      <div class="footer-hint">Chips: <b style="color:var(--amber)">amber = Seat A won</b> · <b style="color:var(--teal)">teal = Seat B won</b> · purple = no valid bid. Playing 2 repeats the identical 30 orders with seats swapped; totals combine both.</div>
    </div>`;
}

function replayScreen() {
  const log = currentLog();
  const current = eventAt(log, state.step) || { playing: log.playings[0], event: log.playings[0].events[0] };
  const { playing, event } = current;
  const from = Math.max(0, event.orderIndex - 6);
  const rows = playing.events.slice(from, from + 13).map((e) => `<tr class="${e.orderIndex === event.orderIndex ? 'highlight' : ''}">
    <td>${e.orderIndex + 1}</td><td>${e.size}</td><td>${e.ceiling}</td>
    <td>${e.bidA ?? 'pass'}${e.validA ? '' : ' ✗'}</td><td>${e.bidB ?? 'pass'}${e.validB ? '' : ' ✗'}</td>
    <td>${e.winnerBotId ? esc(botName(e.winnerBotId)) : '— unassigned'}</td>
    <td>${e.profit ? `+${e.profit}` : '0'}</td>
    <td>${e.capacityAfter.A} / ${e.capacityAfter.B}</td>
    <td>${e.scoreAfter.A} / ${e.scoreAfter.B}</td></tr>`).join('');
  return `${duelControls('replay')}${seedHashStrip(log, true)}
    <div class="grid2">
      <div class="card"><h2>Replay — Playing ${playing.playing} of 2, order ${event.orderIndex + 1} / 30</h2>
        <p class="note">Seat A: <b>${esc(botName(playing.seatA))}</b> (tie priority) · Seat B: <b>${esc(botName(playing.seatB))}</b>.
        Rebuilt from seed <b>${esc(log.seed)}</b> alone${state.importedLog ? ' (imported log)' : ''}; stepping never changes the log.</p>
        <p class="explain" style="font-size:17px">${esc(explainOrder(event, playing))}</p>
        <p class="note">Final totals over both playings: ${esc(log.botA.name)} <b>${log.totals[log.botA.id]}</b> ·
        ${esc(log.botB.name)} <b>${log.totals[log.botB.id]}</b> —
        ${log.winnerBotId ? `${esc(botName(log.winnerBotId))} wins` : 'draw'}.</p>
      </div>
      <div class="card"><h3 style="margin-top:0">Orders around the cursor (Playing ${playing.playing})</h3>
        <table><tr><th>#</th><th>Size</th><th>Ceil</th><th>Bid A</th><th>Bid B</th><th>Winner</th><th>Profit</th><th>Cap A/B</th><th>Score A/B</th></tr>${rows}</table>
      </div>
    </div>
    <div class="card track">${trackHtml(log)}</div>`;
}

function leaderboardScreen() {
  const { table, duelCount } = computeLeaderboard();
  const rows = table.map((r, i) => `<tr class="${i === 0 ? 'rank1' : ''}">
    <td>${i === 0 ? '<span class="medal">🥇 1</span>' : i + 1}</td><td><b>${esc(r.name)}</b></td>
    <td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td>
    <td><b>${r.leaguePoints}</b></td><td>${r.averageScore.toFixed(1)}</td><td>${r.totalScore}</td></tr>`).join('');
  return `<div class="card"><h2>Leaderboard — round-robin league</h2>
    <p class="note">All ${BOT_CATALOG.length} built-in bots, every pair meets on seeds <b>${LEADERBOARD_SEEDS.join(', ')}</b>
    (${duelCount} duels). Each duel already plays its 30 orders twice with seats swapped, so both seat orders are covered in every meeting.
    League points: <b>3 win · 1 draw · 0 loss</b>. Average score is duel points per duel (both playings combined).</p>
    <table><tr><th>Rank</th><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th><th>League pts</th><th>Avg score</th><th>Total score</th></tr>${rows}</table>
    <p class="note">Bots: Sprint bids the legal minimum for volume · Marge holds out for margin · Taktik v1 prices capacity adaptively ·
    Zufall-fix bids seeded-random margins · Sparsam hoards capacity for rich small orders. All deterministic: rerun this page and the table is identical.</p>
  </div>`;
}

function compareScreen() {
  const result = compareBotVersions(state.versionX, state.versionY);
  const oppRows = result.perOpponent.map((r) => `<tr><td><b>${esc(r.opponentName)}</b></td>
    <td>${r.scoreX}</td><td>${r.scoreY}</td>
    <td class="${r.diff >= 0 ? 'pos' : 'neg'}"><b>${r.diff >= 0 ? '+' : ''}${r.diff}</b></td></tr>`).join('');
  const changed = result.changedOrders.slice(0, 10).map((c) => `<tr>
    <td>${c.seed}</td><td>${esc(botName(c.opponent))}</td><td>P${c.playing} #${c.orderIndex + 1}</td>
    <td>${c.size} / ${c.ceiling}</td><td>${c.xBid ?? 'pass'} → ${c.xOutcome}</td>
    <td>${c.yBid ?? 'pass'} → ${c.yOutcome}</td></tr>`).join('');
  return `<div class="controls">
      <label>Version X<select id="cmp-x">${botOptions(state.versionX, true)}</select></label>
      <label>Version Y<select id="cmp-y">${botOptions(state.versionY, true)}</select></label>
      <button class="action" id="cmp-run">Compare versions</button>
      <span class="note">Same 3 opponents, same seeds ${COMPARISON_SEEDS.join(', ')}, ${result.duelCount} duels per version.</span>
    </div>
    <div class="grid3">
      <div class="card"><div class="kpilabel">${esc(botName(state.versionX))} total</div><div class="kpi">${result.totalX}</div>
        <div class="note">${result.winsX} duel wins</div></div>
      <div class="card"><div class="kpilabel">${esc(botName(state.versionY))} total</div><div class="kpi">${result.totalY}</div>
        <div class="note">${result.winsY} duel wins</div></div>
      <div class="card"><div class="kpilabel">Difference (Y − X)</div>
        <div class="kpi ${result.diff >= 0 ? 'pos' : 'neg'}">${result.diff >= 0 ? '+' : ''}${result.diff}</div>
        <div class="note">${result.changedOrders.length} orders changed outcome</div></div>
    </div>
    <div class="grid2" style="margin-top:14px">
      <div class="card"><h3 style="margin-top:0">Score by opponent (both playings, all seeds)</h3>
        <table><tr><th>Opponent</th><th>${esc(botName(state.versionX))}</th><th>${esc(botName(state.versionY))}</th><th>Diff</th></tr>${oppRows}</table></div>
      <div class="card"><h3 style="margin-top:0">Orders where the outcome changed (first 10)</h3>
        <table><tr><th>Seed</th><th>Opponent</th><th>Order</th><th>Size/Ceil</th><th>X bid → result</th><th>Y bid → result</th></tr>
        ${changed || '<tr><td colspan="6">No outcome changed.</td></tr>'}</table></div>
    </div>
    <div class="footer-hint">Developer page: a bot is <code>decideBotBid(state) → integer bid | null</code> — full interface, example bot and duel-log JSON export/import under the Developer tab.</div>`;
}

function developerScreen() {
  const log = runDuel(state.seed, state.botA, state.botB);
  return `<div class="grid2">
    <div class="card"><h2>Bot interface</h2>
      <p class="note">A bot is a JavaScript function or module. The engine calls it once per order with only the
      visible state, and it returns one hidden integer bid — or <code>null</code> to pass.
      A bid is valid only if it is <b>above cost</b> (3 pts × size), <b>not above the ceiling</b>, and the bot has
      <b>enough capacity</b> left. Lowest valid bid wins; equal bids go to Seat A.</p>
      <pre class="code">// state = { orderIndex, ordersLeft,
//   order: { size, ceiling }, capacityLeft,
//   opponentCapacityLeft, score, opponentScore,
//   seat, playing }
export function createMyBot() {
  return {
    id: 'my-bot', name: 'MyBot',
    decideBotBid(state) {
      const cost = 3 * state.order.size;
      if (state.capacityLeft &lt; state.order.size) return null;
      const bid = cost + 2; // small steady margin
      return bid &lt;= state.order.ceiling ? bid : null;
    },
  };
}</pre>
      <p class="note">Add a bot: write a factory like the one above in <code>game/src/bots.js</code>
      (see <code>createSprintBot</code>, <code>createTaktikBot</code>), register it in <code>BOT_CATALOG</code>,
      and it appears in Arena, Replay, Leaderboard and comparison. Keep it deterministic — derive any
      randomness from a seeded RNG so replays match.</p>
    </div>
    <div class="card"><h2>Duel log export / import</h2>
      <p class="note">Full log for seed <b>${esc(log.seed)}</b>, ${esc(log.botA.name)} vs ${esc(log.botB.name)},
      hash <b>#${esc(log.hash)}</b>. Export it, share it, re-import it anywhere to replay the identical duel.</p>
      <div class="controls">
        <button class="action" id="dev-download">Download duel log JSON</button>
        <button class="ghost" id="dev-copy">Copy to clipboard</button>
      </div>
      <label class="kpilabel">Import a duel log</label>
      <textarea id="dev-import" placeholder='Paste a botarena-duel/1 JSON log here…'></textarea>
      <div class="controls" style="margin-top:8px">
        <button class="action" id="dev-import-btn">Validate &amp; open in Replay</button>
        <label class="ghost" style="padding:9px 14px;border-radius:8px;cursor:pointer">…or choose a file
          <input id="dev-file" type="file" accept=".json,application/json" hidden></label>
      </div>
      <p id="dev-message">${state.importMessage}</p>
    </div>
  </div>`;
}

function render() {
  stopTimer();
  const screens = {
    arena: arenaScreen, replay: replayScreen, leaderboard: leaderboardScreen,
    compare: compareScreen, developer: developerScreen,
  };
  document.getElementById('app').innerHTML = header() + (screens[state.screen] || arenaScreen)();
  document.querySelectorAll('nav.tabs button').forEach((btn) => {
    btn.addEventListener('click', () => { state.screen = btn.dataset.screen; state.playing = false; render(); });
  });
  wireDuelControls('arena');
  wireDuelControls('replay');
  const cmpRun = document.getElementById('cmp-run');
  if (cmpRun) cmpRun.addEventListener('click', () => {
    state.versionX = document.getElementById('cmp-x').value;
    state.versionY = document.getElementById('cmp-y').value;
    if (state.versionX === state.versionY) state.versionY = state.versionX === 'taktik-v2' ? 'taktik-v1' : 'taktik-v2';
    render();
  });
  wireDeveloper();
}

function stopTimer() {
  if (timer) { clearInterval(timer); timer = null; }
}

function wireDuelControls(prefix) {
  const load = document.getElementById(`${prefix}-load`);
  if (!load) return;
  load.addEventListener('click', () => {
    state.botA = document.getElementById(`${prefix}-a`).value;
    state.botB = document.getElementById(`${prefix}-b`).value;
    if (state.botA === state.botB) state.botB = state.botA === 'sprint' ? 'marge' : 'sprint';
    state.seed = document.getElementById(`${prefix}-seed`).value.trim() || '42';
    state.importedLog = null;
    state.step = 0;
    state.playing = false;
    render();
  });
  const setStep = (n) => { state.step = clampStep(n); render(); };
  document.getElementById(`${prefix}-back`).addEventListener('click', () => setStep(state.step - 1));
  document.getElementById(`${prefix}-fwd`).addEventListener('click', () => setStep(state.step + 1));
  document.getElementById(`${prefix}-finish`).addEventListener('click', () => setStep(60));
  document.getElementById(`${prefix}-range`).addEventListener('input', (e) => setStep(Number(e.target.value)));
  document.getElementById(`${prefix}-play`).addEventListener('click', () => {
    if (state.playing) { state.playing = false; render(); return; }
    if (state.step >= 60) state.step = 0;
    state.playing = true;
    render();
    restartPlayTimer();
  });
}
function restartPlayTimer() {
  stopTimer();
  timer = setTimeout(() => {
    if (!state.playing) return;
    state.step = clampStep(state.step + 1);
    if (state.step >= 60) state.playing = false;
    render();
    if (state.playing) restartPlayTimer();
  }, 650);
}

function wireDeveloper() {
  const download = document.getElementById('dev-download');
  if (!download) return;
  const log = runDuel(state.seed, state.botA, state.botB);
  download.addEventListener('click', () => {
    const blob = new Blob([exportDuelLog(log)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `botarena-duel-seed-${log.seed}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });
  document.getElementById('dev-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(exportDuelLog(log));
      state.importMessage = '<span class="ok">Duel log copied.</span>';
    } catch {
      state.importMessage = '<span class="error">Clipboard unavailable — use Download instead.</span>';
    }
    render();
  });
  const doImport = (text) => {
    try {
      const { log: imported, hashMatches } = importDuelLog(text);
      state.importedLog = imported;
      state.seed = String(imported.seed);
      state.botA = imported.botA.id;
      state.botB = imported.botB.id;
      state.step = 34;
      state.screen = 'replay';
      state.importMessage = hashMatches
        ? '<span class="ok">Imported; hash verified.</span>'
        : '<span class="error">Imported, but hash does not match the contents.</span>';
    } catch (err) {
      state.importMessage = `<span class="error">${esc(err.message)}</span>`;
    }
    render();
  };
  document.getElementById('dev-import-btn').addEventListener('click', () => {
    doImport(document.getElementById('dev-import').value);
  });
  document.getElementById('dev-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (file) doImport(await file.text());
  });
}

render();
