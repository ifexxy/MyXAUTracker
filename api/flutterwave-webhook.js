const { parseRef, isValidPayment, activateSubscription } = require('./_billing');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  /* Verify the request is actually from Flutterwave */
  const secretHash = process.env.FLW_WEBHOOK_SECRET;
  const signature  = req.headers['verif-hash'];

  if (!signature || signature !== secretHash) {
    return res.status(401).json({ error: 'Invalid webhook signature' });
  }

  const event = req.body;

  try {
    if (event.event === 'charge.completed' && event.data.status === 'successful') {
      const ref = parseRef(event.data.tx_ref);

      /* Not one of ours (or an old naira / paid-trial reference): acknowledge so Flutterwave stops retrying */
      if (!ref) return res.status(200).json({ received: true, ignored: 'unknown reference' });

      if (!isValidPayment(event.data, ref.plan)) {
        console.error('Webhook: invalid amount or currency', event.data.tx_ref, event.data.amount, event.data.currency);
        return res.status(200).json({ received: true, ignored: 'invalid amount or currency' });
      }

      const result = await activateSubscription(ref.uid, event.data, ref.plan);
      // 4xx outcomes (account missing, payment already used) are final; answer 200 so Flutterwave stops retrying
      return res.status(200).json({ received: true, subscription: result.ok ? 'activated' : result.error });
    }

    /* Ignore other event types */
    return res.status(200).json({ received: true });

  } catch (e) {
    console.error('Webhook error:', e.message);
    return res.status(500).json({ error: e.message });
  }
};
