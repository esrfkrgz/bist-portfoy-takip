import React, { useState } from 'react';
import {
  X,
  Play,
  TrendingUp,
  TrendingDown,
  Eye,
  EyeOff,
  Plus,
  BarChart2,
  Loader2,
  Info,
  BookOpen,
  ShieldAlert,
  Layers,
} from 'lucide-react';
import { formatPrice, formatPercent, formatDate } from '../utils/formatters';
import { WatchItem } from '../types';
import { apiUrl } from '../config';

interface TdSequentialScannerProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectStock: (symbol: string) => void;
  onAddToPortfolio: (symbol: string) => void;
  watchlist?: WatchItem[];
  onToggleWatch?: (symbol: string) => void;
}

interface TdSignal {
  key: string;
  label: string;
  detail: string;
  points: number;
}

interface TdBreakdown {
  key: string;
  label: string;
  detail: string;
  fatal: boolean;
}

type TdPhase =
  | 'YOK'
  | 'SETUP_GELISIYOR'
  | 'SETUP_9'
  | 'GERI_SAYIM_1_7'
  | 'GERI_SAYIM_8_9'
  | 'GERI_SAYIM_10_12'
  | 'GERI_SAYIM_13'
  | 'GERI_SAYIM_NITELIKLI'
  | 'IPTAL'
  | 'BOZULDU';

interface TdRow {
  symbol: string;
  close: number;
  change: number | null;
  sector: string | null;
  direction: 'bull' | 'bear';
  phase: TdPhase;
  phaseLabel: string;
  score: number;
  quality: number;
  timing: number;
  grade: 'GUCLU' | 'ORTA' | 'ZAYIF';
  setup: {
    completed: boolean;
    count: number;
    perfect: boolean;
    perfectDeferred: boolean;
    intersection: boolean;
    recycled: boolean;
    permuted: boolean;
    barsAgo: number | null;
    tdstResistance: number | null;
    tdstSupport: number | null;
  };
  countdown: {
    armed: boolean;
    count: number;
    recycle: number;
    qualified: boolean;
    completed: boolean;
    barsSince13: number | null;
    bar8Close: number | null;
    bar13Extreme: number | null;
    cancelled: boolean;
    cancelReason: string | null;
  };
  combo: { count: number; active: boolean };
  signals: TdSignal[];
  breakdowns: TdBreakdown[];
  summary: string;
  rsi14: number | null;
  distanceToTdstPct: number | null;
}

