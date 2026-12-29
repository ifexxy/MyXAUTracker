'use client';

import Link from 'next/link';
import type { UserData } from '@/types';
import StartTrialCard, { canStartTrial } from '@/components/StartTrialCard';

/* ─────────────────────────────────────────────────────────────────────
   Locked preview for visitors without access (logged out, new accounts
   that haven't started the trial, and expired accounts).

   - <UnlockBanner />   one card with the right call to action for the visitor
   - <LockedSignals />  blurred placeholder where the signals would be

   The blurred rows are fixed SAMPLE values. The real signals are never
   rendered for locked visitors, so there is nothing to un-blur in dev tools.
   ───────────────────────────────────────────────────────────────────── */

type PageUser = { uid: string; email: string | null } | null;

export function UnlockBanner({ user, userData }: { user: PageUser; userData: UserData | null }) {
  const wrap: React.CSSProperties = { margin: '14px 0', scrollMarginTop: 80 };

  // signed in, account document still loading
  if (user && !userData) {
    return (
      <div id="unlock" style={{ ...wrap, textAlign: 'center', fontSize: 12, color: 'var(--ink-3)', padding: 14 }}>
        <i className="fa-solid fa-spinner fa-spin" style={{ marginRight: 8 }} />Checking your access…
      </div>
    );
  }

  // older account that never got its free trial: offer it right here
  if (user && canStartTrial(userData)) {
    return (
      <div id="unlock" style={wrap}>
        <StartTrialCard onActivated={() => { window.location.reload(); }} />
      </div>
    );
  }

  const card: React.CSSProperties = {
    position: 'relative', overflow: 'hidden', textAlign: 'center',
    background: 'var(--bg-2)', border: '1px solid var(--gold)', borderRadius: 14, padding: '20px 16px',
  };
  const primary: React.CSSProperties = {
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%',
    padding: 13, background: 'var(--ink)', color: 'var(--bg)', fontSize: 14, fontWeight: 700,
    borderRadius: 10, textDecoration: 'none',
  };
  const secondary: React.CSSProperties = {
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%',
    padding: 12, background: 'transparent', color: 'var(--ink-2)', fontSize: 13, fontWeight: 600,
    borderRadius: 10, textDecoration: 'none', border: '1px solid var(--border)', marginTop: 8,
  };

  const lockIcon = (
    <div style={{ width: 46, height: 46, borderRadius: '50%', margin: '0 auto 12px', background: 'var(--gold-bg)', border: '1px solid var(--gold)', color: 'var(--gold)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 19 }}>
      <i className="fa-solid fa-lock" />
    </div>
  );

  // logged out
  if (!user) {
    return (
      <div id="unlock" style={wrap}>
        <div style={card}>
          {lockIcon}
          <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--ink)', marginBottom: 6 }}>Entry signals are locked</div>
          <p style={{ fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.6, marginBottom: 16 }}>
            Live price and the chart are free. Create an account and get <strong style={{ color: 'var(--ink)' }}>7 days free</strong> to unlock live entry signals.
          </p>
          <Link href="/signup" style={primary}><i className="fa-solid fa-user-plus" /> Create account</Link>
          <Link href="/login" style={secondary}><i className="fa-solid fa-right-to-bracket" /> Sign in</Link>
        </div>
      </div>
    );
  }

  // signed in, access ended (expired trial or subscription)
  return (
    <div id="unlock" style={wrap}>
      <div style={card}>
        {lockIcon}
        <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--ink)', marginBottom: 6 }}>Your access has ended</div>
        <p style={{ fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.6, marginBottom: 16 }}>
          Subscribe for <strong style={{ color: 'var(--ink)' }}>$3.99/week or $14.99/month</strong> to get live entry signals again.
        </p>
        <Link href="/subscribe" style={primary}><i className="fa-solid fa-crown" /> Subscribe</Link>
      </div>
    </div>
  );
}

/* ── Blurred placeholders ───────────────────────────────────────────── */

const SAMPLE_ROWS = [
  { frame: '10 min',  value: 'BUY ENTRY',  conf: 72, badge: 'BUY',  cls: 'buy'  },
  { frame: '1 hour',  value: 'HOLD',       conf: 55, badge: 'HOLD', cls: 'hold' },
  { frame: '4 hour',  value: 'SELL ENTRY', conf: 64, badge: 'SELL', cls: 'sell' },
  { frame: '24 hour', value: 'BUY ENTRY',  conf: 81, badge: 'BUY',  cls: 'buy'  },
];

const blurStyle: React.CSSProperties = {
  filter: 'blur(7px)', opacity: 0.8, pointerEvents: 'none', userSelect: 'none',
};

function LockOverlay({ label }: { label: string }) {
  return (
    <a
      href="#unlock"
      style={{
        position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center',
        justifyContent: 'center', gap: 8, textDecoration: 'none', zIndex: 2,
      }}
    >
      <span style={{ width: 40, height: 40, borderRadius: '50%', background: 'var(--bg-2)', border: '1px solid var(--gold)', color: 'var(--gold)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16 }}>
        <i className="fa-solid fa-lock" />
      </span>
      <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--ink)', background: 'var(--bg-2)', border: '1px solid var(--border)', borderRadius: 20, padding: '6px 14px' }}>
        {label}
      </span>
    </a>
  );
}

export function LockedSignals({ kind }: { kind: 'timeline' | 'swing' }) {
  if (kind === 'swing') {
    return (
      <div className="predict-card" style={{ marginBottom: 14, position: 'relative', overflow: 'hidden' }}>
        <h3><i className="fa-solid fa-crosshairs" /> Swing Signal · 1H – 4H</h3>
        <div aria-hidden="true" style={blurStyle}>
          <div style={{ background: 'var(--green-bg)', border: '1px solid var(--green)', borderRadius: 12, padding: 16, marginBottom: 12 }}>
            <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--green)' }}>BUY — Long Entry</div>
            <div style={{ fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.65, marginTop: 8 }}>
              Price swept liquidity below the recent low and rejected. Structure confirmed on the higher timeframe.
            </div>
          </div>
          <div style={{ background: 'var(--bg-2)', border: '1px solid var(--border)', borderRadius: 10, padding: '12px 14px', fontSize: 13, color: 'var(--ink-2)', display: 'flex', justifyContent: 'space-between' }}>
            <span>Take profit</span><span>0000.00</span>
          </div>
        </div>
        <LockOverlay label="Unlock swing signal" />
      </div>
    );
  }

  return (
    <div className="tl-outer-card" style={{ position: 'relative', overflow: 'hidden' }}>
      <div className="tl-card-header">
        <i className="fa-solid fa-bolt" />
        <span className="tl-card-header-label">Entry Signals</span>
      </div>
      <div aria-hidden="true" style={blurStyle}>
        {SAMPLE_ROWS.map((r) => (
          <div key={r.frame} className="tl-row">
            <div className="tl-dot" />
            <span className="tl-frame">{r.frame}</span>
            <div className="tl-main">
              <div className="tl-value">{r.value}</div>
              <div className="tl-conf-row">
                <div className="tl-conf-bar"><div className="tl-conf-fill" style={{ width: `${r.conf}%`, background: 'var(--gold)' }} /></div>
                <span className="tl-conf-pct">{r.conf}%</span>
              </div>
            </div>
            <span className={`tl-badge ${r.cls}`}>{r.badge}</span>
            <div style={{ width: 30, flexShrink: 0 }} />
          </div>
        ))}
      </div>
      <LockOverlay label="Unlock live entry signals" />
    </div>
  );
}
