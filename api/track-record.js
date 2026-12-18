const { FieldValue } = require('firebase-admin/firestore');
const { db, adminAuth } = require('./_firebase');
const { hasAccess } = require('./_access');
const {
  getSessionInfo, estimateATR, computeEntrySignals, levelsFor, FRAME_MINUTES,
  SLOT_TOTAL, SLOT_QUOTA, SPACING_MIN, slotOf, slotStart,
} = require('./_signals');

/* One function, two jobs (Vercel Hobby allows 12 functions, this is the 12th):
     GET /api/track-record                 public: stats + recent trades (cached)
     GET /api/track-record?key=SECRET      job: resolve open trades, log new ones
   The job is called every minute by an outside pinger (cron-job.org or a GitHub
   Action), because Vercel Hobby cron only runs once a day.
   Set TRACK_SECRET in Vercel. Optional: SITE_URL (default https://www.xautracker.com).

   Rules (kept deliberately simple and stated on the public page):
   - A trade is logged when an entry signal (10m, 1h, 4h, 24h) says LONG or SHORT,
     entry = live price (trend and reversal signals, same engine as the predict page).
   - Daily cap: 5 signals per UTC session (morning 00-08, afternoon 08-16, evening 16-24),
     15 per day, with a per-timeframe quota inside each session (see _signals.js).
   - SL = 1 sigma against, TP1 = 0.5 sigma in favour (same numbers the signal
     popup shows). WIN = TP1 touched before SL inside the window.
     LOSS = SL touched first. EXPIRED = neither inside the window.
   - Reversal signals (REVERSAL LONG/SHORT on 4h, LONG/SHORT (REVERSAL) on 24h) are
     counter-trend and marked high risk. They are logged with reversal: true, count
     in the overall numbers, and are also reported on their own.
   - Win rate = wins / (wins + losses). Expired trades are shown, not hidden.
   - Nothing is logged when the market is closed or the price feed has no
     open/high/low (the page shows "no signals" in that case too). */

const FRAMES = ['10m', '1h', '4h', '24h'];
const TRADES = 'trackRecord';
const META = db.collection('trackRecordMeta');

// Older trades logged before the flag existed are recognised by their signal name.
const isReversal = (t) => (t.reversal !== undefined ? !!t.reversal : /REVERSAL/.test(t.sig || ''));

// "Today" on the public page = the current UTC day (00:00 UTC = 01:00 in Lagos).
// The page applies the same rule in the browser, so keep the two in sync.
const dayStartUtc = (ms) => Math.floor(ms / 86400000) * 86400000;

const dayKey = (ms) => new Date(dayStartUtc(ms)).toISOString().slice(0, 10);
const LIST_LIMIT = 100;

function marketClosed(d = new Date()) {
  const day = d.getUTCDay();
  const h = d.getUTCHours();
  if (day === 6) return true;                 // Saturday
  if (day === 5 && h >= 21) return true;      // Friday after 21:00 UTC
  if (day === 0 && h < 22) return true;       // Sunday before 22:00 UTC
  return false;
}

