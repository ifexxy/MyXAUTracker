'use client';

import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import type { UserData } from '@/types';

/* New accounts get their 7-day free trial automatically at signup.
   This card is only for older accounts created while the trial was paid:
   they were never given one, so they can start it here for free. */

/* True for accounts that were offered a trial and haven't started one. */
export function canStartTrial(d?: UserData | null): boolean {
  if (!d) return false;
  if (d.banned === true) return false;
  return d.trialOffer === true && !d.trialEndsAt;
}

export default function StartTrialCard({ onActivated }: { onActivated?: () => void | Promise<void> }) {
  const { user, getIdToken } = useAuth();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const start = async () => {
    if (!user || busy) return;
    setMsg(null);
    setBusy(true);
    const userToken = await getIdToken();
    if (!userToken) { setBusy(false); setMsg({ ok: false, text: 'Please refresh the page and try again.' }); return; }
    try {
      const res = await fetch('/api/verify-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userToken, type: 'trial' }),
      });
      const data = await res.json();
      if (data.success) {
        setMsg({ ok: true, text: 'Your 7-day free trial has started!' });
        await onActivated?.();
      } else {
        setMsg({ ok: false, text: data.error || 'Could not start your trial. Please try again.' });
      }
    } catch {
      setMsg({ ok: false, text: 'Network error. Please try again.' });
    }
    setBusy(false);
  };

  return (
    <div style={{ position: 'relative', overflow: 'hidden', background: 'var(--bg-2)', border: '1px solid var(--gold)', borderRadius: 14, padding: '18px 16px' }}>
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 2, background: 'linear-gradient(90deg, transparent, var(--gold), transparent)' }} />

      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 10, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--gold)', background: 'var(--gold-bg)', padding: '4px 10px', borderRadius: 20, marginBottom: 10 }}>
        <i className="fa-solid fa-gift" /> Free trial available
      </div>

      <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--ink)', letterSpacing: -0.3, marginBottom: 6 }}>
        Start your <span style={{ color: 'var(--gold)' }}>7-day free trial</span>
      </div>
      <p style={{ fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.6, marginBottom: 14 }}>
        Full access to the gold and Bitcoin forecasts, signals and the Minds community for 7 days. No payment needed.
      </p>

      <button
        onClick={start}
        disabled={busy || !user}
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%',
          padding: 14, background: 'var(--ink)', color: 'var(--bg)', fontSize: 14, fontWeight: 700,
          borderRadius: 10, border: 'none', cursor: busy ? 'not-allowed' : 'pointer', opacity: busy ? 0.5 : 1,
        }}
      >
        {busy
          ? <><i className="fa-solid fa-spinner" style={{ animation: 'spin 0.8s linear infinite' }} /> Starting…</>
          : <><i className="fa-solid fa-lock-open" /> Start free trial</>}
      </button>

      {msg && (
        <div style={{
          marginTop: 10, fontSize: 12, lineHeight: 1.55, padding: '10px 12px', borderRadius: 10,
          color: msg.ok ? 'var(--green)' : 'var(--red)',
          background: msg.ok ? 'var(--green-bg)' : 'var(--red-bg)',
        }}>{msg.text}</div>
      )}

      <div style={{ textAlign: 'center', fontSize: 11, color: 'var(--ink-4)', marginTop: 12 }}>One trial per account</div>
    </div>
  );
}
