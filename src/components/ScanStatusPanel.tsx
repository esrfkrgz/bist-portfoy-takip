import React, { useState, useEffect } from 'react';
import { Radar, Layers, Scale, Loader2, ShieldAlert, CheckCircle2, AlertTriangle, Clock3, Info, Gauge } from 'lucide-react';
import { apiUrl } from '../config';

interface ScanSignal {
  key: string;
  label: string;
  detail: string;
  points: number;
}
interface ScanBreakdown {
  key: string;
  label: string;
  detail: string;
  fatal: boolean;
}

interface ScanStatusData {
  combined: {
    verdict: string;
    verdictLabel: string;
    verdictColor: string;
    agree: boolean;
    combinedScore: number;
    direction: 'bull' | 'bear';
    consensus: number;
    headline: string;
    reasons: string[];
  } | null;
  reversal: {
    direction: 'bull' | 'bear';
    score: number;
    grade: string;
    bullScore: number;
    bearScore: number;
    signals: ScanSignal[];
  } | null;
  td: {
    direction: 'bull' | 'bear';
    phase: string;
    phaseLabel: string;
    score: number;
    quality: number;
    timing: number;
    grade: string;
    setup: { count: number; completed: boolean; perfect: boolean; permuted: boolean; recycled: boolean; tdstSupport: number | null; tdstResistance: number | null };
    countdown: { armed: boolean; count: number; recycle: number; qualified: boolean; completed: boolean; cancelled: boolean; cancelReason: string | null };
    signals: ScanSignal[];
    breakdowns: ScanBreakdown[];
  } | null;
}

const VERDICT_CHIP: Record<string, string> = {
  GUVCLU_TEYIT: 'bg-emerald-500 text-slate-950',
  TEYITLI: 'bg-sky-500/25 text-sky-200 border border-sky-500/40',
  TD_TEYIT_BEKLIYOR: 'bg-amber-500/20 text-amber-200 border border-amber-500/35',
  CELISKI: 'bg-rose-500/20 text-rose-200 border border-rose-500/40',
  ZAYIF_TEYIT: 'bg-slate-700/60 text-slate-300',
  TEK_TARAMA: 'bg-slate-800 text-slate-400',
};

const GRADE_CLS: Record<string, string> = {
  GUCLU: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  ORTA: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  ZAYIF: 'bg-slate-800 text-slate-400 border-slate-700',
};

const DEAD_PHASES = new Set(['YOK', 'BOZULDU', 'IPTAL']);

function MiniCells({ count, total, tone }: { count: number; total: number; tone: string }) {
  return (
    <div className="flex gap-0.5">
      {Array.from({ length: total }).map((_, i) => (
        <span
          key={i}
          className={`w-1.5 h-3 rounded-sm ${i < count ? tone : 'bg-slate-700/40'}`}
        />
      ))}
    </div>
  );
}