async function getPrice() {
  const base = process.env.SITE_URL || 'https://www.xautracker.com';
  const r = await fetch(`${base}/api/price`, { signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error(`price HTTP ${r.status}`);
  return r.json();
}

async function resolveOpen(price, now) {
  const snap = await db.collection(TRADES).where('status', '==', 'open').get();
  let closed = 0;

  for (const docSnap of snap.docs) {
    const t = docSnap.data();
    let outcome = null;
    let exitPrice = null;

    if (now > t.expiresAt) {
      outcome = 'expired';
      exitPrice = price;
    } else if (t.dir === 'LONG') {
      if (price <= t.sl) { outcome = 'loss'; exitPrice = t.sl; }
      else if (price >= t.tp1) { outcome = 'win'; exitPrice = t.tp1; }
    } else {
      if (price >= t.sl) { outcome = 'loss'; exitPrice = t.sl; }
      else if (price <= t.tp1) { outcome = 'win'; exitPrice = t.tp1; }
    }
    if (!outcome) continue;

    await db.runTransaction(async (tx) => {
      const fresh = await tx.get(docSnap.ref);
      if (!fresh.exists || fresh.data().status !== 'open') return; // already closed by another run
      tx.update(docSnap.ref, { status: outcome, exitPrice, closedAt: now });
      const inc = { [outcome]: FieldValue.increment(1) };
      const upd = { frames: { [t.frame]: inc } };
      if (isReversal(t)) upd.reversal = inc;
      tx.set(META.doc('stats'), upd, { merge: true });
      // Per-day counter (by the day the trade was opened), a backup for days with very many trades.
      tx.set(META.doc('day-' + dayKey(t.openedAt)), inc, { merge: true });
    });
    closed++;
  }
  return closed;
}

async function logNew(price, chp, high, low, now) {
  const atr = estimateATR(high, low, price, chp);
  const sess = getSessionInfo(new Date(now));
  const sigs = computeEntrySignals(price, chp, high, low, atr, sess);
  const sStart = slotStart(now);
  const slot = slotOf(now);
  let opened = 0;

  // Higher timeframes first, so they are never crowded out by the 10 min signal.
  for (const frame of ['24h', '4h', '1h', '10m']) {
    const s = sigs[frame];
    if (s.badge !== 'LONG' && s.badge !== 'SHORT') continue;

    const lv = levelsFor(frame, s.badge, price, atr, sess);
    const windowMs = FRAME_MINUTES[frame] * 60 * 1000;
    const stateRef = META.doc('state');
    const tradeRef = db.collection(TRADES).doc();
    let issued = false;

    await db.runTransaction(async (tx) => {
      const st = await tx.get(stateRef);
      const last = st.exists ? (st.data().lastOpened || {}) : {};
      if (last[frame] && now - last[frame] < SPACING_MIN[frame] * 60000) return; // same-timeframe spacing

      // Signals already issued in this session (single-field range query, no index needed).
      const inSlot = (await tx.get(db.collection(TRADES).where('openedAt', '>=', sStart))).docs
        .map((d) => d.data());
      if (inSlot.length >= SLOT_TOTAL) return;                                    // session full (5)
      if (inSlot.filter((t) => t.frame === frame).length >= SLOT_QUOTA[frame]) return; // timeframe quota used

      tx.set(tradeRef, {
        frame, dir: s.badge, sig: s.sig, conf: s.conf, reversal: !!s.reversal,
        entry: price, sl: lv.sl, tp1: lv.tp1, tp2: lv.tp2,
        status: 'open', openedAt: now, expiresAt: now + windowMs, slot,
      });
      tx.set(stateRef, { lastOpened: { [frame]: now } }, { merge: true });
      if (!st.exists || !st.data().since) tx.set(stateRef, { since: now }, { merge: true });
      issued = true;
    });
    if (issued) opened++;
  }
  return opened;
}

async function runJob() {
  const now = Date.now();
  if (marketClosed(new Date(now))) return { skipped: 'market closed' };

  const p = await getPrice();
  const price = Number(p.price);
  const chp = Number(p.chp);
  const high = Number(p.high);
  const low = Number(p.low);

  if (!(price > 0)) return { skipped: 'no price' };

  const closed = await resolveOpen(price, now);

  // Without open/high/low the page shows "no signals available", so we log none either.
  if (p.partial || !Number.isFinite(chp) || !Number.isFinite(high) || !Number.isFinite(low) || p.high == null) {
    return { closed, opened: 0, skipped: 'no OHLC' };
  }
  const opened = await logNew(price, chp, high, low, now);
  return { closed, opened, source: p.source };
}

function raw_reversal(statsSnap) {
  const c = (statsSnap.exists ? statsSnap.data().reversal : null) || {};
  return { win: c.win || 0, loss: c.loss || 0, expired: c.expired || 0 };
}

/* Open (live) signals are for members only. Anyone can see closed trades, which is the proof,
   but a trade that is still OPEN only shows its timeframe and time to people without access.
   The check happens here on the server, not in the page, so it cannot be bypassed in the browser.
   Access = the same rule as the predict page (trial, paid plan or manual access, not banned). */
const accessCache = new Map(); // uid -> { at, ok }, kept for 60 s per warm instance to save Firestore reads
async function requesterHasAccess(req) {
  const h = req.headers?.authorization || '';
  if (!h.startsWith('Bearer ')) return false;
  let uid;
  try { uid = (await adminAuth.verifyIdToken(h.slice(7))).uid; } catch { return false; }
  const c = accessCache.get(uid);
  if (c && Date.now() - c.at < 60000) return c.ok;
  const snap = await db.collection('users').doc(uid).get();
  const ok = snap.exists && hasAccess(snap.data());
  if (accessCache.size > 500) accessCache.clear();
  accessCache.set(uid, { at: Date.now(), ok });
  return ok;
}

function maskOpen(stats) {
  return {
    ...stats,
    recent: stats.recent.map((t) => (t.status === 'open'
      ? { id: t.id, frame: t.frame, status: 'open', openedAt: t.openedAt, masked: true }
      : t)),
  };
}

// One shared snapshot per warm instance for 15 s, so many viewers do not each cost 15+ reads.
let statsCache = { at: 0, data: null };
async function cachedStats() {
  if (statsCache.data && Date.now() - statsCache.at < 15000) return statsCache.data;
  const data = await publicStats();
  statsCache = { at: Date.now(), data };
  return data;
}

async function publicStats() {
  const todayStart = dayStartUtc(Date.now());
  const [statsSnap, stateSnap, daySnap, recentSnap] = await Promise.all([
    META.doc('stats').get(),
    META.doc('state').get(),
    META.doc('day-' + dayKey(todayStart)).get(),
    db.collection(TRADES).where('openedAt', '>=', todayStart).orderBy('openedAt', 'desc').limit(LIST_LIMIT).get(),
  ]);

  const frames = {};
  const total = { win: 0, loss: 0, expired: 0 };
  const raw = statsSnap.exists ? (statsSnap.data().frames || {}) : {};
  for (const f of FRAMES) {
    const c = raw[f] || {};
    const row = { win: c.win || 0, loss: c.loss || 0, expired: c.expired || 0 };
    row.winRate = row.win + row.loss > 0 ? Math.round((row.win / (row.win + row.loss)) * 1000) / 10 : null;
    frames[f] = row;
    total.win += row.win; total.loss += row.loss; total.expired += row.expired;
  }
  const rate = (r) => (r.win + r.loss > 0 ? Math.round((r.win / (r.win + r.loss)) * 1000) / 10 : null);
  total.winRate = rate(total);

  // Reversals (high risk) on their own, and everything else (trend/momentum) by subtraction.
  const rv = raw_reversal(statsSnap);
  rv.winRate = rate(rv);
  const std = { win: total.win - rv.win, loss: total.loss - rv.loss, expired: total.expired - rv.expired };
  std.winRate = rate(std);

  const recent = recentSnap.docs.map((d) => {
    const t = d.data();
    return {
      id: d.id, frame: t.frame, dir: t.dir, reversal: isReversal(t), entry: t.entry, sl: t.sl, tp1: t.tp1,
      status: t.status, exitPrice: t.exitPrice ?? null, openedAt: t.openedAt, closedAt: t.closedAt ?? null,
    };
  });

  // Today's win rate (trades opened today). Exact from the list when it is not cut off,
  // otherwise from the daily counter.
  const today = { win: 0, loss: 0, expired: 0, open: 0 };
  if (recent.length < LIST_LIMIT) {
    for (const t of recent) {
      if (t.status === 'win') today.win++;
      else if (t.status === 'loss') today.loss++;
      else if (t.status === 'expired') today.expired++;
      else today.open++;
    }
  } else {
    const d = daySnap.exists ? daySnap.data() : {};
    today.win = d.win || 0; today.loss = d.loss || 0; today.expired = d.expired || 0;
    today.open = recent.filter((t) => t.status === 'open').length;
  }
  today.winRate = rate(today);

  return {
    since: stateSnap.exists ? stateSnap.data().since || null : null,
    total, frames, reversal: rv, standard: std, todayStart, today, recent,
    open: recent.filter((t) => t.status === 'open').length,
  };
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', 'https://www.xautracker.com');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const key = req.query?.key;
    if (key !== undefined) {
      if (!process.env.TRACK_SECRET || key !== process.env.TRACK_SECRET) {
        return res.status(401).json({ error: 'Unauthorized' });
      }
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json(await runJob());
    }

    const hasAuth = !!req.headers?.authorization;
    const full = hasAuth ? await requesterHasAccess(req) : false;
    const stats = await cachedStats();

    // A response that may contain open signals is never cached by the CDN.
    res.setHeader('Vary', 'Authorization');
    res.setHeader('Cache-Control', hasAuth ? 'private, no-store' : 's-maxage=30, stale-while-revalidate=60');
    return res.status(200).json({ ...(full ? stats : maskOpen(stats)), access: full });
  } catch (e) {
    console.error('track-record failed:', e.message);
    return res.status(500).json({ error: 'Track record unavailable' });
  }
};
