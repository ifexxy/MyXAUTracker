const { FieldValue } = require('firebase-admin/firestore');
const { db, adminAuth } = require('./_firebase');
const { addBusinessMs } = require('./_access');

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

  const {
    adminToken,
    targetEmail,
    action,
    daysOrMonths,
    unit,
    note,
    reason,
  } = req.body || {};

  if (!adminToken || !targetEmail || !action) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  /* 1. Verify Firebase ID token */
  let callerUid;
  try {
    const decoded = await adminAuth.verifyIdToken(adminToken);
    callerUid = decoded.uid;
  } catch (e) {
    console.error('Token verify failed:', e.message);
    return res.status(401).json({ error: 'Invalid admin token' });
  }

  /* 2. Check admin role in Firestore */
  try {
    const callerSnap = await db.collection('users').doc(callerUid).get();
    if (!callerSnap.exists || callerSnap.data().role !== 'admin') {
      return res.status(403).json({ error: 'Not authorised — admin role required' });
    }
  } catch (e) {
    console.error('Admin check failed:', e.message);
    return res.status(500).json({ error: 'Failed to verify admin role' });
  }

  /* 3. Look up target user by email */
  let targetUid;
  try {
    const targetUser = await adminAuth.getUserByEmail(targetEmail);
    targetUid = targetUser.uid;
  } catch (e) {
    console.error('User lookup failed:', e.message);
    return res.status(404).json({ error: 'No user found with that email' });
  }

  /* 4. Apply the action */
  try {
    const userRef = db.collection('users').doc(targetUid);

    /* ── ban / unban ──────────────────────────────────────────────
       Disabling the Auth user blocks sign-in (client gets auth/user-disabled);
       revoking refresh tokens kicks out any session that is already open. */
    if (action === 'ban' || action === 'unban') {
      if (targetUid === callerUid)
        return res.status(400).json({ error: "You can't ban your own account" });

      if (action === 'ban') {
        const snap = await userRef.get();
        if (snap.exists && snap.data().role === 'admin')
          return res.status(400).json({ error: "You can't ban an admin" });

        await adminAuth.updateUser(targetUid, { disabled: true });
        await adminAuth.revokeRefreshTokens(targetUid);
        await userRef.set({
          banned:       true,
          bannedAt:     FieldValue.serverTimestamp(),
          bannedReason: String(reason || '').slice(0, 200),
        }, { merge: true });
        return res.status(200).json({ success: true, message: `${targetEmail} has been banned` });
      }

      await adminAuth.updateUser(targetUid, { disabled: false });
      await userRef.set({
        banned:       false,
        bannedAt:     FieldValue.delete(),
        bannedReason: FieldValue.delete(),
      }, { merge: true });
      return res.status(200).json({ success: true, message: `${targetEmail} has been unbanned` });
    }

    if (action === 'revoke') {
      await userRef.update({
        manualAccess:          false,
        manualAccessNote:      '',
        manualAccessExpiresAt: null,
      });
      return res.status(200).json({
        success: true,
        message: `Access revoked for ${targetEmail}`,
      });
    }

    if (action === 'permanent') {
      await userRef.update({
        manualAccess:          true,
        manualAccessNote:      note || '',
        manualAccessExpiresAt: null,
      });
      return res.status(200).json({
        success: true,
        message: `Permanent access granted to ${targetEmail}`,
      });
    }

    /* grant or extend */
    const amount = parseInt(daysOrMonths, 10);
    if (!amount || amount < 1) {
      return res.status(400).json({ error: 'Invalid duration' });
    }

    let baseDate = new Date();
    if (action === 'extend') {
      const snap = await userRef.get();
      if (snap.exists) {
        const existing = snap.data().manualAccessExpiresAt;
        if (existing) {
          const existingDate = new Date(existing);
          if (existingDate > baseDate) baseDate = existingDate;
        }
      }
    }

    // Saturdays and Sundays do not count (see _access.js): the calendar length is worked out
    // first (days, or months), then the weekend time inside it is added on top.
    let calendarEnd;
    if (unit === 'months') {
      calendarEnd = new Date(baseDate);
      calendarEnd.setMonth(calendarEnd.getMonth() + amount);
    } else {
      calendarEnd = new Date(baseDate.getTime() + amount * 24 * 60 * 60 * 1000);
    }
    const expiresAt = new Date(addBusinessMs(baseDate.getTime(), calendarEnd.getTime() - baseDate.getTime()));

    await userRef.update({
      manualAccess:          true,
      manualAccessNote:      note || '',
      manualAccessExpiresAt: expiresAt.toISOString(),
    });

    const readableDate = expiresAt.toLocaleDateString('en-US', {
      day: 'numeric', month: 'long', year: 'numeric',
    });

    return res.status(200).json({
      success: true,
      message: `Access granted to ${targetEmail} until ${readableDate}`,
    });

  } catch (e) {
    console.error('Grant access error:', e.message);
    return res.status(500).json({ error: 'Failed to update user: ' + e.message });
  }
};
