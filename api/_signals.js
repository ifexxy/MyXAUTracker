/* Server-side copy of the Entry Signal engine from src/app/predict/page.tsx
   (getSessionInfo, estimateATR, computeEntrySignals). Keep the two in sync:
   if you change the rules on the predict page, change them here too, otherwise
   the track record would be measuring different signals from the ones users see.
   Only the fields needed for logging are returned (sig + badge). */

function getSessionInfo(date = new Date()) {
  const h = date.getUTCHours();
  const asian = h >= 0 && h < 8;
  const london = h >= 7 && h < 16;
  const ny = h >= 13 && h < 21;
  const overlap = london && ny;
  let sessionMultiplier = 0.55;
  if (overlap) sessionMultiplier = 1.35;
  else if (ny) sessionMultiplier = 1.20;
  else if (london) sessionMultiplier = 1.10;
  else if (asian) sessionMultiplier = 0.70;
  return { asian, london, ny, overlap, sessionMultiplier };
}

function estimateATR(high, low, price, chp) {
  const intradayRange = high - low;
  const changeRange = Math.abs(chp / 100 * price) * 2;
  return Math.min(Math.max(Math.max(intradayRange, changeRange), 10), 80);
}

function computeEntrySignals(price, chp, high, low, atr, sess) {
  const isUp = chp >= 0;
  const absMom = Math.abs(chp);
  const rangePos = (price - low) / Math.max(high - low, 0.01);
  const pseudoRSI = rangePos * 100;
  const momStrong = absMom >= 0.5;
  const momMod = absMom >= 0.2 && absMom < 0.5;
  const overbought = pseudoRSI > 72;
  const oversold = pseudoRSI < 28;
  const neutral = !overbought && !oversold;
  const highVol = atr > 35;
  const poorSess = !(sess.overlap || sess.ny || sess.london);

  const mk = (sig, badge, conf) => ({ sig, badge, conf, reversal: /REVERSAL/.test(sig) });

  let e10m;
  if (poorSess) e10m = mk('WAIT', 'WAIT', 35);
  else if (momStrong && isUp && !overbought) e10m = mk('ENTER LONG', 'LONG', highVol ? 65 : 74);
  else if (momStrong && !isUp && !oversold) e10m = mk('ENTER SHORT', 'SHORT', highVol ? 65 : 74);
  else if (overbought && isUp) e10m = mk('CAUTION', 'WAIT', 45);
  else if (oversold && !isUp) e10m = mk('CAUTION', 'WAIT', 45);
  else if (momMod && neutral) e10m = mk(isUp ? 'ENTER LONG' : 'ENTER SHORT', isUp ? 'LONG' : 'SHORT', 58);
  else e10m = mk('NO SIGNAL', 'SKIP', 36);

  let e1h;
  if (poorSess) e1h = mk('WAIT', 'WAIT', 38);
  else if (momStrong && isUp && !overbought) e1h = mk('ENTER LONG', 'LONG', highVol ? 70 : 78);
  else if (momStrong && !isUp && !oversold) e1h = mk('ENTER SHORT', 'SHORT', highVol ? 70 : 78);
  else if (momStrong && isUp && overbought) e1h = mk('CAUTION', 'WAIT', 52);
  else if (momStrong && !isUp && oversold) e1h = mk('CAUTION', 'WAIT', 52);
  else if (momMod && isUp && neutral) e1h = mk('ENTER LONG', 'LONG', 62);
  else if (momMod && !isUp && neutral) e1h = mk('ENTER SHORT', 'SHORT', 62);
  else e1h = mk('NO SIGNAL', 'SKIP', 40);

  const strongBull4h = absMom >= 0.4 && isUp && !overbought;
  const strongBear4h = absMom >= 0.4 && !isUp && !oversold;
  let e4h;
  if (strongBull4h) e4h = mk('ENTER LONG', 'LONG', sess.overlap ? 82 : sess.ny ? 78 : 70);
  else if (strongBear4h) e4h = mk('ENTER SHORT', 'SHORT', sess.overlap ? 82 : sess.ny ? 78 : 70);
  else if (oversold && absMom < 0.6) e4h = mk('REVERSAL LONG', 'LONG', 58);
  else if (overbought && absMom < 0.6) e4h = mk('REVERSAL SHORT', 'SHORT', 58);
  else if (absMom >= 0.4 && isUp && overbought) e4h = mk('WAIT', 'WAIT', 48);
  else if (absMom >= 0.4 && !isUp && oversold) e4h = mk('WAIT', 'WAIT', 48);
  else e4h = mk('NO SIGNAL', 'SKIP', 35);

  const trendBull = absMom >= 0.6 && isUp && rangePos > 0.45 && rangePos < 0.88;
  const trendBear = absMom >= 0.6 && !isUp && rangePos < 0.55 && rangePos > 0.12;
  let e24h;
  if (trendBull) e24h = mk('ENTER LONG', 'LONG', highVol ? 72 : 80);
  else if (trendBear) e24h = mk('ENTER SHORT', 'SHORT', highVol ? 72 : 80);
  else if (pseudoRSI < 20 && absMom < 1.0) e24h = mk('LONG (REVERSAL)', 'LONG', 60);
  else if (pseudoRSI > 80 && absMom < 1.0) e24h = mk('SHORT (REVERSAL)', 'SHORT', 60);
  else if (absMom >= 0.6 && isUp && overbought) e24h = mk('WAIT', 'WAIT', 45);
  else if (absMom >= 0.6 && !isUp && oversold) e24h = mk('WAIT', 'WAIT', 45);
  else e24h = mk('NO SIGNAL', 'SKIP', 32);

  return { '10m': e10m, '1h': e1h, '4h': e4h, '24h': e24h };
}

