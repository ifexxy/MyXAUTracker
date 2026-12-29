const { db } = require('./_firebase');
const { addBusinessDays, toMs } = require('./_access');

/* Paid plans. Charged in USD through Flutterwave.
   `days` of access are added with Saturdays and Sundays not counted (see _access.js). */
const CURRENCY = 'USD';
const PLANS = {
  weekly:  { price: 3.99,  days: 7,  label: 'Weekly' },
  monthly: { price: 14.99, days: 30, label: 'Monthly' },
};

/* tx_ref used by the checkout: xau-<plan>-<timestamp>-<uid>
   Binding the full uid into the reference means a payment made from one account
   can't be claimed by another. */
function parseRef(txRef) {
  const m = /^xau-(weekly|monthly)-(\d{10,})-([A-Za-z0-9_-]+)$/.exec(String(txRef || ''));
  return m ? { plan: m[1], uid: m[3] } : null;
}

function isValidPayment(tx, plan) {
  const p = PLANS[plan];
  return (
    !!p && !!tx &&
    tx.status === 'successful' &&
    tx.currency === CURRENCY &&
    Number(tx.amount) >= p.price
  );
}

/* Adds the plan's days to the account from a verified Flutterwave transaction.
   - Each transaction is claimed once (payments/{txId}), so the browser callback and the
     webhook can both run and a payment can't be reused.
   - A renewal while still subscribed is added on top of the remaining time. */
async function activateSubscription(uid, tx, plan) {
  const p = PLANS[plan];
  const userRef  = db.collection('users').doc(uid);
  const claimRef = db.collection('payments').doc(String(tx.id));

  return db.runTransaction(async (t) => {
    const [userSnap, claimSnap] = await Promise.all([t.get(userRef), t.get(claimRef)]);
    if (!userSnap.exists) return { status: 404, error: 'Account not found.' };
    const d = userSnap.data();

    if (claimSnap.exists) {
      if (claimSnap.data().uid === uid)
        return { ok: true, already: true, currentPeriodEnd: d.currentPeriodEnd || null };
      return { status: 409, error: 'This payment has already been used.' };
    }

    const now = Date.now();
    const currentEnd = d.subscriptionStatus === 'active' ? toMs(d.currentPeriodEnd) : NaN;
    const start = currentEnd > now ? currentEnd : now;
    const currentPeriodEnd = new Date(addBusinessDays(start, p.days)).toISOString();

    t.set(claimRef, {
      uid, type: 'subscription', plan,
      amount: Number(tx.amount), currency: tx.currency,
      txRef: tx.tx_ref || null, at: new Date(now).toISOString(),
    });
    t.update(userRef, {
      subscriptionStatus:   'active',
      currentPeriodEnd,
      plan,
      lastPaymentAt:        new Date(now).toISOString(),
      lastPaymentAmount:    Number(tx.amount),
      lastPaymentCurrency:  tx.currency,
      flutterwaveTxId:      String(tx.id),
      flutterwaveTxRef:     tx.tx_ref || null,
    });
    return { ok: true, currentPeriodEnd };
  });
}

module.exports = { CURRENCY, PLANS, parseRef, isValidPayment, activateSubscription };
