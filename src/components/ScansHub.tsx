import React, { useState } from 'react';
import {
  Radar,
  Layers,
  Play,
  Loader2,
  TrendingUp,
  TrendingDown,
  Eye,
  EyeOff,
  Plus,
  BarChart2,
  Info,
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  Scale,
  ChevronDown,
  ChevronRight,
  Target,
  Clock3,
  ArrowLeft,
} from 'lucide-react';
import { formatPrice, formatPercent, formatDate } from '../utils/formatters';
import { WatchItem } from '../types';
import { apiUrl } from '../config';

interface ScansHubProps {
  onBack: () => void;
  isOpenReversal: () => void;
  isOpenTd: () => void;
  onSelectStock: (symbol: string) => void;
  onAddToPortfolio: (symbol: string) => void;
  watchlist?: WatchItem[];
  onToggleWatch?: (symbol: string) => void;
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

type Verdict = 'GUVCLU_TEYIT' | 'TEYITLI' | 'ZAYIF_TEYIT' | 'TD_TEYIT_BEKLIYOR' | 'CELISKI' | 'TEK_TARAMA';

interface CombinedRow {
  symbol: string;
  close: number;
  change: number | null;
  sector: string | null;
  verdict: Verdict;
  verdictLabel: string;
  verdictColor: 'emerald' | 'sky' | 'amber' | 'rose' | 'slate';
  agree: boolean;
  combinedScore: number;
  direction: 'bull' | 'bear';
  consensus: number;
  headline: string;
  reasons: string[];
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
    setupCount: number;
    perfect: boolean;
    permuted: boolean;
    recycled: boolean;
    countdownCount: number;
    qualified: boolean;
    tdstSupport: number | null;
    tdstResistance: number | null;
    signals: ScanSignal[];
    breakdowns: ScanBreakdown[];
  } | null;
}

interface HubSummary {
  universe: number;
  reversalCount: number;
  tdCount: number;
  commonCount: number;
  strongCount: number;
  confirmedCount: number;
  pendingCount: number;
  conflictCount: number;
  reversalOnlyCount: number;
  tdOnlyCount: number;
  ms: number;
  cached: boolean;
}

const VERDICT_STYLE: Record<Verdict, { box: string; chip: string }> = {
  GUVCLU_TEYIT: { box: 'border-emerald-500/40 bg-emerald-950/20', chip: 'bg-emerald-500 text-slate-950' },
  TEYITLI: { box: 'border-sky-500/30 bg-sky-950/20', chip: 'bg-sky-500/25 text-sky-200 border border-sky-500/40' },
  TD_TEYIT_BEKLIYOR: { box: 'border-amber-500/25 bg-amber-950/10', chip: 'bg-amber-500/20 text-amber-200 border border-amber-500/35' },
  CELISKI: { box: 'border-rose-500/30 bg-rose-950/15', chip: 'bg-rose-500/20 text-rose-200 border border-rose-500/40' },
  ZAYIF_TEYIT: { box: 'border-slate-700 bg-slate-900/40', chip: 'bg-slate-700/60 text-slate-300' },
  TEK_TARAMA: { box: 'border-slate-800 bg-slate-900/30', chip: 'bg-slate-800 text-slate-400' },
};

const FILTERS: { key: string; label: string; verdicts: Verdict[] | null }[] = [
  { key: 'all', label: 'Tümü', verdicts: null },
  { key: 'teyit', label: 'Te-yitli', verdicts: ['GUVCLU_TEYIT', 'TEYITLI', 'ZAYIF_TEYIT'] },
  { key: 'pending', label: 'TD teyit bekliyor', verdicts: ['TD_TEYIT_BEKLIYOR'] },
  { key: 'conflict', label: 'Çelişki', verdicts: ['CELISKI'] },
  { key: 'single', label: 'Tek tarama', verdicts: ['TEK_TARAMA'] },
];

function StatTile({
  label,
  value,
  sub,
  tone = 'slate',
  icon: Icon,
}: {
  label: string;
  value: string | number;
  sub?: string;
  tone?: 'slate' | 'emerald' | 'amber' | 'rose' | 'sky';
  icon?: React.ComponentType<{ className?: string }>;
}) {
  const tones = {
    slate: 'text-slate-300 border-slate-800',
    emerald: 'text-emerald-300 border-emerald-500/30',
    amber: 'text-amber-300 border-amber-500/30',
    rose: 'text-rose-300 border-rose-500/30',
    sky: 'text-sky-300 border-sky-500/30',
  };
  return (
    <div className={`p-3 rounded-xl bg-slate-900/70 border ${tones[tone]}`}>
      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-slate-500 font-bold mb-1">
        {Icon && <Icon className="w-3 h-3" />}
        {label}
      </div>
      <div className="text-lg font-bold font-mono">{value}</div>
      {sub && <div className="text-[10px] text-slate-500 mt-0.5">{sub}</div>}
    </div>
  );
}

