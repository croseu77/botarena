// BotArena bot interface: a bot is an object with decideBotBid(state).
// state = { orderIndex, ordersLeft, order: { size, ceiling }, capacityLeft,
//           opponentCapacityLeft, score, opponentScore, seat, playing }
// Return one integer bid, or null to pass. Cost is 3 points per capacity unit,
// so a valid bid is > 3*size, <= ceiling, with enough capacity left.

export const COST_PER_UNIT = 3;

function clampBid(bid, state) {
  const floor = COST_PER_UNIT * state.order.size + 1;
  if (state.capacityLeft < state.order.size) return null;
  if (floor > state.order.ceiling) return null;
  return Math.max(floor, Math.min(state.order.ceiling, Math.round(bid)));
}

// Sprint: bids the lowest legal price to win volume while capacity lasts.
export function createSprintBot() {
  return {
    id: 'sprint', name: 'Sprint', tagline: 'Lowest legal bid, maximum volume',
    decideBotBid(state) {
      return clampBid(COST_PER_UNIT * state.order.size + 1, state);
    },
  };
}

// Marge: only plays for a healthy margin per unit; passes thin orders.
export function createMargeBot() {
  return {
    id: 'marge', name: 'Marge', tagline: 'Margin first, passes thin orders',
    decideBotBid(state) {
      const { size, ceiling } = state.order;
      const wanted = COST_PER_UNIT * size + Math.ceil(size * 2.6);
      if (wanted > ceiling) return null; // margin target unreachable
      return clampBid(wanted, state);
    },
  };
}

// Taktik: adapts its margin to remaining capacity and orders left.
// version 2 preserves capacity early and spends it aggressively late.
export function createTaktikBot(version = 1) {
  return {
    id: version === 2 ? 'taktik-v2' : 'taktik-v1',
    name: version === 2 ? 'Taktik v2' : 'Taktik v1',
    tagline: version === 2 ? 'Patient early, sharper pricing late' : 'Adaptive capacity pricing',
    decideBotBid(state) {
      const { size, ceiling } = state.order;
      const cost = COST_PER_UNIT * size;
      const capacityPerOrder = state.capacityLeft / Math.max(1, state.ordersLeft);
      const late = state.orderIndex >= 20;
      let marginPerUnit;
      if (version === 2) {
        marginPerUnit = late ? 1.1 : capacityPerOrder < 0.8 ? 2.4 : 1.9;
        if (!late && size >= 4 && ceiling - cost < size * 1.8) return null;
      } else {
        marginPerUnit = capacityPerOrder < 0.7 ? 2.2 : capacityPerOrder < 1.2 ? 1.5 : 1.0;
        if (size >= 5 && ceiling - cost < 6) return null;
      }
      const bid = cost + Math.max(1, Math.round(size * marginPerUnit));
      if (bid > ceiling) return version === 2 && late ? clampBid(ceiling, state) : null;
      return clampBid(bid, state);
    },
  };
}

// Zufall-fix: seeded pseudo-random margins; same seed, same bids, every time.
export function createZufallFixBot(rng) {
  const random = rng || (() => 0.5);
  return {
    id: 'zufall-fix', name: 'Zufall-fix', tagline: 'Seeded pseudo-random margins',
    decideBotBid(state) {
      const { size, ceiling } = state.order;
      const floor = COST_PER_UNIT * size + 1;
      if (state.capacityLeft < size || floor > ceiling) return null;
      if (random() < 0.12) return null; // occasional seeded pass
      const span = ceiling - floor;
      return floor + Math.floor(random() * (span + 1));
    },
  };
}

// A fifth reference bot: guards capacity for small, rich orders.
export function createSparsamBot() {
  return {
    id: 'sparsam', name: 'Sparsam', tagline: 'Hoards capacity for rich small orders',
    decideBotBid(state) {
      const { size, ceiling } = state.order;
      const headroom = ceiling - COST_PER_UNIT * size;
      const rich = headroom >= size * 2;
      if (!rich && state.ordersLeft > 6) return null;
      return clampBid(COST_PER_UNIT * size + Math.max(1, Math.floor(headroom / 3)), state);
    },
  };
}

export const BOT_CATALOG = [
  { id: 'sprint', name: 'Sprint', create: () => createSprintBot() },
  { id: 'marge', name: 'Marge', create: () => createMargeBot() },
  { id: 'taktik-v1', name: 'Taktik v1', create: () => createTaktikBot(1) },
  { id: 'zufall-fix', name: 'Zufall-fix', create: (rng) => createZufallFixBot(rng) },
  { id: 'sparsam', name: 'Sparsam', create: () => createSparsamBot() },
];

// Selectable versions for the comparison screen (real behaviour differences).
export const BOT_VERSIONS = [
  { id: 'taktik-v1', name: 'Taktik v1', create: () => createTaktikBot(1) },
  { id: 'taktik-v2', name: 'Taktik v2', create: () => createTaktikBot(2) },
  { id: 'sprint', name: 'Sprint', create: () => createSprintBot() },
  { id: 'marge', name: 'Marge', create: () => createMargeBot() },
  { id: 'sparsam', name: 'Sparsam', create: () => createSparsamBot() },
];

export function createBotById(id, rng) {
  const entry = BOT_VERSIONS.find((b) => b.id === id) || BOT_CATALOG.find((b) => b.id === id);
  if (!entry) throw new Error(`unknown bot: ${id}`);
  return entry.create(rng);
}

export function botName(id) {
  const entry = BOT_VERSIONS.find((b) => b.id === id) || BOT_CATALOG.find((b) => b.id === id);
  return entry ? entry.name : id;
}
