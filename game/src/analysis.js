// Leaderboard (round-robin league) and bot version comparison, both driven
// by the real duel engine on fixed, stated seed sets.
import { runDuel } from './engine.js';
import { BOT_CATALOG, botName } from './bots.js';

export const LEADERBOARD_SEEDS = [11, 42, 137, 2026];
export const COMPARISON_SEEDS = [42, 137, 2026, 7];

// Every pair meets once per seed. A duel already plays the sequence twice
// with seats swapped, so each pair covers both seat orders in every duel.
export function computeLeaderboard(seeds = LEADERBOARD_SEEDS) {
  const rows = new Map(BOT_CATALOG.map((b) => [b.id, {
    id: b.id, name: b.name, played: 0, wins: 0, draws: 0, losses: 0,
    leaguePoints: 0, totalScore: 0,
  }]));
  const duels = [];
  for (let i = 0; i < BOT_CATALOG.length; i++) {
    for (let j = i + 1; j < BOT_CATALOG.length; j++) {
      const a = BOT_CATALOG[i].id;
      const b = BOT_CATALOG[j].id;
      for (const seed of seeds) {
        const log = runDuel(seed, a, b);
        duels.push(log);
        const ra = rows.get(a);
        const rb = rows.get(b);
        ra.played++; rb.played++;
        ra.totalScore += log.totals[a];
        rb.totalScore += log.totals[b];
        if (log.winnerBotId === a) { ra.wins++; rb.losses++; ra.leaguePoints += 3; }
        else if (log.winnerBotId === b) { rb.wins++; ra.losses++; rb.leaguePoints += 3; }
        else { ra.draws++; rb.draws++; ra.leaguePoints += 1; rb.leaguePoints += 1; }
      }
    }
  }
  const table = [...rows.values()]
    .map((r) => ({ ...r, averageScore: r.played ? r.totalScore / r.played : 0 }))
    .sort((x, y) => y.leaguePoints - x.leaguePoints || y.averageScore - x.averageScore);
  return { seeds, table, duelCount: duels.length };
}

// Version X vs version Y against the same three opponents on the same seeds.
export function compareBotVersions(versionX, versionY, seeds = COMPARISON_SEEDS) {
  const baseOf = (id) => id.replace(/-v\d+$/, '');
  const opponents = BOT_CATALOG
    .map((b) => b.id)
    .filter((id) => baseOf(id) !== baseOf(versionX) && baseOf(id) !== baseOf(versionY))
    .slice(0, 3);
  const perOpponent = [];
  const changedOrders = [];
  let totalX = 0;
  let totalY = 0;
  let winsX = 0;
  let winsY = 0;
  for (const opponent of opponents) {
    let scoreX = 0;
    let scoreY = 0;
    for (const seed of seeds) {
      const logX = runDuel(seed, versionX, opponent);
      const logY = runDuel(seed, versionY, opponent);
      scoreX += logX.totals[versionX];
      scoreY += logY.totals[versionY];
      if (logX.winnerBotId === versionX) winsX++;
      if (logY.winnerBotId === versionY) winsY++;
      for (let p = 0; p < 2; p++) {
        for (let e = 0; e < logX.playings[p].events.length; e++) {
          const ex = logX.playings[p].events[e];
          const ey = logY.playings[p].events[e];
          const outcome = (ev, versionId) => (ev.winnerBotId === versionId ? 'version'
            : ev.winnerBotId === opponent ? 'opponent' : 'none');
          if (outcome(ex, versionX) !== outcome(ey, versionY)) {
            changedOrders.push({
              seed, opponent, playing: p + 1, orderIndex: e,
              size: ex.size, ceiling: ex.ceiling,
              xBid: p === 0 ? ex.bidA : ex.bidB,
              yBid: p === 0 ? ey.bidA : ey.bidB,
              xOutcome: outcome(ex, versionX),
              yOutcome: outcome(ey, versionY),
            });
          }
        }
      }
    }
    totalX += scoreX;
    totalY += scoreY;
    perOpponent.push({ opponent, opponentName: botName(opponent), scoreX, scoreY, diff: scoreY - scoreX });
  }
  return {
    versionX, versionY, seeds, opponents, perOpponent, changedOrders,
    totalX, totalY, diff: totalY - totalX, winsX, winsY,
    duelCount: opponents.length * seeds.length,
  };
}
