# BotArena — replayable sealed-bid bot duels

[![make.fun bounty](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/croseu77/botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/croseu77/botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

A complete, offline browser app in which autonomous bot strategies compete in
replayable sealed-bid delivery duels. Watch a duel live, replay a loss order by
order, compare two versions of your bot on identical tasks, and export or
import a full duel log as JSON.

## How to open

No build step and no network requests. Serve the `game/` folder with any
static HTTP server and open it in a desktop browser:

```sh
node serve.ts          # serves game/ locally
# then open the printed local address in your browser
```

(ES modules do not load from a double-clicked file, so a static server is
needed; `serve.ts` is included for convenience.)

Screens can be deep-linked with query parameters, e.g.
`?screen=arena&seed=42&a=taktik-v1&b=sprint&step=34`,
`?screen=replay&seed=42&step=18`, `?screen=leaderboard`,
`?screen=compare&x=taktik-v1&y=taktik-v2`, `?screen=developer`.
The screenshots in `screenshots/` are real renders taken from these URLs
(see `shots.json`).

## Duel rules (exact)

- A duel is one seeded sequence of **exactly 30 delivery orders**, played
  **twice with the seats swapped**. Higher combined total wins; equal totals
  are a draw.
- Each order needs **1–5 capacity units** and has a **price ceiling of
  8–28 points**.
- Each bot starts each playing with **24 capacity units**. Cost is
  **3 points per capacity unit**.
- On every order both bots see the order size, the ceiling and their own
  remaining capacity (plus public score/capacity state), and submit one
  hidden integer bid or pass.
- A bid is valid only if it is **strictly above cost**, **not above the
  ceiling**, and the bot has **enough capacity** left.
- The **lowest valid bid wins**; on equal bids **Seat A has fixed priority**
  (shown in the UI). The winner spends the capacity and earns
  **bid minus cost**. With no valid bid the order stays unassigned.
- Determinism: the same seed and the same two bots always produce the
  identical duel log. The seed and a short hash of the log are shown on the
  Arena and Replay screens.

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play, pause, step
   forward and back through both seat-swapped playings, with both bids, the
   winner, capacity left and running totals visible.
2. **Replay** — rebuild a finished duel from its seed and step through every
   order, with an explanation of why each order was won, lost, tied to Seat A
   priority, invalid, passed, or left unassigned.
3. **Leaderboard** — round-robin of all built-in bots on fixed seeds
   (11, 42, 137, 2026). Every pair meets once per seed; a duel already covers
   both seat orders. Wins/draws/losses, league points (3/1/0) and average
   score.
4. **Version comparison** — bot version X vs Y (e.g. Taktik v1 vs Taktik v2)
   against the same three opponents on the same seeds, with the score
   difference and the orders where the outcome changed.
5. **Developer** — the bot interface, an example bot, and JSON export/import
   of a full duel log (download, copy, paste or file import with validation,
   then replay of the imported log).

## Bot interface

A bot is a JavaScript function or module. The engine calls it once per order
with only the visible state; it returns one integer bid, or `null` to pass.

```js
// state = { orderIndex, ordersLeft,
//   order: { size, ceiling }, capacityLeft,
//   opponentCapacityLeft, score, opponentScore,
//   seat, playing }
export function createMyBot() {
  return {
    id: 'my-bot', name: 'MyBot',
    decideBotBid(state) {
      const cost = 3 * state.order.size;
      if (state.capacityLeft < state.order.size) return null;
      const bid = cost + 2; // small steady margin
      return bid <= state.order.ceiling ? bid : null;
    },
  };
}
```

### How to add a bot

1. Write a factory like the one above in `game/src/bots.js`
   (see `createSprintBot`, `createMargeBot`, `createTaktikBot`,
   `createZufallFixBot`, `createSparsamBot`).
2. Register it in `BOT_CATALOG` (and in `BOT_VERSIONS` if it should be
   selectable for version comparison).
3. Keep it deterministic: derive any randomness from the seeded RNG the
   factory receives, never from `Math.random()`, so replays match.

Built-in bots: **Sprint** (lowest legal bid, volume), **Marge** (margin
first, passes thin orders), **Taktik v1/v2** (adaptive capacity pricing;
v2 is more patient early), **Zufall-fix** (seeded pseudo-random margins),
**Sparsam** (hoards capacity for rich small orders).

## Duel log format

Export produces `botarena-duel/1` JSON: seed, both bots, seat priority, the
30 orders, both playings with every bid/validity/winner/profit/capacity/score
event, combined totals, winner, and a short hash of the log. Import validates
the shape (30 orders, sizes 1–5, ceilings 8–28, two seat-swapped playings)
and verifies the hash before replaying it.

## Layout

- `game/` — the static app (`index.html` at its root, plain ES modules in
  `game/src/`: `engine.js`, `bots.js`, `analysis.js`, `duel-log.js`,
  `app.js`, `style.css`). No network requests, no external fonts or scripts.
- `main.ts` — Node 22 entry that copies `game/` and `screenshots/` to the
  output directory and writes `dossier.json` via `vendor/makefun-game.ts`.
- `screenshots/`, `shots.json` — real renders and the URLs they were taken
  from.
- `test/engine.test.mjs` — engine tests: `node test/engine.test.mjs`.

## License

MIT — see `LICENSE`.
