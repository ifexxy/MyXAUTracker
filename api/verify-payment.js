const { adminAuth } = require('./_firebase');
const { activateTrial } = require('./_trial');
const { parseRef, isValidPayment, activateSubscription } = require('./_billing');

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', 'https://www.xautracker.com');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { transaction_id, userToken, type } = req.body || {};

  if (!userToken || (type !== 'trial' && !transaction_id)) {
    return res.status(400).json({ error: 'Missing transaction_id or userToken' });
  }

  /* 1. Verify Firebase user token */
  let uid;
  try {
    const decoded = await adminAuth.verifyIdToken(userToken);
    uid = decoded.uid;
  } catch (e) {
    console.error('Token verify failed:', e.message);
    return res.status(401).json({ error: 'Invalid user token' });
  }

  /* Free trial for accounts created before trials became free (no payment involved) */
  if (type === 'trial') {
    try {
      const result = await activateTrial(uid);
      if (!result.ok) return res.status(result.status).json({ error: result.error });
      return res.status(200).json({ success: true, trialEndsAt: result.trialEndsAt });
    } catch (e) {
      console.error('Trial activation failed:', e.message);
      return res.status(500).json({ error: 'Failed to start trial' });
    }
  }

  /* 2. Verify with Flutterwave */
  let flwData;
  try {
    const flwRes = await fetch(
      `https://api.flutterwave.com/v3/transactions/${transaction_id}/verify`,
      {
        headers: {
          Authorization: `Bearer ${process.env.FLW_SECRET_KEY}`,
          'Content-Type': 'application/json',
        },
      }
    );
    flwData = await flwRes.json();
  } catch (e) {
    console.error('Flutterwave fetch failed:', e.message);
    return res.status(502).json({ error: 'Could not reach Flutterwave' });
  }

  /* 3. The reference says which plan was bought and for which account */
  const tx  = flwData.data;
  const ref = parseRef(tx && tx.tx_ref);
  if (flwData.status !== 'success' || !ref || ref.uid !== uid || !isValidPayment(tx, ref.plan)) {
    console.error('FLW verification failed:', JSON.stringify(flwData));
    return res.status(400).json({ error: 'Payment verification failed' });
  }

  /* 4. Update Firestore (once per transaction) */
  try {
    const result = await activateSubscription(uid, tx, ref.plan);
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    return res.status(200).json({ success: true, currentPeriodEnd: result.currentPeriodEnd });
  } catch (e) {
    console.error('Firestore update failed:', e.message);
    return res.status(500).json({ error: 'Failed to update subscription' });
  }
};