const GRADE = {
  GUCLU: { label: 'Güçlü', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  ORTA: { label: 'Orta', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  ZAYIF: { label: 'Zayıf', cls: 'bg-slate-800 text-slate-400 border-slate-700' },
};

const PHASE_TONE: Record<TdPhase, string> = {
  GERI_SAYIM_NITELIKLI: 'bg-emerald-500 text-slate-950',
  GERI_SAYIM_13: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40',
  GERI_SAYIM_10_12: 'bg-amber-500/20 text-amber-200 border-amber-500/40',
  GERI_SAYIM_8_9: 'bg-amber-500/15 text-amber-300/90 border-amber-500/30',
  GERI_SAYIM_1_7: 'bg-sky-500/10 text-sky-300 border-sky-500/25',
  SETUP_9: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  SETUP_GELISIYOR: 'bg-slate-700/50 text-slate-300 border-slate-600',
  IPTAL: 'bg-rose-500/10 text-rose-300 border-rose-500/25',
  BOZULDU: 'bg-slate-800 text-slate-500 border-slate-700',
  YOK: 'bg-slate-800 text-slate-500 border-slate-700',
};

const PHASE_GROUPS = [
  { key: 'GERI_SAYIM_NITELIKLI,GERI_SAYIM_13', label: '13 Tamamlandı', hint: 'En güçlü — tetiklendi' },
  { key: 'GERI_SAYIM_10_12,GERI_SAYIM_8_9', label: '8-12 (yaklaşıyor)', hint: 'Birkaç bar kaldı' },
  { key: 'GERI_SAYIM_1_7,SETUP_9', label: 'Dizi gelişiyor', hint: 'Erken uyarı' },
  { key: 'SETUP_GELISIYOR', label: 'Setup 9 yolda', hint: 'Çok erken' },
];

const PHASE_FILTERS: Record<string, string> = {
  'GERI_SAYIM_NITELIKLI,GERI_SAYIM_13': 'Tetiklenmiş (13)',
  'GERI_SAYIM_10_12,GERI_SAYIM_8_9': 'Yaklaşan (8-12)',
  'GERI_SAYIM_1_7,SETUP_9': 'Gelişen (1-7 + Setup 9)',
  'GERI_SAYIM_NITELIKLI,GERI_SAYIM_13,GERI_SAYIM_10_12,GERI_SAYIM_8_9': 'Sadece olgunlaşan',
  'SETUP_GELISIYOR': 'Setup 9 yolda (çok erken)',
};

function SetupBar({ count, perfect, completed }: { count: number; perfect: boolean; completed: boolean }) {
  return (
    <div className="flex items-center gap-1">
      <div className="flex gap-0.5">
        {Array.from({ length: 9 }).map((_, i) => (
          <span
            key={i}
            className={`w-1.5 h-3.5 rounded-sm ${
              i < count ? (completed ? 'bg-indigo-400' : 'bg-indigo-500/60') : 'bg-slate-700/50'
            }`}
          />
        ))}
      </div>
      <span className="font-mono text-[10px] text-slate-400">{completed ? '9/9' : `${count}/9`}</span>
      {perfect && (
        <span className="text-[9px] px-1 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold">
          PERFECT
        </span>
      )}
    </div>
  );
}

function CountdownBar({
  count,
  armed,
  completed,
  qualified,
  recycle,
}: {
  count: number;
  armed: boolean;
  completed: boolean;
  qualified: boolean;
  recycle: number;
}) {
  const cells = Array.from({ length: 13 }).map((_, i) => i + 1);
  return (
    <div className="flex items-center gap-1">
      <div className="flex gap-0.5">
        {cells.map((n) => {
          const filled = completed || n <= count;
          const is13 = n === 13;
          return (
            <span
              key={n}
              className={`w-1.5 h-3.5 rounded-sm text-[7px] leading-[14px] text-center font-bold ${
                filled
                  ? qualified && is13
                    ? 'bg-emerald-400 text-slate-950'
                    : 'bg-emerald-500/70 text-slate-950'
                  : is13
                    ? 'bg-slate-700 text-slate-400'
                    : n === 8
                      ? 'bg-amber-500/20 text-amber-400'
                      : 'bg-slate-700/40 text-slate-500'
              }`}
            >
              {n}
            </span>
          );
        })}
      </div>
      <span
        className={`font-mono text-[10px] ${
          armed ? (completed ? 'text-emerald-300 font-bold' : count >= 10 ? 'text-amber-300 font-bold' : 'text-slate-300') : 'text-slate-500'
        }`}
      >
        {completed ? (recycle > 0 ? `13✓×${recycle}` : '13✓') : armed ? `${count}/13` : 'kapalı'}
      </span>
    </div>
  );
}

export const TdSequentialScanner: React.FC<TdSequentialScannerProps> = ({
  isOpen,
  onClose,
  onSelectStock,
  onAddToPortfolio,
  watchlist,
  onToggleWatch,
}) => {
  const [direction, setDirection] = useState('both');
  const [limit, setLimit] = useState('200');
  const [minScore, setMinScore] = useState('4');
  const [phaseFilter, setPhaseFilter] = useState('');
  const [showGuide, setShowGuide] = useState(false);
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<TdRow[]>([]);
  const [meta, setMeta] = useState<{ scanned: number; skipped: number; ms: number; cached: boolean } | null>(null);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const run = async () => {
    setLoading(true);
    setError('');
    try {
      const q = new URLSearchParams({ direction, limit, minScore });
      if (phaseFilter) q.set('phases', phaseFilter);
      const res = await fetch(apiUrl(`/api/td-sequential?${q.toString()}`));
      const json = await res.json();
      if (json.success) {
        setRows(json.results || []);
        setMeta({ scanned: json.scanned, skipped: json.skipped, ms: json.ms, cached: !!json.cached });
      } else {
        setError(json.error || 'Tarama başarısız');
      }
    } catch {
      setError('Bağlantı hatası');
    } finally {
      setLoading(false);
    }
  };

  const strong = rows.filter((r) => r.grade === 'GUCLU').length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md overflow-y-auto">
      <div className="relative w-full max-w-7xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
        <div className="p-4 sm:p-5 border-b border-slate-800 bg-slate-950/60 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-white flex items-center gap-2 flex-wrap">
              TD Sequential Taraması
              <span className="text-xs px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-normal">
                Price Flip → Setup 9 → Countdown 13
              </span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Tom DeMark yöntemi: 9 ardışık momentum barı + 13 barlık geri sayım ile tükenme (yorgunluk) tespiti.
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => setShowGuide((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                showGuide
                  ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
              }`}
              title="TD Sequential nasıl çalışır?"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Nasıl Çalışır?</span>
            </button>
            <button onClick={onClose} className="p-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* --- NASIL ÇALIŞIR REHBERİ --- */}
        {showGuide && (
          <div className="px-4 sm:px-5 py-4 border-b border-slate-800 bg-sky-950/20 text-xs space-y-3 max-h-[38vh] overflow-y-auto">
            <div className="grid md:grid-cols-3 gap-3">
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
                <div className="font-bold text-sky-300 mb-1.5 flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded bg-sky-500/20 border border-sky-500/40 flex items-center justify-center text-[10px]">1</span>
                  Price Flip (Fiyat Çevrimi)
                </div>
                <p className="text-slate-400 leading-relaxed">
                  <span className="text-rose-300 font-medium">Bearish flip:</span> dünkü kapanış 5 gün öncesinden yüksek, bugünkü kapanış 4 gün öncesinden düşük → alış (buy) setup'ı başlatır.
                </p>
                <p className="text-slate-400 leading-relaxed mt-1.5">
                  <span className="text-emerald-300 font-medium">Bullish flip:</span> tam tersi → satış (sell) setup'ı başlatır. Flip olmadan setup sayılmaz.
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
                <div className="font-bold text-indigo-300 mb-1.5 flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded bg-indigo-500/20 border border-indigo-500/40 flex items-center justify-center text-[10px]">2</span>
                  TD Setup (9 Ardışık Bar)
                </div>
                <p className="text-slate-400 leading-relaxed">
                  Flip'ten sonra <span className="text-slate-200 font-medium">9 ardışık bar</span> gelmeli. Alış setup'ında her bar 4 gün öncesinin altında, satış setup'ında üstünde kapanmalı.
                </p>
                <p className="text-rose-300/90 leading-relaxed mt-1.5">
                  Tek bir bar ihlal ederse dizi sıfırlanır — 9'uncu bara kadar iptal de geçerlidir.
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
                <div className="font-bold text-emerald-300 mb-1.5 flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-[10px]">3</span>
                  TD Countdown (13 Bar)
                </div>
                <p className="text-slate-400 leading-relaxed">
                  Setup bar 9'dan sonra <span className="text-slate-200 font-medium">13 bar</span> sayılır. Alışta close 2 gün öncesinin dibinin altında, satışta tepesinin üstünde olmalı.
                </p>
                <p className="text-slate-300/80 leading-relaxed mt-1.5">
                  <span className="font-medium text-slate-200">Ardışık olmak zorunda değildir</span> — uygun barlar 13'e kadar sayılır. Kritik eşik 8, tetik 13'tür.
                </p>
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-3">
              <div className="rounded-xl border border-emerald-500/20 bg-emerald-950/20 p-3">
                <div className="font-bold text-emerald-300 mb-1.5">Sinyali Güçlendiren Kurallar</div>
                <ul className="space-y-1 text-slate-400">
                  <li><span className="text-emerald-300 font-medium">Perfect Setup (+3):</span> bar 8 veya 9'un dibi, bar 6 ve 7'nin diplerinin altına inmeli.</li>
                  <li><span className="text-emerald-300 font-medium">Permuted Setup (+3):</span> önceki setup 9'a ulaştı ama dönüş gelmedi → bu setup en güçlüsü.</li>
                  <li><span className="text-emerald-300 font-medium">Recycled Setup (+2):</span> önceki setup 7+ bar'da iptal oldu → bu onun devamı.</li>
                  <li><span className="text-emerald-300 font-medium">Qualify (+3):</span> 13. barın dibi, 8. barın kapanışını aşmalı.</li>
                  <li><span className="text-emerald-300 font-medium">Intersection (+1):</span> 8. barda tepeler 3+ eski günün diplerinin üstünde (düzenli iniş).</li>
                  <li><span className="text-emerald-300 font-medium">TDST teması (+2):</span> fiyat setup'ın destek/direnç seviyesine yapışmışsa.</li>
                </ul>
              </div>
              <div className="rounded-xl border border-rose-500/20 bg-rose-950/20 p-3">
                <div className="font-bold text-rose-300 mb-1.5 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Sinyali Bozan Durumlar
                </div>
                <ul className="space-y-1 text-slate-400">
                  <li><span className="text-rose-300 font-medium">TDST kırılması (ölümcül):</span> alış sayımında fiyat setup'ın en yüksek tepesinin üstüne kapandıysa geri sayım iptal olur.</li>
                  <li><span className="text-rose-300 font-medium">Karşı yönde setup (ölümcül):</span> ters yönde 9'luk setup tamamlanırsa mevcut dizi geçersiz.</li>
                  <li><span className="text-rose-300 font-medium">9'dan önce iptal (ölümcül):</span> sayı 9'a ulaşmadan bir bar ihlal ederse dizi sıfırlanır.</li>
                  <li><span className="text-rose-300 font-medium">2. Recycle (ölümcül):</span> 13'e ulaştıktan sonra fiyat aynı yönde devam ediyorsa sistem trendi yeniden üretiyor, dönüş değil.</li>
                  <li><span className="text-slate-300 font-medium">Eskilik (ölümcül):</span> setup 30 bardan eskiyse dizi güncelliğini yitirmiştir.</li>
                </ul>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
              <div className="font-bold text-slate-300 mb-1.5 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5" />
                Puanlama — Kalite ve Zamanlama Ayrı Değerlendirilir
              </div>
              <p className="text-slate-400 leading-relaxed mb-2">
                <span className="text-slate-200 font-medium">KALİTE</span> (setup niteliği + piyasa bağlamı): Perfect / Permuted +3 •
                Setup 9 +3 • Recycled +2 • Gecikmeli perfect +2 • TDST teması +2 • 9-13-9 dizisi +2 • Setup 8/9 +2 •
                Intersection, TD Combo, hacim bitkinliği, konum (yıl dibi/tepe), EMA20, RSI aşırı bölge +1
              </p>
              <p className="text-slate-400 leading-relaxed mb-2">
                <span className="text-slate-200 font-medium">ZAMANLAMA</span> (geri sayım olgunluğu): 13 + Qualify +12 • 13 +8 •
                10-12 arası +6 • 8-9 arası +3 • 1-7 arası +1
              </p>
              <p className="text-slate-400 leading-relaxed">
                <span className="text-rose-300"> her ölümcül bozulma −4</span> • <span className="text-amber-300">her yumuşak uyarı −1</span>.
                <span className="text-slate-200 font-medium">
                  {' '}DeMark kuralı gereği setup tek başına sinyal sayılmaz: “Güçlü” notu almak için toplam ≥14
                  <span className="text-amber-300"> ve</span> zamanlama ≥6 (yani geri sayım en az 8/13) olmalıdır.
                </span>
              </p>
            </div>
          </div>
        )}

        {/* --- FİLTRELER --- */}
        <div className="p-4 border-b border-slate-800 bg-slate-950/30 flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1.5 text-slate-300">
            <span>Yön</span>
            <select value={direction} onChange={(e) => setDirection(e.target.value)} className="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1.5 text-slate-200 focus:outline-none focus:border-emerald-500">
              <option value="both">Tümü</option>
              <option value="bull">AL (buy setup)</option>
              <option value="bear">SAT (sell setup)</option>
            </select>
          </label>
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
            <span>Faz</span>
            <select value={phaseFilter} onChange={(e) => setPhaseFilter(e.target.value)} className="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1.5 text-slate-200 focus:outline-none focus:border-emerald-500">
              <option value="">Tüm fazlar</option>
              {Object.entries(PHASE_FILTERS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-slate-300">
            <span>Min. skor</span>
            <select value={minScore} onChange={(e) => setMinScore(e.target.value)} className="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1.5 text-slate-200 focus:outline-none focus:border-emerald-500">
              <option value="1">1+ (hepsi)</option>
              <option value="4">4+ (minimum anlamlı)</option>
              <option value="6">6+ (orta)</option>
              <option value="9">9+ (sıkı)</option>
              <option value="12">12+ (çok güçlü)</option>
            </select>
          </label>
          <button
            onClick={run}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold transition-colors disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            <span>{loading ? 'Taranıyor (1-2 dk sürebilir)...' : 'Taramayı Başlat'}</span>
          </button>
          {meta && (
            <span className="text-slate-500">
              {meta.scanned} hisse tarandı{meta.skipped > 0 ? `, ${meta.skipped} atlandı` : ''} • {(meta.ms / 1000).toFixed(1)} sn
              {meta.cached ? ' • önbellek' : ''}
              {rows.length > 0 && ` • ${strong} güçlü`}
            </span>
          )}
        </div>

        {/* --- SONUÇLAR --- */}
        <div className="flex-1 overflow-y-auto">
          {error && <div className="p-4 text-xs text-rose-300">{error}</div>}
          {!loading && rows.length === 0 && !error && (
            <div className="p-12 text-center text-slate-400 text-sm space-y-2">
              <Info className="w-6 h-6 mx-auto text-slate-600" />
              <p>Henüz tarama yapılmadı. Filtreleri seçip “Taramayı Başlat”a basın.</p>
              <p className="text-xs text-slate-500">
                Çoğu hissede aktif TD dizisi yoktur — bu normaldir. DeMark dizisi seçici bir sinyaldir.
              </p>
            </div>
          )}
          {rows.length > 0 && (
            <div className="divide-y divide-slate-800/60">
              {rows.map((r) => {
                const g = GRADE[r.grade];
                const isBull = r.direction === 'bull';
                const fatal = r.breakdowns.filter((b) => b.fatal);
                const soft = r.breakdowns.filter((b) => !b.fatal);
                return (
                  <div key={r.symbol} className="p-3 sm:p-4 hover:bg-slate-800/20 transition-colors">
                    <div className="flex flex-wrap items-start gap-3">
                      {/* Hisse + yön */}
                      <div className="min-w-[130px]">
                        <button onClick={() => { onClose(); onSelectStock(r.symbol); }} className="text-left hover:text-emerald-400">
                          <div className="font-bold text-white font-mono text-sm">{r.symbol}</div>
                          <div className="text-[11px] text-slate-400">{r.sector || '—'}</div>
                        </button>
                        <div className="font-mono text-xs font-bold text-white mt-1">₺{formatPrice(r.close)}</div>
                        <div className={`font-mono text-[11px] font-semibold ${r.change != null && r.change >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {r.change != null ? formatPercent(r.change) : '—'}
                        </div>
                      </div>

                      {/* Yön / faz / skor */}
                      <div className="min-w-[150px]">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold border ${
                            isBull ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25' : 'bg-rose-500/10 text-rose-300 border-rose-500/25'
                          }`}>
                            {isBull ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                            {isBull ? 'AL' : 'SAT'}
                          </span>
                          <span className={`text-[10px] px-1.5 py-0.5 rounded border font-bold ${PHASE_TONE[r.phase]}`}>
                            {r.phaseLabel}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 mt-1.5">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-bold border ${g.cls}`}>
                            {r.score} puan
                          </span>
                          {r.rsi14 != null && <span className="text-[10px] text-slate-500 font-mono">RSI {r.rsi14.toFixed(0)}</span>}
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono mt-1" title="Kalite = setup niteliği + piyasa bağlamı | Zamanlama = geri sayımın olgunluğu">
                          K{r.quality} · Z{r.timing}
                        </div>
                        {r.distanceToTdstPct != null && (
                          <div className="text-[10px] text-slate-500 font-mono mt-1">
                            TDST mesafesi %{r.distanceToTdstPct.toFixed(1)}
                          </div>
                        )}
                      </div>

                      {/* Setup + Countdown görselleştirme */}
                      <div className="min-w-[190px] space-y-1.5">
                        <div>
                          <div className="text-[9px] uppercase tracking-wider text-slate-500 font-bold mb-0.5">Setup 9</div>
                          <SetupBar count={r.setup.completed ? 9 : r.setup.count} perfect={r.setup.perfect || r.setup.perfectDeferred} completed={r.setup.completed} />
                        </div>
                        <div>
                          <div className="text-[9px] uppercase tracking-wider text-slate-500 font-bold mb-0.5">Countdown 13</div>
                          <CountdownBar
                            count={r.countdown.count}
                            armed={r.countdown.armed}
                            completed={r.countdown.completed}
                            qualified={r.countdown.qualified}
                            recycle={r.countdown.recycle}
                          />
                        </div>
                        {r.combo.count > 0 && (
                          <div className="text-[10px] text-slate-500 font-mono">TD Combo {r.combo.count}/13</div>
                        )}
                      </div>

                      {/* Sinyaller */}
                      <div className="flex-1 min-w-[220px]">
                        <div className="text-[11px] text-slate-300 mb-1.5 leading-relaxed">{r.summary}</div>
                        <div className="flex flex-wrap gap-1">
                          {r.signals.slice(0, 6).map((s) => (
                            <span
                              key={s.key}
                              title={`${s.detail} (+${s.points})`}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-medium border cursor-help ${
                                isBull ? 'bg-emerald-500/10 text-emerald-200 border-emerald-500/25' : 'bg-rose-500/10 text-rose-200 border-rose-500/25'
                              }`}
                            >
                              {s.label} +{s.points}
                            </span>
                          ))}
                          {r.setup.recycled && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] border bg-violet-500/10 text-violet-300 border-violet-500/25" title="Önceki setup iptal oldu, bu onun devamı">
                              Recycled
                            </span>
                          )}
                          {r.setup.permuted && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] border bg-fuchsia-500/10 text-fuchsia-300 border-fuchsia-500/25" title="En güçlü setup tipi">
                              Permuted
                            </span>
                          )}
                          {r.setup.intersection && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] border bg-teal-500/10 text-teal-300 border-teal-500/25" title="Intersection teyidi">
                              Intersection
                            </span>
                          )}
                          {r.countdown.recycle > 0 && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] border bg-amber-500/10 text-amber-300 border-amber-500/25" title="13'e ulaşıldı ama fiyat devam etti — DeMark: trend sürmesi, tükenme değil">
                              {r.countdown.recycle}. Recycle
                            </span>
                          )}
                          {r.countdown.completed && !r.countdown.recycle && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] border bg-emerald-500/20 text-emerald-200 border-emerald-500/40" title="Geri sayım 13 tamamlandı">
                              13 Tamam
                            </span>
                          )}
                        </div>
                      </div>

                      {/* İşlem */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button onClick={() => { onClose(); onSelectStock(r.symbol); }} className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700" title="Detay">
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
                          onClick={() => { onClose(); onAddToPortfolio(r.symbol); }}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Ekle</span>
                        </button>
                      </div>
                    </div>

                    {/* Bozulma / uyarı satırı */}
                    {(fatal.length > 0 || soft.length > 0) && (
                      <div className="mt-2 pl-3 border-l-2 border-slate-800 space-y-1">
                        {fatal.map((b) => (
                          <div key={b.key} className="text-[10px] text-rose-300/90 flex items-start gap-1.5">
                            <ShieldAlert className="w-3 h-3 mt-px shrink-0" />
                            <span>
                              <span className="font-bold">{b.label}:</span> {b.detail}
                            </span>
                          </div>
                        ))}
                        {soft.map((b) => (
                          <div key={b.key} className="text-[10px] text-amber-300/80 flex items-start gap-1.5">
                            <Info className="w-3 h-3 mt-px shrink-0" />
                            <span>
                              <span className="font-bold">{b.label}:</span> {b.detail}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="p-3 border-t border-slate-800 bg-slate-950/80 text-[11px] text-slate-500 flex items-center justify-between gap-3">
          <span>
            TD Sequential tükenme göstergesidir, fiyat tahmini değildir. Kurallar Tom DeMark’ın tanımladığı 9/13 mantığından
            türetilmiştir; yatırım tavsiyesi değildir.
          </span>
          <span className="shrink-0">{rows.length > 0 ? `${rows.length} sonuç` : ''} {rows.length > 0 && `• ${formatDate(new Date().toISOString())}`}</span>
        </div>
      </div>
    </div>
  );
};
