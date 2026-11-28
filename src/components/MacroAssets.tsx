import React, { useState, useEffect, useMemo } from 'react';
import {
  Coins,
  TrendingUp,
  TrendingDown,
  Loader2,
  Info,
  RefreshCw,
  Radar,
  Layers,
  ShieldAlert,
  CheckCircle2,
  Clock3,
  ArrowLeft,
  Scale,
  Wallet,
} from 'lucide-react';
import { PriceChart } from './PriceChart';
import { formatPercent, formatLargeNumber } from '../utils/formatters';
import { apiUrl } from '../config';

interface MacroCandle {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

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

interface MacroRow {
  key: string;
  yahoo: string;
  name: string;
  short: string;
  category: string;
  unit: string;
  decimals: number;
  lastClose: number;
  change1d: number | null;
  lastCloseTRYPerGram: number | null;
  returns: Record<string, { stock: number | null; bench: number | null; rel: number | null }>;
  indicators: Record<string, number | boolean | null>;
  candles: MacroCandle[];
  sma50: (number | null)[];
  sma200: (number | null)[];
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
    summary: string;
    setup: { completed: boolean; count: number; perfect: boolean; permuted: boolean; recycled: boolean; tdstSupport: number | null; tdstResistance: number | null };
    countdown: { armed: boolean; count: number; recycle: number; qualified: boolean; completed: boolean };
    signals: ScanSignal[];
    breakdowns: ScanBreakdown[];
  } | null;
  combined: {
    direction: 'bull' | 'bear' | 'none';
    label: string;
    agree: boolean;
    reversalScore: number;
    tdScore: number;
    headline: string;
  };
}

interface MacroCatalogItem {
  key: string;
  name: string;
  short: string;
  category: string;
  unit: string;
  decimals: number;
}

interface MacroAssetsProps {
  onBack: () => void;
}

const CAT_ICON: Record<string, string> = {
  metal: '🥇',
  doviz: '💵',
  emtia: '🛢️',
  borc: '📉',
  kripto: '₿',
};

const GRADE_CLS: Record<string, string> = {
  GUCLU: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  ORTA: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  ZAYIF: 'bg-slate-800 text-slate-400 border-slate-700',
};

function fmt(v: number, d: number) {
  return v.toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
}

function MiniCells({ count, total, tone }: { count: number; total: number; tone: string }) {
  return (
    <div className="flex gap-0.5">
      {Array.from({ length: total }).map((_, i) => (
        <span key={i} className={`w-1.5 h-3 rounded-sm ${i < count ? tone : 'bg-slate-700/40'}`} />
      ))}
    </div>
  );
}