function ConsensusBar({ value }: { value: number }) {
  const pct = Math.min(100, Math.abs(value));
  const pos = value >= 0;
  return (
    <div className="flex items-center gap-1.5" title={`Uzlaşı gücü: ${value} (-100 çelişki, +100 tam te-yit)`}>
      <div className="flex-1 h-1.5 rounded-full bg-slate-800 relative overflow-hidden min-w-[50px]">
        <div
          className={`absolute top-0 bottom-0 ${pos ? 'bg-emerald-500 left-1/2' : 'bg-rose-500 right-1/2'}`}
          style={{ width: `${pct / 2}%` }}
        />
        <div className="absolute left-1/2 top-0 bottom-0 w-px bg-slate-600" />
      </div>
      <span className={`font-mono text-[10px] font-bold ${pos ? 'text-emerald-400' : 'text-rose-400'}`}>
        {value > 0 ? '+' : ''}
        {value}
      </span>
    </div>
  );
}

export const ScansHub: React.FC<ScansHubProps> = ({
  onBack,
  isOpenReversal,
  isOpenTd,
  onSelectStock,
  onAddToPortfolio,
  watchlist,
  onToggleWatch,
}) => {
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<CombinedRow[]>([]);
  const [summary, setSummary] = useState<HubSummary | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('teyit');
  const [minScore, setMinScore] = useState('0');
  const [limit, setLimit] = useState('649');
  const [expanded, setExpanded] = useState<string | null>(null);

  const run = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(apiUrl(`/api/scan-hub?limit=${limit}&minScore=${minScore}`));
      const json = await res.json();
      if (json.success) {
        setRows(json.rows || []);
        setSummary(json.summary);
      } else {
        setError(json.error || 'Tarama başarısız');
      }
    } catch {
      setError('Bağlantı hatası');
    } finally {
      setLoading(false);
    }
  };

  const activeFilter = FILTERS.find((f) => f.key === filter);
  const visible = activeFilter?.verdicts ? rows.filter((r) => activeFilter.verdicts!.includes(r.verdict)) : rows;
  const isBull = (d: 'bull' | 'bear') => d === 'bull';

  return (
    <div className="space-y-5">
      {/* Portföy ekranına dönüş */}
      <button
        onClick={onBack}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white transition-all"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Portföyüme Dön</span>
      </button>

      {/* --- TARAMA BAŞLATICI KARTLARI --- */}
      <div className="grid md:grid-cols-2 gap-4">
        <button
          onClick={isOpenReversal}
          className="group text-left p-4 rounded-2xl bg-slate-900/70 border border-amber-500/25 hover:border-amber-500/50 hover:bg-slate-900 transition-all"
        >
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25">
              <Radar className="w-5 h-5 text-amber-400 group-hover:scale-110 transition-transform" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-bold text-white">Dönüş Taraması</h3>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/25 font-bold">
                  {summary ? `${summary.reversalCount} hisse` : 'momentum'}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                RSI uyumsuzluğu, MACD kesişimi, Supertrend dönüşü, EMA kırılımı + hacim, BOS, Golden/Death Cross, Stokastik.
                10 sinyal 3 aşamalı puanlama.
              </p>
              <span className="inline-flex items-center gap-1.5 mt-2.5 text-xs font-bold text-amber-300">
                <Play className="w-3.5 h-3.5" />
                Taramayı Başlat
              </span>
            </div>
          </div>
        </button>

        <button
          onClick={isOpenTd}
          className="group text-left p-4 rounded-2xl bg-slate-900/70 border border-sky-500/25 hover:border-sky-500/50 hover:bg-slate-900 transition-all"
        >
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-sky-500/10 border border-sky-500/25">
              <Layers className="w-5 h-5 text-sky-400 group-hover:scale-110 transition-transform" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-bold text-white">TD Sequential</h3>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/25 font-bold">
                  {summary ? `${summary.tdCount} hisse` : '9 / 13'}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Tom DeMark: Price Flip → Setup 9 → Countdown 13. Perfect, Permuted, Recycled, TDST ve Qualify kurallarıyla
                tükenme tespiti.
              </p>
              <span className="inline-flex items-center gap-1.5 mt-2.5 text-xs font-bold text-sky-300">
                <Play className="w-3.5 h-3.5" />
                Taramayı Başlat
              </span>
            </div>
          </div>
        </button>
      </div>

      {/* --- ORTAK DEĞERLENDİRME --- */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/50 overflow-hidden">
        <div className="p-4 border-b border-slate-800 bg-slate-950/40">
          <div className="flex items-start gap-3 flex-wrap">
            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
              <Scale className="w-5 h-5 text-emerald-400" />
            </div>
            <div className="flex-1 min-w-[240px]">
              <h3 className="font-bold text-white flex items-center gap-2 flex-wrap">
                Ortak Değerlendirme
                <span className="text-xs px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-normal">
                  iki taramada birden çıkan hisseler
                </span>
              </h3>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                İki tarama <span className="text-slate-300 font-medium">tamamen bağımsız</span> indikatör setleri kullanır
                (momentum vs. tükenme). Aynı hisse üzerinde anlaşmaları gerçek bir teyittir; ayrışmaları da bilgidir.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs flex-wrap">
              <label className="flex items-center gap-1.5 text-slate-300">
                <span>Evren</span>
                <select value={limit} onChange={(e) => setLimit(e.target.value)} className="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1.5 text-slate-200 focus:outline-none focus:border-emerald-500">
                  <option value="100">En likit 100</option>
                  <option value="200">En likit 200</option>
                  <option value="400">En likit 400</option>
                  <option value="649">Tümü (~649)</option>
                </select>
              </label>
              <label className="flex items-center gap-1.5 text-slate-300">
                <span>Min. puan</span>
                <select value={minScore} onChange={(e) => setMinScore(e.target.value)} className="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1.5 text-slate-200 focus:outline-none focus:border-emerald-500">
                  <option value="0">0+ (hepsi)</option>
                  <option value="10">10+</option>
                  <option value="15">15+</option>
                  <option value="20">20+</option>
                </select>
              </label>
              <button
                onClick={run}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold transition-colors disabled:opacity-50"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                <span>{loading ? 'Taranıyor...' : 'Ortak Analizi Başlat'}</span>
              </button>
            </div>
          </div>
        </div>

        {summary && (
          <div className="p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 border-b border-slate-800">
            <StatTile label="Taranan" value={summary.universe} sub={`${summary.ms / 1000 < 1 ? '<1' : (summary.ms / 1000).toFixed(0)} sn${summary.cached ? ' • önbellek' : ''}`} />
            <StatTile label="Dönüş sinyali" value={summary.reversalCount} tone="amber" icon={Radar} />
            <StatTile label="TD sinyali" value={summary.tdCount} tone="sky" icon={Layers} />
            <StatTile label="Ortak" value={summary.commonCount} tone="emerald" icon={Target} />
            <StatTile label="Te-yitli" value={summary.confirmedCount} tone="emerald" icon={CheckCircle2} sub={`${summary.strongCount} güçlü te-yit`} />
            <StatTile label="TD bekliyor" value={summary.pendingCount} tone="amber" icon={Clock3} sub={`${summary.conflictCount} çelişki`} />
          </div>
        )}

        {summary && (
          <div className="px-4 py-3 border-b border-slate-800 bg-slate-950/20 flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-slate-500 font-medium mr-1">Görünüm:</span>
            {FILTERS.map((f) => {
              const n = f.verdicts ? rows.filter((r) => f.verdicts!.includes(r.verdict)).length : rows.length;
              return (
                <button
                  key={f.key}
                  onClick={() => setFilter(f.key)}
                  className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                    filter === f.key
                      ? 'bg-emerald-500 text-slate-950 font-bold'
                      : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                  }`}
                >
                  {f.label} ({n})
                </button>
              );
            })}
          </div>
        )}

        <div className="max-h-[640px] overflow-y-auto">
          {error && <div className="p-4 text-xs text-rose-300">{error}</div>}
          {!loading && !summary && !error && (
            <div className="p-12 text-center text-slate-400 text-sm space-y-2">
              <Scale className="w-7 h-7 mx-auto text-slate-600" />
              <p>Henüz ortak analiz yapılmadı.</p>
              <p className="text-xs text-slate-500">
                “Ortak Analizi Başlat” ile iki tarama birlikte çalıştırılır ve örtüşen hisseler karşılaştırılır.
              </p>
            </div>
          )}
          {loading && (
            <div className="p-12 text-center text-slate-400 text-sm space-y-2">
              <Loader2 className="w-6 h-6 mx-auto animate-spin text-emerald-400" />
              <p>İki tarama paralel çalışıyor (1-2 dk sürebilir)...</p>
            </div>
          )}
          {!loading && summary && visible.length === 0 && (
            <div className="p-10 text-center text-slate-400 text-sm space-y-2">
              <Info className="w-6 h-6 mx-auto text-slate-600" />
              <p>Bu görünümde hisse yok.</p>
              <p className="text-xs text-slate-500">Başka bir filtre seçin veya “Tümü”ne dönün.</p>
            </div>
          )}

          {visible.map((r) => {
            const st = VERDICT_STYLE[r.verdict];
            const isOpen = expanded === r.symbol;
            const bull = isBull(r.direction);
            return (
              <div key={r.symbol} className={`border-b border-slate-800/60 border-l-4 ${st.box}`}>
                <div className="p-3 sm:p-4">
                  <div className="flex flex-wrap items-start gap-3">
                    <div className="min-w-[120px]">
                      <button onClick={() => onSelectStock(r.symbol)} className="text-left hover:text-emerald-400">
                        <div className="font-bold text-white font-mono text-sm">{r.symbol}</div>
                        <div className="text-[11px] text-slate-400">{r.sector || '—'}</div>
                      </button>
                      <div className="font-mono text-xs font-bold text-white mt-1">₺{formatPrice(r.close)}</div>
                      <div className={`font-mono text-[11px] font-semibold ${r.change != null && r.change >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {r.change != null ? formatPercent(r.change) : '—'}
                      </div>
                    </div>

                    <div className="min-w-[180px]">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-bold inline-flex items-center gap-1 ${st.chip}`}>
                          {r.verdict === 'CELISKI' ? (
                            <AlertTriangle className="w-3 h-3" />
                          ) : r.verdict === 'TD_TEYIT_BEKLIYOR' ? (
                            <Clock3 className="w-3 h-3" />
                          ) : r.verdict === 'TEK_TARAMA' ? (
                            <Info className="w-3 h-3" />
                          ) : (
                            <CheckCircle2 className="w-3 h-3" />
                          )}
                          {r.verdictLabel}
                        </span>
                        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-bold border ${
                          bull ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25' : 'bg-rose-500/10 text-rose-300 border-rose-500/25'
                        }`}>
                          {bull ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                          {bull ? 'AL' : 'SAT'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-300 mt-1.5 leading-snug">{r.headline}</div>
                      <div className="text-[10px] text-slate-500 font-mono mt-1">birleşik {r.combinedScore} puan</div>
                      <div className="mt-1.5">
                        <ConsensusBar value={r.consensus} />
                      </div>
                    </div>

                    {/* İki taramanın yan yana karşılaştırması */}
                    <div className="flex-1 min-w-[280px] grid sm:grid-cols-2 gap-2">
                      {r.reversal ? (
                        <div className="p-2 rounded-lg bg-slate-950/50 border border-amber-500/20">
                          <div className="flex items-center gap-1.5 mb-1">
                            <Radar className="w-3 h-3 text-amber-400" />
                            <span className="text-[10px] font-bold text-amber-300 uppercase tracking-wider">Dönüş Taraması</span>
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                            <span className={`font-bold ${isBull(r.reversal.direction) ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {isBull(r.reversal.direction) ? 'AL' : 'SAT'}
                            </span>
                            <span className="text-slate-400">{r.reversal.grade}</span>
                            <span className="font-mono text-slate-300">{r.reversal.score}p</span>
                            <span className="font-mono text-slate-600 text-[10px]">
                              (A{r.reversal.bullScore}/S{r.reversal.bearScore})
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5 truncate">
                            {r.reversal.signals.slice(0, 2).map((s) => s.label).join(' · ') || 'sinyal yok'}
                          </div>
                        </div>
                      ) : (
                        <div className="p-2 rounded-lg bg-slate-950/30 border border-slate-800 border-dashed">
                          <div className="text-[10px] text-slate-600 font-bold uppercase tracking-wider">Dönüş Taraması</div>
                          <div className="text-[10px] text-slate-600 mt-1">aktif sinyal yok</div>
                        </div>
                      )}

                      {r.td ? (
                        <div className="p-2 rounded-lg bg-slate-950/50 border border-sky-500/20">
                          <div className="flex items-center gap-1.5 mb-1">
                            <Layers className="w-3 h-3 text-sky-400" />
                            <span className="text-[10px] font-bold text-sky-300 uppercase tracking-wider">TD Sequential</span>
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                            <span className={`font-bold ${isBull(r.td.direction) ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {isBull(r.td.direction) ? 'AL' : 'SAT'}
                            </span>
                            <span className="text-slate-400">{r.td.phaseLabel}</span>
                            <span className="font-mono text-slate-300">{r.td.score}p</span>
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5 truncate">
                            setup {r.td.setupCount}/9 · cd {r.td.countdownCount}/13
                            {r.td.perfect ? ' · perfect' : ''}
                            {r.td.permuted ? ' · permuted' : ''}
                            {r.td.recycled ? ' · recycled' : ''}
                            {r.td.qualified ? ' · qualify' : ''}
                          </div>
                        </div>
                      ) : (
                        <div className="p-2 rounded-lg bg-slate-950/30 border border-slate-800 border-dashed">
                          <div className="text-[10px] text-slate-600 font-bold uppercase tracking-wider">TD Sequential</div>
                          <div className="text-[10px] text-slate-600 mt-1">aktif sinyal yok</div>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => setExpanded(isOpen ? null : r.symbol)}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400"
                        title={isOpen ? 'Detayı kapat' : 'Gerekçeleri göster'}
                      >
                        {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                      </button>
                      <button onClick={() => onSelectStock(r.symbol)} className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700" title="Hisse detayı">
                        <BarChart2 className="w-4 h-4 text-emerald-400" />
                      </button>
                      {onToggleWatch && (
                        <button
                          onClick={() => onToggleWatch(r.symbol)}
                          className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-sky-300"
                          title={watchlist?.some((w) => w.symbol === r.symbol) ? 'İzlemeden çıkar' : 'İzle'}
                        >
                          {watchlist?.some((w) => w.symbol === r.symbol) ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      )}
                      <button
                        onClick={() => onAddToPortfolio(r.symbol)}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Ekle</span>
                      </button>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="mt-3 pt-3 border-t border-slate-800/70 space-y-3">
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-slate-500 font-bold mb-1.5">Ortak Değerlendirme Gerekçeleri</div>
                        <ul className="space-y-1">
                          {r.reasons.map((x, i) => (
                            <li key={i} className="text-[11px] text-slate-300 flex items-start gap-1.5 leading-relaxed">
                              <span className="text-slate-600 mt-px">•</span>
                              <span>{x}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {r.reversal && r.reversal.signals.length > 0 && (
                        <div>
                          <div className="text-[10px] uppercase tracking-wider text-amber-400/70 font-bold mb-1.5">Dönüş Taraması Sinyalleri</div>
                          <div className="flex flex-wrap gap-1">
                            {r.reversal.signals.map((s) => (
                              <span key={s.key} title={`${s.detail} (+${s.points})`} className="px-1.5 py-0.5 rounded text-[10px] bg-amber-500/10 text-amber-200 border border-amber-500/25 cursor-help">
                                {s.label} +{s.points}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {r.td && (
                        <>
                          {r.td.signals.length > 0 && (
                            <div>
                              <div className="text-[10px] uppercase tracking-wider text-sky-400/70 font-bold mb-1.5">TD Sequential Sinyalleri</div>
                              <div className="flex flex-wrap gap-1">
                                {r.td.signals.map((s) => (
                                  <span key={s.key} title={`${s.detail} (+${s.points})`} className="px-1.5 py-0.5 rounded text-[10px] bg-sky-500/10 text-sky-200 border border-sky-500/25 cursor-help">
                                    {s.label} +{s.points}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                          {r.td.breakdowns.length > 0 && (
                            <div>
                              <div className="text-[10px] uppercase tracking-wider text-rose-400/70 font-bold mb-1.5">TD Bozulma / Uyarıları</div>
                              <div className="space-y-1">
                                {r.td.breakdowns.map((b) => (
                                  <div key={b.key} className={`text-[10px] flex items-start gap-1.5 ${b.fatal ? 'text-rose-300/90' : 'text-amber-300/80'}`}>
                                    {b.fatal ? <ShieldAlert className="w-3 h-3 mt-px shrink-0" /> : <Info className="w-3 h-3 mt-px shrink-0" />}
                                    <span>
                                      <span className="font-bold">{b.label}:</span> {b.detail}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {summary && (
          <div className="p-3 border-t border-slate-800 bg-slate-950/60 text-[11px] text-slate-500 flex items-center justify-between gap-3">
            <span>
              Ortak analiz iki taramayı da çalıştırır ve yalnızca ikisinin birden aktif sinyal verdiği hisseleri listeler.
              Yatırım tavsiyesi değildir.
            </span>
            <span className="shrink-0">
              {visible.length} gösteriliyor / {rows.length} toplam • {formatDate(new Date().toISOString())}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
