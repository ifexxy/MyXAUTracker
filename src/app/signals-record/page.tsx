'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Footer from '@/components/Footer';
import { useAuth } from '@/contexts/AuthContext';

interface Trade {
  id: string; frame: string; dir: 'LONG' | 'SHORT'; entry: number; sl: number; tp1: number;
  status: 'open' | 'win' | 'loss' | 'expired'; exitPrice: number | null;
  openedAt: number; closedAt: number | null; reversal?: boolean;
  masked?: boolean; // an OPEN signal hidden from people without access
}
interface Row { win: number; loss: number; expired: number; winRate: number | null }
interface Stats {
  since: number | null; total: Row; frames: Record<string, Row>; recent: Trade[]; open: number;
  reversal?: Row; standard?: Row; todayStart?: number;
  today?: Row & { open: number };
  access?: boolean;
}

const FRAME_LABEL: Record<string, string> = { '10m': '10 min', '1h': '1 hour', '4h': '4 hour', '24h': '24 hour' };
const FRAMES = ['10m', '1h', '4h', '24h'];

const card: React.CSSProperties = {
  background: 'var(--bg-2)', border: '1px solid var(--border)', borderRadius: 16, padding: 16,
};

function counts(r: { win: number; loss: number; expired: number }) {
  return `${r.win} ${r.win === 1 ? 'win' : 'wins'} · ${r.loss} ${r.loss === 1 ? 'loss' : 'losses'} · ${r.expired} expired`;
}
// Profit in units of the stop-loss distance (R): a win hits TP1 (+0.5R), a loss hits the stop (-1R), expired = 0.
function netR(r: { win: number; loss: number }) {
  return r.win * 0.5 - r.loss;
}
function fmtR(x: number) {
  return `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(1)}R`;
}
function fmt(n: number) {
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function when(ms: number) {
  return new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

const STATUS: Record<Trade['status'], { label: string; color: string; bg: string }> = {
  win:     { label: 'WIN',     color: 'var(--green)', bg: 'var(--green-bg)' },
  loss:    { label: 'LOSS',    color: 'var(--red)',   bg: 'var(--red-bg)' },
  expired: { label: 'EXPIRED', color: 'var(--ink-3)', bg: 'var(--bg-3)' },
  open:    { label: 'OPEN',    color: 'var(--gold)',  bg: 'var(--gold-bg)' },
};

export default function TrackRecordPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState(false);

  // Today = current UTC day. Reload every minute, which also picks up the new day after 00:00 UTC.
  // Logged-in users send their token so the server can tell whether they have access.
  // Without access, open (live) signals come back hidden: the server decides, not the page.
  const { user, loading: authLoading, getIdToken } = useAuth();
  const getIdTokenRef = useRef(getIdToken);
  getIdTokenRef.current = getIdToken;
  useEffect(() => {
    if (authLoading) return;
    let alive = true;
    const load = async () => {
      try {
        const token = user ? await getIdTokenRef.current() : null;
        const r = await fetch('/api/track-record', { headers: token ? { Authorization: `Bearer ${token}` } : {} });
        if (!r.ok) throw new Error('bad response');
        const d = await r.json();
        if (alive) { setStats(d); setError(false); }
      } catch {
        if (alive) setStats(prev => { if (!prev) setError(true); return prev; });
      }
    };
    load();
    const id = setInterval(load, 60000);
    return () => { alive = false; clearInterval(id); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, user?.uid]);

  // Guard against a cached response from before midnight UTC: only show entries opened today.
  const dayStart = Math.floor(Date.now() / 86400000) * 86400000;
  const todays = stats ? stats.recent.filter(t => t.openedAt >= dayStart) : [];
  // Most profitable timeframe: highest positive net R, once it has at least 5 decided trades.
  const bestFrame = (() => {
    if (!stats) return null;
    let best: string | null = null;
    let bestVal = 0;
    for (const f of FRAMES) {
      const r = stats.frames[f];
      if (r.win + r.loss < 5) continue;
      const v = netR(r);
      if (v > bestVal) { bestVal = v; best = f; }
    }
    return best;
  })();
  const t0 = stats?.today && stats.todayStart && stats.todayStart >= dayStart ? stats.today : null;
  const todayDecided = t0 ? t0.win + t0.loss : 0;
  const todayRate = t0?.winRate ?? null;
  const todayLabel = new Date(dayStart).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

  const decided = stats ? stats.total.win + stats.total.loss : 0;
  const rate = stats?.total.winRate;

  return (
    <>
      <section className="px-[20px] pt-[28px] pb-[18px] text-center">
        <h1 style={{ fontSize: 38, fontWeight: 800, letterSpacing: -1.3, color: 'var(--ink)' }}>
          Signals Record<span style={{ color: 'var(--gold)' }}>.</span>
        </h1>
        <p style={{ maxWidth: 340, margin: '14px auto 0', color: 'var(--ink-2)', fontSize: 14, lineHeight: 1.65 }}>
          Every XAU/USD entry signal we issue is logged automatically and checked against the market. Wins and losses, nothing hidden.
        </p>
      </section>

      {error && (
        <div className="mx-[20px] mb-[18px]" style={{ ...card, fontSize: 14, color: 'var(--ink-2)' }}>
          The track record could not be loaded right now. Please try again shortly.
        </div>
      )}

      {!stats && !error && (
        <div className="mx-[20px] mb-[18px]" style={{ ...card, fontSize: 14, color: 'var(--ink-3)', textAlign: 'center' }}>
          Loading…
        </div>
      )}

      {stats && (
        <>
          <div className="dt-2">
          <div className="mx-[20px] mb-[14px]" style={{ ...card, textAlign: 'center', padding: '22px 16px' }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', color: 'var(--ink-3)', textTransform: 'uppercase' }}>
              Overall win rate
            </div>
            <div style={{ fontSize: 56, fontWeight: 800, letterSpacing: -2, margin: '6px 0 2px',
              color: rate == null ? 'var(--ink-3)' : rate >= 50 ? 'var(--green)' : 'var(--red)' }}>
              {rate == null ? '—' : `${rate}%`}
            </div>
            <div style={{ fontSize: 13, color: 'var(--ink-2)' }}>
              {decided > 0
                ? counts(stats.total)
                : 'Tracking has just started. Results appear here as trades close.'}
            </div>
            {stats.since && (
              <div style={{ fontSize: 11, color: 'var(--ink-4)', marginTop: 8 }}>
                Tracking since {new Date(stats.since).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
              </div>
            )}
          </div>

          <div className="mx-[20px] mb-[14px]" style={{ ...card, textAlign: 'center', padding: '22px 16px' }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', color: 'var(--ink-3)', textTransform: 'uppercase' }}>
              Today&apos;s win rate
            </div>
            <div style={{ fontSize: 56, fontWeight: 800, letterSpacing: -2, margin: '6px 0 2px',
              color: todayRate == null ? 'var(--ink-3)' : todayRate >= 50 ? 'var(--green)' : 'var(--red)' }}>
              {todayRate == null ? '—' : `${todayRate}%`}
            </div>
            <div style={{ fontSize: 13, color: 'var(--ink-2)' }}>
              {todayDecided > 0 && t0
                ? `${counts(t0)}${t0.open ? ` · ${t0.open} open` : ''}`
                : t0 && t0.open > 0
                  ? `${t0.open} open ${t0.open === 1 ? 'trade' : 'trades'} · no closed trades yet today`
                  : 'No closed trades yet today.'}
            </div>
            <div style={{ fontSize: 11, color: 'var(--ink-4)', marginTop: 8 }}>
              {todayLabel} · resets daily at 00:00 UTC
            </div>
          </div>

          </div>{/* /dt-2 overall + today */}

          <div className="dt-2">
          <div className="mx-[20px] mb-[14px]" style={card}>
            <h2 style={{ fontSize: 15, fontWeight: 800, color: 'var(--ink)', marginBottom: 12 }}>By timeframe</h2>
            {FRAMES.map((f, i) => {
              const r = stats.frames[f];
              const n = r.win + r.loss;
              const nr = netR(r);
              return (
                <div key={f} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
                  padding: '10px 0', borderTop: i ? '1px solid var(--border)' : 'none' }}>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink)', display: 'flex', alignItems: 'center', gap: 8 }}>
                      {FRAME_LABEL[f]}
                      {f === bestFrame && (
                        <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', padding: '3px 8px',
                          borderRadius: 20, color: 'var(--gold)', background: 'var(--gold-bg)' }}>MOST PROFITABLE</span>
                      )}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 2 }}>
                      {n > 0 ? `${r.win}W · ${r.loss}L · ${r.expired} expired` : 'No closed trades yet'}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 20, fontWeight: 800,
                      color: r.winRate == null ? 'var(--ink-3)' : r.winRate >= 50 ? 'var(--green)' : 'var(--red)' }}>
                      {r.winRate == null ? '—' : `${r.winRate}%`}
                    </div>
                    <div style={{ fontSize: 11, fontWeight: 700, marginTop: 2,
                      color: n === 0 ? 'var(--ink-4)' : nr > 0 ? 'var(--green)' : nr < 0 ? 'var(--red)' : 'var(--ink-3)' }}>
                      {n === 0 ? '—' : `Net ${fmtR(nr)}`}
                    </div>
                  </div>
                </div>
              );
            })}
            <div style={{ fontSize: 11, color: 'var(--ink-4)', marginTop: 10, lineHeight: 1.6 }}>
              Net is profit in R, where 1R is the stop-loss distance: a win earns +0.5R, a loss costs 1R. A timeframe needs a win rate above about 67% to come out ahead.
            </div>
          </div>

          {stats.reversal && stats.standard && (
            <div className="mx-[20px] mb-[14px]" style={card}>
              <h2 style={{ fontSize: 15, fontWeight: 800, color: 'var(--ink)', marginBottom: 12 }}>Trend vs reversal signals</h2>
              {[
                { label: 'Trend & momentum', note: 'With the move', r: stats.standard, risk: false },
                { label: 'Reversals', note: 'Counter-trend · high risk', r: stats.reversal, risk: true },
              ].map((x, i) => {
                const n = x.r.win + x.r.loss;
                return (
                  <div key={x.label} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
                    padding: '10px 0', borderTop: i ? '1px solid var(--border)' : 'none' }}>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink)', display: 'flex', alignItems: 'center', gap: 8 }}>
                        {x.label}
                        {x.risk && (
                          <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', padding: '3px 8px',
                            borderRadius: 20, color: 'var(--red)', background: 'var(--red-bg)' }}>HIGH RISK</span>
                        )}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 2 }}>
                        {x.note} · {n > 0 ? `${x.r.win}W · ${x.r.loss}L · ${x.r.expired} expired` : 'No closed trades yet'}
                      </div>
                    </div>
                    <div style={{ fontSize: 20, fontWeight: 800,
                      color: x.r.winRate == null ? 'var(--ink-3)' : x.r.winRate >= 50 ? 'var(--green)' : 'var(--red)' }}>
                      {x.r.winRate == null ? '—' : `${x.r.winRate}%`}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          </div>{/* /dt-2 timeframe + reversal */}
        </>
      )}

      <div className="dt-2">
        {stats && (
          <div className="mx-[20px] mb-[14px]" style={card}>
            <h2 style={{ fontSize: 15, fontWeight: 800, color: 'var(--ink)' }}>Today&apos;s signal entries</h2>
            <div style={{ fontSize: 11, color: 'var(--ink-3)', margin: '3px 0 12px' }}>
              {todayLabel} · resets daily at 00:00 UTC +0
            </div>
            {todays.length === 0 && (
              <div style={{ fontSize: 13, color: 'var(--ink-3)' }}>No signal entries yet today. New entries appear here as they are issued.</div>
            )}
            {todays.map((t, i) => {
              const st = STATUS[t.status];
              if (t.masked) {
                return (
                  <div key={t.id} style={{ padding: '10px 0', borderTop: i ? '1px solid var(--border)' : 'none' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink)' }}>
                        <i className="fa-solid fa-lock" style={{ color: 'var(--gold)', marginRight: 8, fontSize: 12 }} />
                        {FRAME_LABEL[t.frame]} signal in progress
                      </div>
                      <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', padding: '3px 8px',
                        borderRadius: 20, color: st.color, background: st.bg }}>{st.label}</span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 4, lineHeight: 1.6 }}>
                      Direction, entry, take profit and stop loss of live signals are for members. The result appears here once the trade closes.{' '}
                      {user
                        ? <Link href="/subscribe" style={{ color: 'var(--gold)', fontWeight: 700 }}>Get access</Link>
                        : <><Link href="/signup" style={{ color: 'var(--gold)', fontWeight: 700 }}>Create an account</Link> or <Link href="/login" style={{ color: 'var(--gold)', fontWeight: 700 }}>sign in</Link></>}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--ink-4)', marginTop: 2 }}>{when(t.openedAt)}</div>
                  </div>
                );
              }
              return (
                <div key={t.id} style={{ padding: '10px 0', borderTop: i ? '1px solid var(--border)' : 'none' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink)' }}>
                      <span style={{ color: t.dir === 'LONG' ? 'var(--green)' : 'var(--red)' }}>{t.dir}</span>
                      {' · '}{FRAME_LABEL[t.frame]}
                    </div>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
                      {t.reversal && (
                        <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', padding: '3px 8px',
                          borderRadius: 20, color: 'var(--red)', background: 'var(--red-bg)' }}>REVERSAL · HIGH RISK</span>
                      )}
                      <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', padding: '3px 8px',
                        borderRadius: 20, color: st.color, background: st.bg }}>{st.label}</span>
                    </div>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 4, lineHeight: 1.6 }}>
                    Entry ${fmt(t.entry)} · TP ${fmt(t.tp1)} · SL ${fmt(t.sl)}
                    {t.exitPrice != null && t.status !== 'expired' ? ` · Exit $${fmt(t.exitPrice)}` : ''}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--ink-4)', marginTop: 2 }}>{when(t.openedAt)}</div>
                </div>
              );
            })}
          </div>
        )}
      <div className="mx-[20px] mb-[14px]" style={card}>
        <h2 style={{ fontSize: 15, fontWeight: 800, color: 'var(--ink)', marginBottom: 12 }}>How it is measured</h2>
        <div style={{ fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.75 }}>
          <p style={{ marginBottom: 10 }}>
            Whenever an Entry Signal (10 min, 1 hour, 4 hour or 24 hour, trend or reversal) says LONG or SHORT, the trade is logged at the live price with a stop loss and take profit. To stay selective, at most 15 signals are issued a day: 5 per session (morning 00:00 to 08:00, afternoon 08:00 to 16:00, evening 16:00 to 24:00 UTC), shared across the four timeframes so each gets a fair sample.
          </p>
          <p style={{ marginBottom: 10 }}>
            <strong style={{ color: 'var(--ink)' }}>Win:</strong> take profit 1 is reached before the stop loss, within the timeframe. <strong style={{ color: 'var(--ink)' }}>Loss:</strong> the stop loss is reached first. <strong style={{ color: 'var(--ink)' }}>Expired:</strong> neither was reached in time. Win rate is wins divided by wins plus losses; expired trades are listed but not counted.
          </p>
          <p style={{ marginBottom: 10 }}>
            <strong style={{ color: 'var(--ink)' }}>Reversal signals</strong> (REVERSAL LONG/SHORT on 4 hour, LONG/SHORT (REVERSAL) on 24 hour) trade against the current move, so they are tagged high risk and also reported separately above. They are included in the overall win rate.
          </p>
          <p>
            Prices are checked about once a minute, so very fast spikes between checks can be missed. No spread, commission or slippage is included. Trades are not logged when the market is closed.
          </p>
        </div>
      </div>
      </div>{/* /dt-2 recent + method */}

      <div className="mx-[20px] mb-[18px]" style={{ fontSize: 12, color: 'var(--ink-3)', lineHeight: 1.65 }}>
        Past results do not guarantee future performance. Signals are algorithmic estimates, not financial advice. Trading gold carries significant risk.
      </div>

      <div className="mx-[20px] mb-[24px]" style={{ textAlign: 'center' }}>
        <Link href="/predict" style={{ display: 'inline-block', padding: '12px 22px', borderRadius: 12, fontSize: 14,
          fontWeight: 800, background: 'var(--gold)', color: '#000', textDecoration: 'none' }}>
          See live signals
        </Link>
      </div>

      <Footer />
    </>
  );
}
