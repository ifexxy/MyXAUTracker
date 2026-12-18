/* Access-period maths shared by the trial, the paid subscription and manual access.

   Saturdays and Sundays do not count towards a trial, a subscription or manual access.
   Gold does not trade at the weekend, so the clock is paused: a 3 day trial bought on
   Thursday runs Thursday, Friday, Monday. The end date is worked out once, when the access
   is granted, and stored as usual (trialEndsAt, currentPeriodEnd, manualAccessExpiresAt),
   so every page and every access check keeps working without any change.

   "Weekend" means Saturday and Sunday in Lagos time (WAT, UTC+1, no daylight saving).
   Change WEEKEND_TZ_OFFSET_HOURS to move it (0 = UTC). */

const WEEKEND_TZ_OFFSET_HOURS = 0;
const OFFSET = WEEKEND_TZ_OFFSET_HOURS * 3600000;
const DAY = 86400000;

const isWeekend = (ms) => {
  const d = new Date(ms + OFFSET).getUTCDay();
  return d === 0 || d === 6;
};

/* startMs + durationMs of access, where Saturday and Sunday time is not counted.
   Starting inside a weekend, counting begins on Monday 00:00. */
function addBusinessMs(startMs, durationMs) {
  let t = startMs;
  let remaining = durationMs;
  for (let guard = 0; guard < 4000; guard++) {
    const nextMidnight = Math.floor((t + OFFSET) / DAY) * DAY + DAY - OFFSET;
    if (isWeekend(t)) { t = nextMidnight; continue; }
    const available = nextMidnight - t;
    if (remaining <= available) return t + remaining;
    remaining -= available;
    t = nextMidnight;
  }
  return t + remaining;
}

const addBusinessDays = (startMs, days) => addBusinessMs(startMs, days * DAY);

// Firestore Timestamp, ISO string or number -> milliseconds (NaN when empty).
const toMs = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : v ? new Date(v).getTime() : NaN);

/* Same rule the pages use: trial still running, or active paid plan, or manual access. */
function hasAccess(u, now = Date.now()) {
  if (!u || u.banned === true) return false;
  if (toMs(u.trialEndsAt) > now) return true;
  if (u.subscriptionStatus === 'active' && toMs(u.currentPeriodEnd) > now) return true;
  if (u.manualAccess === true && (!u.manualAccessExpiresAt || toMs(u.manualAccessExpiresAt) > now)) return true;
  return false;
}

module.exports = { addBusinessMs, addBusinessDays, isWeekend, hasAccess, toMs, DAY, WEEKEND_TZ_OFFSET_HOURS };
