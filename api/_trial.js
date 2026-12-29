const { db } = require('./_firebase');


const TRIAL_DAYS = 7;
const DAY = 86400000;

const trialEndIso = (startMs = Date.now()) => new Date(startMs + TRIAL_DAYS * DAY).toISOString();

/* Starts the free trial for accounts created while trials were paid
   (trialOffer === true and no trial started). New accounts get theirs at signup. */
async function activateTrial(uid) {
  const userRef = db.collection('users').doc(uid);
  return db.runTransaction(async (t) => {
    const snap = await t.get(userRef);
    if (!snap.exists) return { status: 404, error: 'Account not found.' };
    const d = snap.data();
    if (d.banned === true) return { status: 403, error: 'This account is suspended.' };
    if (d.trialOffer !== true || d.trialEndsAt)
      return { status: 409, error: 'A trial has already been used on this account.' };
    const now = new Date();
    const trialEndsAt = trialEndIso(now.getTime());
    t.update(userRef, {
      trialEndsAt,
      subscriptionStatus: 'trial',
      trialOffer:         false,
      trialStartedAt:     now.toISOString(),
    });
    return { ok: true, trialEndsAt };
  });
}

module.exports = { TRIAL_DAYS, trialEndIso, activateTrial };
