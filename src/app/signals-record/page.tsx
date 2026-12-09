'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Footer from '@/components/Footer';

interface Trade {
  id: string; frame: string; dir: 'LONG' | 'SHORT'; entry: number; sl: number; tp1: number;
  status: 'open' | 'win' | 'loss' | 'expired'; exitPrice: number | null;
  openedAt: number; closedAt: number | null; reversal?: boolean;
}
interface Row { win: number; loss: number; expired: number; winRate: number | null }
interface Stats {
  since: number | null; total: Row; frames: Record<string, Row>; recent: Trade[]; open: number;
  reversal?: Row; standard?: Row; todayStart?: number;
  today?: Row & { open: number };
}

const FRAME_LABEL: Record<string, string> = { '10m': '10 min', '1h': '1 hour', '4h': '4 hour', '24h': '24 hour' };
const FRAMES = ['10m', '1h', '4h', '24h'];

const card: React.CSSProperties = {
  background: 'var(--bg-2)', border: '1px solid var(--border)', borderRadius: 16, padding: 16,
};

function counts(r: { win: number; loss: number; expired: number }) {
  return `${r.win} ${r.win === 1 ? 'win' : 'wins'} · ${r.loss} ${r.loss === 1 ? 'loss' : 'losses'} · ${r.expired} expired`;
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
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch('/api/track-record')
        .then(r => (r.ok ? r.json() : Promise.reject()))
        .then(d => { if (alive) { setStats(d); setError(false); } })
        .catch(() => { if (alive) setStats(prev => { if (!prev) setError(true); return prev; }); });
    load();
    const id = setInterval(load, 60000);
    return () => { alive = false; clearInterval(id); };
  }, []);

  // Guard against a cached response from before midnight UTC: only show entries opened today.
  const dayStart = Math.floor(Date.now() / 86400000) * 86400000;
  const todays = stats ? stats.recent.filter(t => t.openedAt >= dayStart) : [];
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
          Track Record<span style={{ color: 'var(--gold)' }}>.</span>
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

          <div className="mx-[20px] mb-[14px]" style={card}>
            <h2 style={{ fontSize: 15, fontWeight: 800, color: 'var(--ink)', marginBottom: 12 }}>By timeframe</h2>
            {FRAMES.map((f, i) => {
              const r = stats.frames[f];
              const n = r.win + r.loss;
              return (
                <div key={f} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
                  padding: '10px 0', borderTop: i ? '1px solid var(--border)' : 'none' }}>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink)' }}>{FRAME_LABEL[f]}</div>
                    <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 2 }}>
                      {n > 0 ? `${r.win}W · ${r.loss}L · ${r.expired} expired` : 'No closed trades yet'}
                    </div>
                  </div>
                  <div style={{ fontSize: 20, fontWeight: 800,
                    color: r.winRate == null ? 'var(--ink-3)' : r.winRate >= 50 ? 'var(--green)' : 'var(--red)' }}>
                    {r.winRate == null ? '—' : `${r.winRate}%`}
                  </div>
                </div>
              );
            })}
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

          <div className="mx-[20px] mb-[14px]" style={card}>
            <h2 style={{ fontSize: 15, fontWeight: 800, color: 'var(--ink)' }}>Today&apos;s signal entries</h2>
            <div style={{ fontSize: 11, color: 'var(--ink-3)', margin: '3px 0 12px' }}>
              {todayLabel} · resets daily at 00:00 UTC (1:00 AM Lagos)
            </div>
            {todays.length === 0 && (
              <div style={{ fontSize: 13, color: 'var(--ink-3)' }}>No signal entries yet today. New entries appear here as they are issued.</div>
            )}
            {todays.map((t, i) => {
              const st = STATUS[t.status];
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
        </>
      )}

      <div className="mx-[20px] mb-[14px]" style={card}>
        <h2 style={{ fontSize: 15, fontWeight: 800, color: 'var(--ink)', marginBottom: 12 }}>How it is measured</h2>
        <div style={{ fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.75 }}>
          <p style={{ marginBottom: 10 }}>
            Whenever an Entry Signal (10 min, 1 hour, 4 hour or 24 hour) says LONG or SHORT, the trade is logged at the live price with the same stop loss and take profit shown in the signal popup.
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
