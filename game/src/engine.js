// BotArena duel engine: deterministic sealed-bid delivery duels.
// One duel = one seeded sequence of exactly 30 orders, played twice with
// seats swapped. Seat A wins equal bids (fixed seat priority, shown in UI).
import { COST_PER_UNIT, createBotById, botName } from './bots.js';

export const ORDERS_PER_SEQUENCE = 30;
export const START_CAPACITY = 24;
export const SEAT_PRIORITY = 'A';

// Small deterministic PRNG (mulberry32) seeded from any string/number seed.
export function createSeededRng(seed) {
  let h = 2166136261 >>> 0;
  const text = String(seed);
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let a = h >>> 0;
  return function nextRandom() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Exactly 30 orders; size 1-5 capacity units, price ceiling 8-28 points.
export function createOrderSequence(seed) {
  const rng = createSeededRng(`orders:${seed}`);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_SEQUENCE; i++) {
    orders.push({
      index: i,
      size: 1 + Math.floor(rng() * 5),
      ceiling: 8 + Math.floor(rng() * 21),
    });
  }
  return orders;
}

export function bidValidity(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return { valid: false, reason: 'pass' };
  if (!Number.isInteger(bid)) return { valid: false, reason: 'not an integer bid' };
  if (capacityLeft < order.size) return { valid: false, reason: 'not enough capacity' };
  if (bid <= COST_PER_UNIT * order.size) {
    return { valid: false, reason: `at or below cost (${COST_PER_UNIT * order.size})` };
  }
  if (bid > order.ceiling) return { valid: false, reason: 'above the price ceiling' };
  return { valid: true, reason: 'valid bid' };
}

function playSequence(seed, orders, seatABotId, seatBBotId, playing) {
  const bots = {
    A: createBotById(seatABotId, createSeededRng(`bot:${seed}:${playing}:A:${seatABotId}`)),
    B: createBotById(seatBBotId, createSeededRng(`bot:${seed}:${playing}:B:${seatBBotId}`)),
  };
  const capacity = { A: START_CAPACITY, B: START_CAPACITY };
  const score = { A: 0, B: 0 };
  const events = [];
  for (const order of orders) {
    const bids = {};
    const validity = {};
    for (const seat of ['A', 'B']) {
      const other = seat === 'A' ? 'B' : 'A';
      const state = {
        orderIndex: order.index,
        ordersLeft: ORDERS_PER_SEQUENCE - order.index,
        order: { size: order.size, ceiling: order.ceiling },
        capacityLeft: capacity[seat],
        opponentCapacityLeft: capacity[other],
        score: score[seat],
        opponentScore: score[other],
        seat,
        playing,
      };
      const bid = bots[seat].decideBotBid(state);
      bids[seat] = bid === undefined ? null : bid;
      validity[seat] = bidValidity(bids[seat], order, capacity[seat]);
    }
    let winnerSeat = null;
    if (validity.A.valid && validity.B.valid) {
      winnerSeat = bids.A <= bids.B ? 'A' : 'B'; // equal bids: Seat A priority
    } else if (validity.A.valid) winnerSeat = 'A';
    else if (validity.B.valid) winnerSeat = 'B';
    let profit = 0;
    if (winnerSeat) {
      profit = bids[winnerSeat] - COST_PER_UNIT * order.size;
      capacity[winnerSeat] -= order.size;
      score[winnerSeat] += profit;
    }
    events.push({
      playing,
      orderIndex: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: COST_PER_UNIT * order.size,
      bidA: bids.A,
      bidB: bids.B,
      validA: validity.A.valid,
      validB: validity.B.valid,
      reasonA: validity.A.reason,
      reasonB: validity.B.reason,
      winnerSeat,
      winnerBotId: winnerSeat ? (winnerSeat === 'A' ? seatABotId : seatBBotId) : null,
      profit,
      capacityAfter: { A: capacity.A, B: capacity.B },
      scoreAfter: { A: score.A, B: score.B },
    });
  }
  return {
    playing,
    seatA: seatABotId,
    seatB: seatBBotId,
    events,
    scoreBySeat: { A: score.A, B: score.B },
    capacityLeftBySeat: { A: capacity.A, B: capacity.B },
  };
}

// runDuel(seed, botAId, botBId): same 30 orders twice, seats swapped.
export function runDuel(seed, botAId, botBId) {
  const orders = createOrderSequence(seed);
  const playings = [
    playSequence(seed, orders, botAId, botBId, 1),
    playSequence(seed, orders, botBId, botAId, 2), // seats swapped
  ];
  const totals = { [botAId]: 0, [botBId]: 0 };
  for (const p of playings) {
    totals[p.seatA] += p.scoreBySeat.A;
    totals[p.seatB] += p.scoreBySeat.B;
  }
  const log = {
    format: 'botarena-duel/1',
    seed: String(seed),
    botA: { id: botAId, name: botName(botAId) },
    botB: { id: botBId, name: botName(botBId) },
    seatPriority: SEAT_PRIORITY,
    ordersPerSequence: ORDERS_PER_SEQUENCE,
    startCapacity: START_CAPACITY,
    costPerUnit: COST_PER_UNIT,
    orders,
    playings,
    totals,
    winnerBotId: totals[botAId] === totals[botBId] ? null
      : totals[botAId] > totals[botBId] ? botAId : botBId,
  };
  log.hash = hashDuelLog(log);
  return log;
}

// Short stable hash of the canonical duel log (hash field excluded).
export function hashDuelLog(log) {
  const { hash, ...rest } = log;
  const text = JSON.stringify(rest);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

// Human-readable reason an order was won, lost, or left unassigned.
export function explainOrder(event, playing) {
  const nameA = botName(playing.seatA);
  const nameB = botName(playing.seatB);
  const bidText = (bid, valid, reason) => (bid === null ? 'passed' : `bid ${bid}${valid ? '' : ` (invalid: ${reason})`}`);
  const head = `Seat A ${nameA} ${bidText(event.bidA, event.validA, event.reasonA)}; ` +
    `Seat B ${nameB} ${bidText(event.bidB, event.validB, event.reasonB)}.`;
  if (!event.winnerSeat) return `${head} No valid bid, so the order stays unassigned.`;
  const winnerName = botName(event.winnerBotId);
  let why;
  if (event.validA && event.validB && event.bidA === event.bidB) {
    why = `Equal valid bids: fixed Seat A priority gives it to ${winnerName}.`;
  } else if (event.validA && event.validB) {
    why = `Lowest valid bid wins: ${winnerName}.`;
  } else {
    why = `Only one valid bid: ${winnerName} takes it.`;
  }
  return `${head} ${why} Profit ${event.profit} (bid minus cost ${event.cost}), ` +
    `capacity spent ${event.size}.`;
}