export const ScanStatusPanel: React.FC<{ symbol: string }> = ({ symbol }) => {
  const [data, setData] = useState<ScanStatusData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    setData(null);
    fetch(apiUrl(`/api/scan-status/${symbol}`))
      .then((r) => r.json())
      .then((j) => {
        if (cancelled) return;
        if (j.success) setData(j);
        else setError(j.error || 'Tarama durumu alınamadı');
      })
      .catch(() => {
        if (!cancelled) setError('Bağlantı hatası');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [symbol]);

  if (loading) {
    return (
      <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
          Tarama durumu hesaplanıyor...
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800">
        <div className="text-xs text-slate-500 flex items-center gap-2">
          <Info className="w-3.5 h-3.5" />
          Tarama durumu alınamadı{error ? `: ${error}` : ''}
        </div>
      </div>
    );
  }

  const { combined, reversal, td } = data;
  const revActive = reversal && reversal.score >= 3;
  const tdActive = td && !DEAD_PHASES.has(td.phase) && td.setup.completed && td.countdown.armed && td.countdown.count >= 1;

  return (
    <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-3">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h4 className="text-sm font-bold text-white flex items-center gap-2">
            <Gauge className="w-4 h-4 text-emerald-400" />
            Tarama Durumu
          </h4>
          <p className="text-xs text-slate-400 mt-0.5">
            Bu hissenin Dönüş Taraması ve TD Sequential’daki mevcut durumu.
          </p>
        </div>
        {combined && (
          <span className={`px-2 py-1 rounded text-[11px] font-bold inline-flex items-center gap-1 ${VERDICT_CHIP[combined.verdict] || 'bg-slate-800 text-slate-400'}`}>
            {combined.verdict === 'CELISKI' ? (
              <AlertTriangle className="w-3 h-3" />
            ) : combined.verdict === 'TD_TEYIT_BEKLIYOR' ? (
              <Clock3 className="w-3 h-3" />
            ) : combined.verdict === 'TEK_TARAMA' ? (
              <Info className="w-3 h-3" />
            ) : (
              <CheckCircle2 className="w-3 h-3" />
            )}
            {combined.verdictLabel}
          </span>
        )}
      </div>

      {combined && (
        <div className="p-3 rounded-lg bg-slate-900/70 border border-slate-800">
          <div className="flex items-center gap-2 mb-1.5">
            <Scale className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Ortak Değerlendirme</span>
            <span className="text-[10px] font-mono text-slate-500 ml-auto">{combined.combinedScore} puan</span>
          </div>
          <p className="text-xs text-slate-200 font-medium">{combined.headline}</p>
          <ul className="mt-2 space-y-1">
            {combined.reasons.map((x, i) => (
              <li key={i} className="text-[11px] text-slate-400 flex items-start gap-1.5 leading-relaxed">
                <span className="text-slate-600 mt-px">•</span>
                <span>{x}</span>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex items-center gap-2">
            <span className="text-[10px] text-slate-500 shrink-0">Uzlaşı</span>
            <div className="flex-1 h-1.5 rounded-full bg-slate-800 relative overflow-hidden">
              <div
                className={`absolute top-0 bottom-0 ${combined.consensus >= 0 ? 'bg-emerald-500 left-1/2' : 'bg-rose-500 right-1/2'}`}
                style={{ width: `${Math.min(100, Math.abs(combined.consensus)) / 2}%` }}
              />
              <div className="absolute left-1/2 top-0 bottom-0 w-px bg-slate-600" />
            </div>
            <span className={`font-mono text-[10px] font-bold shrink-0 ${combined.consensus >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {combined.consensus > 0 ? '+' : ''}
              {combined.consensus}
            </span>
          </div>
        </div>
      )}

      <div className="grid sm:grid-cols-2 gap-3">
        {/* DÖNÜŞ TARAMASI */}
        <div className={`p-3 rounded-lg border ${revActive ? 'bg-amber-950/10 border-amber-500/25' : 'bg-slate-900/40 border-slate-800 border-dashed'}`}>
          <div className="flex items-center gap-1.5 mb-2">
            <Radar className={`w-3.5 h-3.5 ${revActive ? 'text-amber-400' : 'text-slate-600'}`} />
            <span className={`text-[10px] font-bold uppercase tracking-wider ${revActive ? 'text-amber-300' : 'text-slate-600'}`}>
              Dönüş Taraması
            </span>
          </div>
          {reversal && reversal.score >= 3 ? (
            <>
              <div className="flex items-center gap-1.5 flex-wrap mb-2">
                <span className={`text-sm font-bold ${reversal.direction === 'bull' ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {reversal.direction === 'bull' ? 'AL' : 'SAT'}
                </span>
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${GRADE_CLS[reversal.grade] || 'bg-slate-800 text-slate-400'}`}>
                  {reversal.grade}
                </span>
                <span className="font-mono text-[11px] text-slate-300">{reversal.score} puan</span>
                <span className="font-mono text-[10px] text-slate-600">
                  AL:{reversal.bullScore} / SAT:{reversal.bearScore}
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                {reversal.signals.slice(0, 5).map((s) => (
                  <span key={s.key} title={`${s.detail} (+${s.points})`} className="px-1.5 py-0.5 rounded text-[10px] bg-amber-500/10 text-amber-200 border border-amber-500/25 cursor-help">
                    {s.label} +{s.points}
                  </span>
                ))}
              </div>
            </>
          ) : (
            <p className="text-[11px] text-slate-500">
              {reversal
                ? `Aktif dönüş sinyali yok (skor ${reversal.score}, eşik 3).`
                : 'Bu hisse için yeterli fiyat geçmişi yok.'}
            </p>
          )}
        </div>

        {/* TD SEQUENTIAL */}
        <div className={`p-3 rounded-lg border ${tdActive ? 'bg-sky-950/10 border-sky-500/25' : 'bg-slate-900/40 border-slate-800 border-dashed'}`}>
          <div className="flex items-center gap-1.5 mb-2">
            <Layers className={`w-3.5 h-3.5 ${tdActive ? 'text-sky-400' : 'text-slate-600'}`} />
            <span className={`text-[10px] font-bold uppercase tracking-wider ${tdActive ? 'text-sky-300' : 'text-slate-600'}`}>
              TD Sequential
            </span>
          </div>
          {td ? (
            <>
              <div className="flex items-center gap-1.5 flex-wrap mb-2">
                <span className={`text-sm font-bold ${td.direction === 'bull' ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {td.direction === 'bull' ? 'AL' : 'SAT'}
                </span>
                <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-800 text-slate-300 border border-slate-700">
                  {td.phaseLabel}
                </span>
                {tdActive && (
                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${GRADE_CLS[td.grade] || 'bg-slate-800 text-slate-400'}`}>
                    {td.grade}
                  </span>
                )}
                <span className="font-mono text-[11px] text-slate-300">{td.score}p</span>
              </div>

              <div className="space-y-1.5 mb-2">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-slate-500 w-14 shrink-0">Setup 9</span>
                  <MiniCells count={td.setup.completed ? 9 : td.setup.count} total={9} tone="bg-indigo-400" />
                  <span className="font-mono text-[10px] text-slate-400">{td.setup.completed ? '9/9' : `${td.setup.count}/9`}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-slate-500 w-14 shrink-0">Countdown</span>
                  <MiniCells count={td.countdown.count} total={13} tone="bg-emerald-500/70" />
                  <span className="font-mono text-[10px] text-slate-400">
                    {td.countdown.armed ? `${td.countdown.count}/13` : 'kapalı'}
                  </span>
                </div>
              </div>

              {(td.setup.perfect || td.setup.permuted || td.setup.recycled || td.countdown.qualified) && (
                <div className="flex flex-wrap gap-1 mb-2">
                  {td.setup.perfect && <span className="px-1.5 py-0.5 rounded text-[10px] bg-amber-500/15 text-amber-300 border border-amber-500/30">Perfect</span>}
                  {td.setup.permuted && <span className="px-1.5 py-0.5 rounded text-[10px] bg-fuchsia-500/15 text-fuchsia-300 border border-fuchsia-500/30">Permuted</span>}
                  {td.setup.recycled && <span className="px-1.5 py-0.5 rounded text-[10px] bg-violet-500/15 text-violet-300 border border-violet-500/30">Recycled</span>}
                  {td.countdown.qualified && <span className="px-1.5 py-0.5 rounded text-[10px] bg-emerald-500/20 text-emerald-200 border border-emerald-500/40">Qualify</span>}
                </div>
              )}

              {tdActive && td.signals.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {td.signals.slice(0, 4).map((s) => (
                    <span key={s.key} title={`${s.detail} (+${s.points})`} className="px-1.5 py-0.5 rounded text-[10px] bg-sky-500/10 text-sky-200 border border-sky-500/25 cursor-help">
                      {s.label} +{s.points}
                    </span>
                  ))}
                </div>
              )}

              {!tdActive && (
                <p className="text-[11px] text-slate-500 mb-2">
                  Aktif TD dizisi yok. DeMark’a göre setup tek başına sinyal sayılmaz; 9 + 13 birlikte kurulmalıdır.
                </p>
              )}

              {tdActive && td.breakdowns.length > 0 && (
                <div className="mt-2 space-y-1">
                  {td.breakdowns.slice(0, 3).map((b) => (
                    <div key={b.key} className={`text-[10px] flex items-start gap-1.5 ${b.fatal ? 'text-rose-300/90' : 'text-amber-300/80'}`}>
                      {b.fatal ? <ShieldAlert className="w-3 h-3 mt-px shrink-0" /> : <Info className="w-3 h-3 mt-px shrink-0" />}
                      <span>
                        <span className="font-bold">{b.label}:</span> {b.detail}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {td.setup.tdstSupport != null && (
                <div className="mt-2 text-[10px] text-slate-500 font-mono">
                  TDST desteği {td.setup.tdstSupport.toFixed(2)}
                  {td.setup.tdstResistance != null && ` · direnç ${td.setup.tdstResistance.toFixed(2)}`}
                </div>
              )}
            </>
          ) : (
            <p className="text-[11px] text-slate-500">Bu hisse için yeterli fiyat geçmişi yok.</p>
          )}
        </div>
      </div>
    </div>
  );
};