const FRAME_MINUTES = { '10m': 10, '1h': 60, '4h': 240, '24h': 1440 };

/* Same SL/TP maths as buildSignalPopup on the predict page:
   sigma = ATR x sqrt(minutes/1440) x session multiplier
   SL = 1 sigma against, TP1 = 0.5 sigma, TP2 = 1 sigma in favour. */
function levelsFor(frame, dir, entry, atr, sess) {
  const sigma = atr * Math.sqrt(FRAME_MINUTES[frame] / 1440) * sess.sessionMultiplier;
  const sgn = dir === 'LONG' ? 1 : -1;
  return {
    sigma,
    sl: entry - sgn * sigma,
    tp1: entry + sgn * sigma * 0.5,
    tp2: entry + sgn * sigma,
  };
}

/* ── Daily signal cap ─────────────────────────────────────────────────────────────
   The engine above is unchanged (trend and reversal signals, all four timeframes).
   Only the NUMBER OF SIGNALS ISSUED is limited: 5 per session, 15 per UTC day.
   Sessions (UTC): morning 00-08 (Asian), afternoon 08-16 (London), evening 16-24 (New York).
   Because the 10 min signal fires far more often than the others, a first-come cap would
   fill every session with 10 min signals and the track record could not compare timeframes.
   So each timeframe has its own quota inside a session; the quotas add up to 5.
   Change the numbers here to tune it. SPACING_MIN stops the same timeframe issuing two
   near-identical signals back to back (also across a session boundary). */
const SLOT_TOTAL = 5;
const SLOT_QUOTA = { '10m': 2, '1h': 1, '4h': 1, '24h': 1 };
const SPACING_MIN = { '10m': 10, '1h': 60, '4h': 120, '24h': 240 };
const DAY_TOTAL = SLOT_TOTAL * 3;

function slotOf(ms) {
  const h = new Date(ms).getUTCHours();
  return h < 8 ? 'morning' : h < 16 ? 'afternoon' : 'evening';
}
function slotStart(ms) {
  const d = new Date(ms);
  const h = d.getUTCHours();
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), h < 8 ? 0 : h < 16 ? 8 : 16);
}

module.exports = {
  getSessionInfo, estimateATR, computeEntrySignals, levelsFor, FRAME_MINUTES,
  SLOT_TOTAL, SLOT_QUOTA, SPACING_MIN, DAY_TOTAL, slotOf, slotStart,
};
