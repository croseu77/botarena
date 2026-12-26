// Duel log export / import: a full duel as portable JSON, validated on the
// way back in so an imported log can be replayed order by order.
import { hashDuelLog, ORDERS_PER_SEQUENCE } from './engine.js';

export function exportDuelLog(log) {
  return JSON.stringify(log, null, 2);
}

export function importDuelLog(text) {
  let log;
  try {
    log = JSON.parse(text);
  } catch {
    throw new Error('Not valid JSON.');
  }
  const fail = (msg) => { throw new Error(`Invalid duel log: ${msg}`); };
  if (!log || typeof log !== 'object') fail('expected an object');
  if (log.format !== 'botarena-duel/1') fail('format must be "botarena-duel/1"');
  if (typeof log.seed !== 'string' && typeof log.seed !== 'number') fail('missing seed');
  if (!log.botA?.id || !log.botB?.id) fail('missing botA/botB');
  if (!Array.isArray(log.orders) || log.orders.length !== ORDERS_PER_SEQUENCE) {
    fail(`orders must hold exactly ${ORDERS_PER_SEQUENCE} orders`);
  }
  for (const order of log.orders) {
    if (!(order.size >= 1 && order.size <= 5)) fail('order size outside 1-5');
    if (!(order.ceiling >= 8 && order.ceiling <= 28)) fail('ceiling outside 8-28');
  }
  if (!Array.isArray(log.playings) || log.playings.length !== 2) fail('need two playings');
  for (const playing of log.playings) {
    if (!Array.isArray(playing.events) || playing.events.length !== ORDERS_PER_SEQUENCE) {
      fail(`each playing needs ${ORDERS_PER_SEQUENCE} events`);
    }
  }
  if (log.playings[0].seatA !== log.playings[1].seatB ||
      log.playings[0].seatB !== log.playings[1].seatA) {
    fail('second playing must swap the seats');
  }
  const recomputed = hashDuelLog(log);
  return { log, hashMatches: log.hash === recomputed, recomputedHash: recomputed };
}