function ScanBlock({
  title,
  icon,
  tone,
  active,
  direction,
  score,
  grade,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  tone: 'amber' | 'sky';
  active: boolean;
  direction?: 'bull' | 'bear';
  score?: number;
  grade?: string;
  children: React.ReactNode;
}) {
  const border = active
    ? tone === 'amber'
      ? 'bg-amber-950/10 border-amber-500/25'
      : 'bg-sky-950/10 border-sky-500/25'
    : 'bg-slate-900/40 border-slate-800 border-dashed';
  return (
    <div className={`p-3 rounded-lg border ${border}`}>
      <div className="flex items-center gap-1.5 mb-2 flex-wrap">
        <span className={active ? (tone === 'amber' ? 'text-amber-400' : 'text-sky-400') : 'text-slate-600'}>{icon}</span>
        <span className={`text-[10px] font-bold uppercase tracking-wider ${active ? (tone === 'amber' ? 'text-amber-300' : 'text-sky-300') : 'text-slate-600'}`}>
          {title}
        </span>
        {active && direction && (
          <>
            <span className={`text-sm font-bold ${direction === 'bull' ? 'text-emerald-400' : 'text-rose-400'}`}>
              {direction === 'bull' ? 'AL' : 'SAT'}
            </span>
            {grade && (
              <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${GRADE_CLS[grade] || 'bg-slate-800 text-slate-400'}`}>
                {grade}
              </span>
            )}
            {score !== undefined && <span className="font-mono text-[11px] text-slate-300">{score}p</span>}
          </>
        )}
      </div>
      {children}
    </div>
  );
}

export const MacroAssets: React.FC<MacroAssetsProps> = ({ onBack }) => {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<MacroRow[]>([]);
  const [catalog, setCatalog] = useState<MacroCatalogItem[]>([]);
  const [catLabels, setCatLabels] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<string>('GC');
  const [error, setError] = useState('');
  const [tradeType, setTradeType] = useState('BUY');
  const [tradeAmount, setTradeAmount] = useState('');
  const [tradeNote, setTradeNote] = useState('');
  const [tradeMsg, setTradeMsg] = useState('');
  const [tradeDate, setTradeDate] = useState(new Date().toISOString().slice(0, 10));
  const [tradePrice, setTradePrice] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(apiUrl('/api/macro-assets'));
      const j = await res.json();
      if (j.success) {
        setRows(j.rows || []);
        setCatalog(j.catalog || []);
        setCatLabels(j.categoryLabels || {});
      } else {
        setError(j.error || 'Makro verisi alınamadı');
      }
    } catch {
      setError('Bağlantı hatası');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const submitMacroTrade = () => {
    if (!active || !tradeAmount) return;
    const amt = Number(tradeAmount);
    if (!isFinite(amt) || amt <= 0) {
      setTradeMsg('Gecerli bir miktar girin');
      return;
    }
    const price = Number(tradePrice) > 0 ? Number(tradePrice) : active.lastClose;
    if (!price) {
      setTradeMsg('Fiyat verisi yok');
      return;
    }
    const units = amt / price;
    const key = 'bist-macro-positions';
    const existing = JSON.parse(localStorage.getItem(key) || '[]');
    existing.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      key: active.key,
      name: active.name,
      short: active.short,
      type: tradeType,
      amount: amt,
      units,
      price,
      currency: active.unit,
      date: new Date(tradeDate + 'T12:00:00').toISOString(),
      note: tradeNote,
    });
    localStorage.setItem(key, JSON.stringify(existing));
    setTradeMsg(`${tradeType === 'BUY' ? 'Alim' : 'Satim'} kaydedildi: ${units.toFixed(6)} birim @ ${price}`);
    setTradeAmount('');
    setTradeNote('');
    setTimeout(() => setTradeMsg(''), 4000);
  };

  const active = useMemo(() => rows.find((r) => r.key === selected) || null, [rows, selected]);
  useEffect(() => {
    if (active) setTradePrice(String(active.lastClose));
  }, [active?.key, active?.lastClose]);

  const byCat = useMemo(() => {
    const m: Record<string, MacroCatalogItem[]> = {};
    catalog.forEach((c) => {
      (m[c.category] = m[c.category] || []).push(c);
    });
    return m;
  }, [catalog]);

  const signalCount = rows.filter((r) => r.reversal && r.reversal.score >= 3).length + rows.filter((r) => r.combined.direction !== 'none').length;

  return (
    <div className="space-y-5">
      {/* Üst çubuk */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white transition-all"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Portföyüme Dön</span>
        </button>
        <div className="flex items-center gap-2">
          {signalCount > 0 && (
            <span className="text-[11px] text-slate-400">
              <span className="text-emerald-400 font-bold">{signalCount}</span> aktif tarama sinyali
            </span>
          )}
          <button
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white transition-all disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Yenile</span>
          </button>
        </div>
      </div>

      <div>
        <h2 className="text-lg font-bold text-white flex items-center gap-2">
          <Coins className="w-5 h-5 text-amber-400" />
          Makro Varlıklar
          <span className="text-xs px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-normal">
            Altın · Gümüş · Döviz · Emtia · Kripto
          </span>
        </h2>
        <p className="text-xs text-slate-400 mt-1 leading-relaxed max-w-4xl">
          Bu varlıklar BIST hisseleriyle <span className="text-slate-300 font-medium">aynı iki tarama motorundan</span> geçer:
          Dönüş Taraması ve TD Sequential. Böylece “altın için de setup 9 çıktı” dediğimizde hisseyle aynı kural geçerli olur.
        </p>
      </div>

      {error && <div className="p-3 rounded-lg bg-rose-950/30 border border-rose-500/30 text-xs text-rose-300">{error}</div>}

      {loading && rows.length === 0 ? (
        <div className="p-12 text-center text-slate-400 text-sm space-y-2">
          <Loader2 className="w-6 h-6 mx-auto animate-spin text-amber-400" />
          <p>Makro verileri çekiliyor...</p>
        </div>
      ) : (
        <div className="grid lg:grid-cols-[260px_1fr] gap-4">
          {/* Varlık listesi */}
          <div className="space-y-3">
            {Object.keys(byCat).map((cat) => (
              <div key={cat} className="rounded-xl border border-slate-800 bg-slate-900/50 overflow-hidden">
                <div className="px-3 py-2 bg-slate-950/50 border-b border-slate-800 text-[10px] uppercase tracking-wider font-bold text-slate-400 flex items-center gap-1.5">
                  <span>{CAT_ICON[cat] || '•'}</span>
                  {catLabels[cat] || cat}
                </div>
                <div className="p-1.5 space-y-1">
                  {byCat[cat].map((c) => {
                    const r = rows.find((x) => x.key === c.key);
                    const isSel = selected === c.key;
                    const hasSignal = r && r.combined.direction !== 'none';
                    const bull = r?.combined.direction === 'bull';
                    return (
                      <button
                        key={c.key}
                        onClick={() => setSelected(c.key)}
                        className={`w-full text-left px-2.5 py-2 rounded-lg transition-colors ${
                          isSel ? 'bg-amber-500/15 border border-amber-500/40' : 'hover:bg-slate-800/60 border border-transparent'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-xs font-bold ${isSel ? 'text-amber-200' : 'text-slate-200'}`}>{c.short}</span>
                          {hasSignal && (
                            <span className={`text-[9px] px-1 py-0.5 rounded font-bold ${bull ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'}`}>
                              {r.combined.label}
                            </span>
                          )}
                        </div>
                        {r ? (
                          <div className="font-mono text-[11px] text-slate-400 mt-0.5">
                            {fmt(r.lastClose, c.decimals)}
                            {r.change1d != null && (
                              <span className={r.change1d >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                                {' '}
                                {formatPercent(r.change1d)}
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="text-[10px] text-slate-600 mt-0.5">veri yok</div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Detay paneli */}
          <div className="space-y-4">
            {!active ? (
              <div className="p-12 text-center text-slate-400 text-sm space-y-2 rounded-xl border border-slate-800 bg-slate-900/50">
                <Info className="w-6 h-6 mx-auto text-slate-600" />
                <p>Soldaki listeden bir varlık seçin.</p>
              </div>
            ) : (
              <>
                {/* Fiyat + grafik */}
                <div className="p-4 rounded-2xl bg-slate-900/50 border border-slate-800">
                  <div className="flex items-start justify-between gap-3 flex-wrap mb-3">
                    <div>
                      <h3 className="font-bold text-white text-base">{active.name}</h3>
                      <div className="text-[11px] text-slate-500 font-mono">Yahoo: {active.yahoo}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-2xl font-bold font-mono text-white">
                        {fmt(active.lastClose, active.decimals)}
                        <span className="text-xs text-slate-500 font-sans ml-1.5">{active.unit}</span>
                      </div>
                      {active.change1d != null && (
                        <div className={`text-xs font-semibold font-mono ${active.change1d >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {active.change1d >= 0 ? <TrendingUp className="w-3 h-3 inline" /> : <TrendingDown className="w-3 h-3 inline" />}{' '}
                          {formatPercent(active.change1d)} (1 gün)
                        </div>
                      )}
                      {active.lastCloseTRYPerGram != null && (
                        <div className="text-[11px] text-amber-300 font-mono mt-1" title="USD/ons × USDTRY ÷ 31,1035 (libre için ÷ 453,592)">
                          ≈ {fmt(active.lastCloseTRYPerGram, 2)} ₺ / gram
                        </div>
                      )}
                    </div>
                  </div>

                  <PriceChart candles={active.candles as any} sma50={active.sma50} sma200={active.sma200} height={240} />

                  {/* Dönem getirileri */}
                  <div className="overflow-x-auto mt-3">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-slate-500 text-[11px]">
                          <th className="text-left font-medium py-1 pr-2">Dönem</th>
                          <th className="text-right font-medium py-1 px-2">Getiri</th>
                        </tr>
                      </thead>
                      <tbody className="font-mono">
                        {(
                          [
                            ['1 Hafta', 'w1'],
                            ['1 Ay', 'm1'],
                            ['3 Ay', 'm3'],
                            ['6 Ay', 'm6'],
                            ['Yılbaşı', 'ytd'],
                            ['1 Yıl', 'y1'],
                          ] as [string, string][]
                        ).map(([label, k]) => {
                          const r = active.returns[k];
                          const v = r?.stock ?? null;
                          return (
                            <tr key={k} className="border-t border-slate-800/60">
                              <td className="py-1.5 pr-2 text-slate-300 font-sans">{label}</td>
                              <td className={`text-right px-2 ${v != null && v >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                {v != null ? formatPercent(v) : '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Ortak değerlendirme */}
                <div className="p-4 rounded-2xl bg-slate-900/50 border border-slate-800">
                  <div className="flex items-center gap-2 mb-2">
                    <Scale className="w-4 h-4 text-emerald-400" />
                    <h4 className="font-bold text-white text-sm">Ortam Değerlendirme</h4>
                    {active.combined.direction !== 'none' && (
                      <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                        active.combined.direction === 'bull'
                          ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/40'
                          : 'bg-rose-500/20 text-rose-200 border border-rose-500/40'
                      }`}>
                        {active.combined.label}
                      </span>
                    )}
                    {active.combined.agree && (
                      <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-bold">
                        <CheckCircle2 className="w-3 h-3" />
                        Te-yit
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-300">{active.combined.headline}</p>
                </div>

                {/* İki tarama */}
                <div className="grid sm:grid-cols-2 gap-3">
                  <ScanBlock
                    title="Dönüş Taraması"
                    icon={<Radar className="w-3.5 h-3.5" />}
                    tone="amber"
                    active={!!active.reversal && active.reversal.score >= 3}
                    direction={active.reversal?.direction}
                    score={active.reversal?.score}
                    grade={active.reversal?.grade}
                  >
                    {active.reversal && active.reversal.score >= 3 ? (
                      <>
                        <div className="font-mono text-[10px] text-slate-500 mb-2">
                          AL: {active.reversal.bullScore} / SAT: {active.reversal.bearScore}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {active.reversal.signals.map((s) => (
                            <span key={s.key} title={`${s.detail} (+${s.points})`} className="px-1.5 py-0.5 rounded text-[10px] bg-amber-500/10 text-amber-200 border border-amber-500/25 cursor-help">
                              {s.label} +{s.points}
                            </span>
                          ))}
                        </div>
                      </>
                    ) : (
                      <p className="text-[11px] text-slate-500">
                        Aktif dönüş sinyali yok{active.reversal ? ` (skor ${active.reversal.score}, eşik 3)` : ''}.
                      </p>
                    )}
                  </ScanBlock>

                  <ScanBlock
                    title="TD Sequential"
                    icon={<Layers className="w-3.5 h-3.5" />}
                    tone="sky"
                    active={!!active.td && !['YOK', 'BOZULDU', 'IPTAL'].includes(active.td.phase) && active.td.setup.completed && active.td.countdown.armed && active.td.countdown.count >= 1}
                    direction={active.td?.direction}
                    score={active.td?.score}
                    grade={active.td?.grade}
                  >
                    {active.td ? (
                      <>
                        <div className="space-y-1.5 mb-2">
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] text-slate-500 w-16 shrink-0">Setup 9</span>
                            <MiniCells count={active.td.setup.completed ? 9 : active.td.setup.count} total={9} tone="bg-indigo-400" />
                            <span className="font-mono text-[10px] text-slate-400">
                              {active.td.setup.completed ? '9/9' : `${active.td.setup.count}/9`}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] text-slate-500 w-16 shrink-0">Countdown</span>
                            <MiniCells count={active.td.countdown.count} total={13} tone="bg-emerald-500/70" />
                            <span className="font-mono text-[10px] text-slate-400">
                              {active.td.countdown.armed ? `${active.td.countdown.count}/13` : 'kapalı'}
                            </span>
                          </div>
                        </div>
                        <div className="text-[11px] text-slate-300 mb-2">{active.td.summary}</div>
                        {(active.td.setup.perfect || active.td.setup.permuted || active.td.setup.recycled || active.td.countdown.qualified) && (
                          <div className="flex flex-wrap gap-1 mb-2">
                            {active.td.setup.perfect && <span className="px-1.5 py-0.5 rounded text-[10px] bg-amber-500/15 text-amber-300 border border-amber-500/30">Perfect</span>}
                            {active.td.setup.permuted && <span className="px-1.5 py-0.5 rounded text-[10px] bg-fuchsia-500/15 text-fuchsia-300 border border-fuchsia-500/30">Permuted</span>}
                            {active.td.setup.recycled && <span className="px-1.5 py-0.5 rounded text-[10px] bg-violet-500/15 text-violet-300 border border-violet-500/30">Recycled</span>}
                            {active.td.countdown.qualified && <span className="px-1.5 py-0.5 rounded text-[10px] bg-emerald-500/20 text-emerald-200 border border-emerald-500/40">Qualify</span>}
                          </div>
                        )}
                        {active.td.signals.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {active.td.signals.slice(0, 5).map((s) => (
                              <span key={s.key} title={`${s.detail} (+${s.points})`} className="px-1.5 py-0.5 rounded text-[10px] bg-sky-500/10 text-sky-200 border border-sky-500/25 cursor-help">
                                {s.label} +{s.points}
                              </span>
                            ))}
                          </div>
                        )}
                        {active.td.breakdowns.filter((b) => b.fatal).length > 0 && (
                          <div className="mt-2 space-y-1">
                            {active.td.breakdowns
                              .filter((b) => b.fatal)
                              .slice(0, 2)
                              .map((b) => (
                                <div key={b.key} className="text-[10px] text-rose-300/90 flex items-start gap-1.5">
                                  <ShieldAlert className="w-3 h-3 mt-px shrink-0" />
                                  <span>
                                    <span className="font-bold">{b.label}:</span> {b.detail}
                                  </span>
                                </div>
                              ))}
                          </div>
                        )}
                      </>
                    ) : (
                      <p className="text-[11px] text-slate-500">TD verisi yok.</p>
                    )}
                  </ScanBlock>
                </div>

                {/* İndikatörler */}
                <div className="p-4 rounded-2xl bg-slate-900/50 border border-slate-800">
                  <h4 className="font-bold text-white text-sm mb-3">Teknik Göstergeler</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {[
                      ['SMA 50', active.indicators.sma50, 2],
                      ['SMA 200', active.indicators.sma200, 2],
                      ['RSI (14)', active.indicators.rsi14, 1],
                      ['MACD', active.indicators.macd, 2],
                      ['Stoch %K', active.indicators.stochK, 1],
                      ['ATR (14)', active.indicators.atr14, 2],
                      ['BB Üst', active.indicators.bbUpper, 2],
                      ['BB Alt', active.indicators.bbLower, 2],
                    ].map(([label, val, d]) => (
                      <div key={String(label)} className="p-2.5 rounded-lg bg-slate-950/50 border border-slate-800">
                        <div className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">{String(label)}</div>
                        <div className="font-mono text-sm font-bold text-white mt-0.5">
                          {typeof val === 'number' ? fmt(val, Number(d)) : '—'}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 flex items-center gap-4 text-[11px] text-slate-400 flex-wrap">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-0.5 bg-sky-400 inline-block" /> SMA 50
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-0.5 bg-amber-500 inline-block" /> SMA 200
                    </span>
                    <span>
                      SMA50/200:{' '}
                      <span className={active.indicators.aboveSma200 ? 'text-emerald-400' : 'text-rose-400'}>
                        {active.indicators.aboveSma200 ? 'yukarısında' : 'aşağısında'}
                      </span>
                    </span>
                  </div>
                </div>

                {/* Alim / Satim (tarayicida saklanir) */}
                <div className="p-4 rounded-2xl bg-slate-900/50 border border-slate-800">
                  <h4 className="font-bold text-white text-sm mb-3 flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-emerald-400" />
                    Alim / Satim (tarayicida saklanir)
                  </h4>
                  <div className="flex items-center gap-2 mb-3">
                    <button
                      onClick={() => setTradeType('BUY')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${tradeType === 'BUY' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-900 text-slate-400 border border-slate-800'}`}
                    >
                      Al
                    </button>
                    <button
                      onClick={() => setTradeType('SELL')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${tradeType === 'SELL' ? 'bg-rose-500 text-slate-950' : 'bg-slate-900 text-slate-400 border border-slate-800'}`}
                    >
                      Sat
                    </button>
                    <span className="text-[11px] text-slate-500 font-mono ml-auto">
                      Güncel: {fmt(active.lastClose, active.decimals)} {active.unit}
                    </span>
                  </div>
                  <div className="grid sm:grid-cols-4 gap-2 mb-2">
                    <input
                      type="date"
                      value={tradeDate}
                      onChange={(e) => setTradeDate(e.target.value)}
                      className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
                    />
                    <input
                      value={tradePrice}
                      onChange={(e) => setTradePrice(e.target.value)}
                      placeholder={`Fiyat (${active.unit})`}
                      className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
                    />
                    <input
                      value={tradeAmount}
                      onChange={(e) => setTradeAmount(e.target.value)}
                      placeholder={`Miktar (${active.unit})`}
                      className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
                    />
                    <input
                      value={tradeNote}
                      onChange={(e) => setTradeNote(e.target.value)}
                      placeholder="Not (opsiyonel)"
                      className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <button
                    onClick={submitMacroTrade}
                    disabled={!tradeAmount || !active.lastClose}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition-colors disabled:opacity-50"
                  >
                    {tradeType === 'BUY' ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                    <span>{tradeType === 'BUY' ? 'Alim Kaydet' : 'Satim Kaydet'}</span>
                  </button>
                  {tradeMsg && (
                    <div className="mt-2 text-[11px] text-emerald-300 bg-emerald-950/30 border border-emerald-500/25 rounded-lg px-3 py-2">
                      {tradeMsg}
                    </div>
                  )}
                </div>

                {/* Kaynak notu */}
                <div className="p-3 rounded-xl bg-slate-900/40 border border-slate-800 text-[11px] text-slate-500 leading-relaxed">
                  <Info className="w-3.5 h-3.5 inline mr-1" />
                  <span className="text-slate-400 font-medium">Kaynak notu:</span> Altın, gümüş, platin ve bakır için Yahoo
                  Finance spot semboleri (XAUUSD=X gibi) 404 döndürdüğü için COMEX vadeli fiyatları (GC=F, SI=F, PL=F,
                  HG=F) kullanılıyor. TL/gram değeri kendimiz hesaplıyoruz: (USD/ons × USDTRY) ÷ 31,1035 — librelik
                  bakırda ÷ 453,592. Bu, ülkemizde satılan fiziki metalin fiyatına yaklaşık bir kıyaslamadır; ürününüze
                  özel makas ve vergi farkı olabilir. Yatırım tavsiyesi değildir.
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
