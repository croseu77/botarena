// Node tests for the BotArena engine: node test/engine.test.mjs
import assert from 'node:assert/strict';
import { runDuel, createOrderSequence, hashDuelLog, bidValidity } from '../game/src/engine.js';
import { computeLeaderboard, compareBotVersions } from '../game/src/analysis.js';
import { exportDuelLog, importDuelLog } from '../game/src/duel-log.js';

// Determinism: same seed + bots => identical log and hash.
const a = runDuel(42, 'taktik-v1', 'sprint');
const b = runDuel(42, 'taktik-v1', 'sprint');
assert.equal(JSON.stringify(a), JSON.stringify(b));
assert.equal(a.hash, b.hash);
assert.equal(a.hash, hashDuelLog(a));
assert.notEqual(runDuel(43, 'taktik-v1', 'sprint').hash, a.hash);

// Order sequence shape.
const orders = createOrderSequence(42);
assert.equal(orders.length, 30);
for (const o of orders) {
  assert.ok(o.size >= 1 && o.size <= 5, `size ${o.size}`);
  assert.ok(o.ceiling >= 8 && o.ceiling <= 28, `ceiling ${o.ceiling}`);
}
assert.deepEqual(a.orders, orders);

// Rules across many duels: capacity, validity, seat swap, totals.
for (const seed of [1, 7, 42, 137, 2026, 'hello']) {
  for (const [x, y] of [['sprint', 'marge'], ['taktik-v2', 'zufall-fix'], ['sparsam', 'taktik-v1']]) {
    const log = runDuel(seed, x, y);
    assert.equal(log.playings.length, 2);
    assert.equal(log.playings[0].seatA, x);
    assert.equal(log.playings[0].seatB, y);
    assert.equal(log.playings[1].seatA, y, 'seats swapped');
    assert.equal(log.playings[1].seatB, x, 'seats swapped');
    const totals = { [x]: 0, [y]: 0 };
    for (const playing of log.playings) {
      assert.equal(playing.events.length, 30);
      const capacity = { A: 24, B: 24 };
      for (const e of playing.events) {
        assert.equal(e.validA, bidValidity(e.bidA, e, capacity.A).valid);
        assert.equal(e.validB, bidValidity(e.bidB, e, capacity.B).valid);
        if (e.validA) assert.ok(e.bidA > 3 * e.size && e.bidA <= e.ceiling);
        if (e.validB) assert.ok(e.bidB > 3 * e.size && e.bidB <= e.ceiling);
        if (e.validA && e.validB) {
          assert.equal(e.winnerSeat, e.bidA <= e.bidB ? 'A' : 'B', 'lowest bid, Seat A ties');
        }
        if (!e.validA && !e.validB) assert.equal(e.winnerSeat, null);
        if (e.winnerSeat) {
          assert.equal(e.profit, (e.winnerSeat === 'A' ? e.bidA : e.bidB) - 3 * e.size);
          capacity[e.winnerSeat] -= e.size;
          totals[e.winnerBotId] += e.profit;
        }
        assert.deepEqual(e.capacityAfter, { ...capacity });
        assert.ok(capacity.A >= 0 && capacity.B >= 0);
      }
    }
    assert.deepEqual(log.totals, totals);
    const expectedWinner = totals[x] === totals[y] ? null : totals[x] > totals[y] ? x : y;
    assert.equal(log.winnerBotId, expectedWinner);
  }
}

// Bid validity edges.
assert.equal(bidValidity(15, { size: 5, ceiling: 28 }, 24).valid, false, 'bid at cost invalid');
assert.equal(bidValidity(16, { size: 5, ceiling: 28 }, 24).valid, true);
assert.equal(bidValidity(29, { size: 5, ceiling: 28 }, 24).valid, false, 'above ceiling');
assert.equal(bidValidity(16, { size: 5, ceiling: 28 }, 4).valid, false, 'capacity');
assert.equal(bidValidity(null, { size: 1, ceiling: 28 }, 24).valid, false, 'pass');

// Leaderboard counts: 5 bots, 10 pairs, 4 seeds = 40 duels, 16 played each.
const board = computeLeaderboard();
assert.equal(board.duelCount, 40);
assert.equal(board.table.length, 5);
for (const row of board.table) {
  assert.equal(row.played, 16);
  assert.equal(row.wins + row.draws + row.losses, 16);
  assert.equal(row.leaguePoints, row.wins * 3 + row.draws);
}
const points = board.table.map((r) => r.leaguePoints);
assert.deepEqual(points, [...points].sort((p, q) => q - p), 'sorted by league points');

// Version comparison runs and is internally consistent.
const cmp = compareBotVersions('taktik-v1', 'taktik-v2');
assert.equal(cmp.opponents.length, 3);
assert.equal(cmp.diff, cmp.totalY - cmp.totalX);
assert.equal(cmp.perOpponent.reduce((s, r) => s + r.diff, 0), cmp.diff);

// Export / import round-trip with hash verification.
const { log: imported, hashMatches } = importDuelLog(exportDuelLog(a));
assert.equal(hashMatches, true);
assert.deepEqual(imported, a);
assert.throws(() => importDuelLog('{"format":"nope"}'), /Invalid duel log/);
assert.throws(() => importDuelLog('not json'), /Not valid JSON/);

console.log('All BotArena engine tests passed.');
console.log('Leaderboard:', board.table.map((r) => `${r.name} ${r.leaguePoints}pts`).join(' · '));
console.log(`Taktik v1 ${cmp.totalX} vs v2 ${cmp.totalY} (diff ${cmp.diff >= 0 ? '+' : ''}${cmp.diff}, ${cmp.changedOrders.length} changed orders)`);
