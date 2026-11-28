import React, { useState, useEffect, useMemo } from 'react';
import {
  Wallet,
  TrendingUp,
  TrendingDown,
  Loader2,
  Info,
  RefreshCw,
  ArrowLeft,
  Scale,
  BarChart2,
  CheckCircle2,
  AlertTriangle,
  Coins,
  ChevronRight,
  ChevronDown,
} from 'lucide-react';
import { PriceChart } from './PriceChart';
import { formatPercent, formatLargeNumber } from '../utils/formatters';
import { apiUrl } from '../config';

interface FundPricePoint {
  date: string;
  close: number;
  value: number;
  grossBenchmarkIndex: number | null;
}

interface FundSeries {
  code: string;
  values: FundPricePoint[];
}

interface TebFund {
  spkCode: string;
  title: string;
  category: string;
  currency: string;
  benchmark: string;
  processHours: string;
}

interface MarifetliTier {
  altLimit: number;
  ustLimit: number;
  hosgeldinOran: number;
  tabelaOran: number;
  vadesizBakiye: number;
  fonEkFaizOrani: number;
  fonAdet: number;
  fonTuru: string;
}

interface VadeliTier {
  tutarMin: number;
  tutarMax: number;
  vadeMin: number;
  vadeMax: number;
  faizOran: number;
}

interface ComparisonResult {
  amount: number;
  days: number;
  stopajOrani: number;
  fund: { code: string; name: string; totalPct: number | null; netAmount: number | null; dailyEquiv: number | null };
  marifetli: { tier: MarifetliTier | null; oran: number; brut: number; net: number; netAmount: number; dailyEquiv: number };
  vadeli: { tier: VadeliTier | null; oran: number; brut: number; net: number; netAmount: number; dailyEquiv: number };
  best: 'fund' | 'marifetli' | 'vadeli';
}

interface TebFundsProps {
  onBack: () => void;
}

function fmt(v: number, d = 4) {
  return v.toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
}

function fmtMoney(v: number) {
  return v.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export const TebFunds: React.FC<TebFundsProps> = ({ onBack }) => {
  const [loading, setLoading] = useState(true);
  const [funds, setFunds] = useState<TebFund[]>([]);
  const [marifetli, setMarifetli] = useState<MarifetliTier[]>([]);
  const [vadeli, setVadeli] = useState<VadeliTier[]>([]);
  const [search, setSearch] = useState('');
  const [selectedCode, setSelectedCode] = useState<string>('');
  const [prices, setPrices] = useState<FundSeries | null>(null);
  const [pricesLoading, setPricesLoading] = useState(false);
  const [error, setError] = useState('');

  // Karşılaştırma
  const [cmpAmount, setCmpAmount] = useState('100000');
  const [cmpDays, setCmpDays] = useState('30');
  const [cmpStopaj, setCmpStopaj] = useState('15');
  const [comparison, setComparison] = useState<ComparisonResult | null>(null);
  const [cmpLoading, setCmpLoading] = useState(false);
  const [cmpError, setCmpError] = useState('');

  // Alım/satım
  const [tradeOpen, setTradeOpen] = useState(false);
  const [tradeType, setTradeType] = useState<'BUY' | 'SELL'>('BUY');
  const [tradeAmount, setTradeAmount] = useState('');
  const [tradeNote, setTradeNote] = useState('');
  const [tradeMsg, setTradeMsg] = useState('');
  const [tradeDate, setTradeDate] = useState(new Date().toISOString().slice(0, 10));
  const [tradePrice, setTradePrice] = useState('');

  const loadAll = async (force = false) => {
    setLoading(true);
    setError('');
    try {
      const [fRes, mRes, vRes] = await Promise.all([
        fetch(apiUrl(`/api/teb/funds${force ? '?refresh=1' : ''}`)),
        fetch(apiUrl(`/api/teb/marifetli${force ? '?refresh=1' : ''}`)),
        fetch(apiUrl(`/api/teb/vadeli${force ? '?refresh=1' : ''}`)),
      ]);
      const parse = async (r: Response, name: string) => {
        const ct = r.headers.get('content-type') || '';
        if (!r.ok || !ct.includes('application/json')) {
          throw new Error(`${name}: sunucu JSON donmedi (HTTP ${r.status}). Sunucuyu yeniden baslatin (npm run dev).`);
        }
        return r.json();
      };
      const fj = await parse(fRes, 'fon listesi');
      const mj = await parse(mRes, 'marifetli');
      const vj = await parse(vRes, 'vadeli');
      if (!fj.success) throw new Error(fj.error || 'Fon listesi alınamadı');
      if (!mj.success) throw new Error(mj.error || 'Marifetli oranları alınamadı');
      if (!vj.success) throw new Error(vj.error || 'Vadeli oranları alınamadı');
      setFunds(fj.funds || []);
      setMarifetli(mj.tiers || []);
      setVadeli(vj.tiers || []);
      if (!selectedCode && fj.funds?.length) setSelectedCode(fj.funds[0].spkCode);
    } catch (e: any) {
      setError(e.message || 'Veri alınamadı');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const loadPrices = async (code: string) => {
    setPricesLoading(true);
    setPrices(null);
    try {
      const endDate = new Date().toISOString().slice(0, 10);
      const beginDate = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const res = await fetch(apiUrl('/api/teb/fund-prices'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ funds: [code], beginDate, endDate }),
      });
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || !ct.includes('application/json')) {
        throw new Error('Fiyat servisi JSON donmedi. Sunucuyu yeniden baslatin.');
      }
      const j = await res.json();
      if (j.success && j.series?.length) setPrices(j.series[0]);
      else setPrices(null);
    } catch {
      setPrices(null);
    } finally {
      setPricesLoading(false);
    }
  };

  useEffect(() => {
    if (selectedCode) loadPrices(selectedCode);
  }, [selectedCode]);

  const selectedFund = useMemo(() => funds.find((f) => f.spkCode === selectedCode) || null, [funds, selectedCode]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return funds.filter(
      (f) =>
        f.spkCode.toLowerCase().includes(q) ||
        f.title.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q)
    );
  }, [funds, search]);

  const lastPoint = prices?.values?.length ? prices.values[prices.values.length - 1] : null;
  useEffect(() => {
    if (lastPoint) setTradePrice(String(lastPoint.close));
  }, [lastPoint?.date, lastPoint?.close]);
  const firstPoint = prices?.values?.length ? prices.values[0] : null;
  const periodReturn = lastPoint && firstPoint ? lastPoint.value - firstPoint.value : null;

  const candleData = useMemo(() => {
    if (!prices?.values?.length) return [];
    return prices.values.map((v) => ({
      t: new Date(v.date).getTime() / 1000,
      o: v.close,
      h: v.close,
      l: v.close,
      c: v.close,
      v: 0,
    }));
  }, [prices]);

  const runCompare = async () => {
    if (!selectedCode) return;
    setCmpLoading(true);
    setCmpError('');
    setComparison(null);
    try {
      const res = await fetch(apiUrl('/api/teb/compare'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fundCode: selectedCode,
          fundName: selectedFund?.title || selectedCode,
          amount: Number(cmpAmount),
          days: Number(cmpDays),
          stopajOrani: Number(cmpStopaj),
        }),
      });
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || !ct.includes('application/json')) {
        throw new Error('Karsilastirma servisi JSON donmedi. Sunucuyu yeniden baslatin.');
      }
      const j = await res.json();
      if (j.success) setComparison(j);
      else setCmpError(j.error || 'Karşılaştırma yapılamadı');
    } catch {
      setCmpError('Bağlantı hatası');
    } finally {
      setCmpLoading(false);
    }
  };

  const submitTrade = () => {
    if (!selectedFund || !tradeAmount) return;
    const amt = Number(tradeAmount);
    if (!isFinite(amt) || amt <= 0) {
      setTradeMsg('Geçerli bir tutar girin');
      return;
    }
    const price = Number(tradePrice) > 0 ? Number(tradePrice) : (lastPoint?.close ?? 0);
    if (!price) {
      setTradeMsg('Fiyat verisi yok');
      return;
    }
    const units = amt / price;
    const key = 'bist-fund-positions';
    const existing = JSON.parse(localStorage.getItem(key) || '[]');
    const pos = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      code: selectedFund.spkCode,
      name: selectedFund.title,
      type: tradeType,
      amount: amt,
      units,
      price,
      date: new Date(tradeDate + 'T12:00:00').toISOString(),
      note: tradeNote,
    };
    existing.push(pos);
    localStorage.setItem(key, JSON.stringify(existing));
    setTradeMsg(`${tradeType === 'BUY' ? 'Alım' : 'Satım'} kaydedildi: ${units.toFixed(4)} birim @ ${fmt(price, 4)}`);
    setTradeAmount('');
    setTradeNote('');
    setTimeout(() => setTradeMsg(''), 4000);
  };

  const groups = useMemo(() => {
    const m: Record<string, TebFund[]> = {};
    filtered.forEach((f) => {
      (m[f.category] = m[f.category] || []).push(f);
    });
    return m;
  }, [filtered]);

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
          <button
            onClick={() => loadAll(true)}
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
          <Wallet className="w-5 h-5 text-emerald-400" />
          TEB Fonları
          <span className="text-xs px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-normal">
            Para Piyasası · Hisse · Serbest · Döviz · Altın
          </span>
        </h2>
        <p className="text-xs text-slate-400 mt-1 leading-relaxed max-w-4xl">
          TEB resmi servislerinden canlı veri. Fon getirileri Marifetli hesap ve standart vadeli mevduatla aynı
          dönemde karşılaştırılır. Alım/satım kayıtları tarayıcıda (localStorage) saklanır.
        </p>
      </div>

      {error && <div className="p-3 rounded-lg bg-rose-950/30 border border-rose-500/30 text-xs text-rose-300">{error}</div>}

      {loading && funds.length === 0 ? (
        <div className="p-12 text-center text-slate-400 text-sm space-y-2">
          <Loader2 className="w-6 h-6 mx-auto animate-spin text-emerald-400" />
          <p>TEB fon verileri çekiliyor...</p>
        </div>
      ) : (
        <div className="grid lg:grid-cols-[300px_1fr] gap-4">
          {/* Fon listesi */}
          <div className="space-y-3">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Fon ara (kod, ad, kategori)..."
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
            />
            <div className="space-y-2 max-h-[640px] overflow-y-auto pr-1">
              {Object.keys(groups).map((cat) => (
                <div key={cat} className="rounded-xl border border-slate-800 bg-slate-900/50 overflow-hidden">
                  <div className="px-3 py-1.5 bg-slate-950/50 border-b border-slate-800 text-[10px] uppercase tracking-wider font-bold text-slate-400">
                    {cat} ({groups[cat].length})
                  </div>
                  <div className="p-1">
                    {groups[cat].map((f) => {
                      const isSel = selectedCode === f.spkCode;
                      return (
                        <button
                          key={f.spkCode}
                          onClick={() => setSelectedCode(f.spkCode)}
                          className={`w-full text-left px-2.5 py-1.5 rounded-lg transition-colors ${
                            isSel ? 'bg-emerald-500/15 border border-emerald-500/40' : 'hover:bg-slate-800/60 border border-transparent'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className={`text-xs font-bold font-mono ${isSel ? 'text-emerald-200' : 'text-slate-200'}`}>{f.spkCode}</span>
                            <span className="text-[9px] text-slate-500">{f.currency}</span>
                          </div>
                          <div className="text-[10px] text-slate-400 truncate mt-0.5">{f.title}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Detay paneli */}
          <div className="space-y-4">
            {!selectedFund ? (
              <div className="p-12 text-center text-slate-400 text-sm space-y-2 rounded-xl border border-slate-800 bg-slate-900/50">
                <Info className="w-6 h-6 mx-auto text-slate-600" />
                <p>Soldaki listeden bir fon seçin.</p>
              </div>
            ) : (
              <>
                {/* Fon bilgisi */}
                <div className="p-4 rounded-2xl bg-slate-900/50 border border-slate-800">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                      <h3 className="font-bold text-white text-base">{selectedFund.title}</h3>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {selectedFund.spkCode} · {selectedFund.category} · {selectedFund.currency}
                      </div>
                      {selectedFund.benchmark && (
                        <div className="text-[10px] text-slate-600 mt-0.5">Benchmark: {selectedFund.benchmark}</div>
                      )}
                    </div>
                    <div className="text-right">
                      {lastPoint && (
                        <>
                          <div className="text-2xl font-bold font-mono text-white">
                            {fmt(lastPoint.close, 6)}
                            <span className="text-xs text-slate-500 font-sans ml-1.5">{selectedFund.currency}</span>
                          </div>
                          {periodReturn != null && (
                            <div className={`text-xs font-semibold font-mono ${periodReturn >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {periodReturn >= 0 ? <TrendingUp className="w-3 h-3 inline" /> : <TrendingDown className="w-3 h-3 inline" />}{' '}
                              {formatPercent(periodReturn)} (1 yıl)
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {pricesLoading ? (
                    <div className="p-8 text-center text-slate-400 text-xs">
                      <Loader2 className="w-4 h-4 animate-spin inline mr-2" />
                      Fiyat geçmişi yükleniyor...
                    </div>
                  ) : candleData.length > 0 ? (
                    <PriceChart candles={candleData as any} sma50={candleData.map(() => null)} sma200={candleData.map(() => null)} height={200} />
                  ) : (
                    <div className="p-8 text-center text-slate-500 text-xs">Fiyat geçmişi alınamadı.</div>
                  )}

                  {lastPoint && (
                    <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <div className="p-2 rounded bg-slate-950/50 border border-slate-800">
                        <div className="text-[10px] text-slate-500">Son fiyat</div>
                        <div className="font-mono font-bold text-white">{fmt(lastPoint.close, 6)}</div>
                      </div>
                      <div className="p-2 rounded bg-slate-950/50 border border-slate-800">
                        <div className="text-[10px] text-slate-500">Günlük getiri</div>
                        <div className={`font-mono font-bold ${lastPoint.value >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {formatPercent(lastPoint.value - (prices?.values?.length && prices.values.length > 1 ? prices.values[prices.values.length - 2].value : 0))}
                        </div>
                      </div>
                      <div className="p-2 rounded bg-slate-950/50 border border-slate-800">
                        <div className="text-[10px] text-slate-500">1Y kümülatif</div>
                        <div className={`font-mono font-bold ${periodReturn != null && periodReturn >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {periodReturn != null ? formatPercent(periodReturn) : '—'}
                        </div>
                      </div>
                      <div className="p-2 rounded bg-slate-950/50 border border-slate-800">
                        <div className="text-[10px] text-slate-500">Benchmark</div>
                        <div className="font-mono font-bold text-slate-300">
                          {lastPoint.grossBenchmarkIndex != null ? fmt(lastPoint.grossBenchmarkIndex, 2) : '—'}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Alım/Satım */}
                <div className="p-4 rounded-2xl bg-slate-900/50 border border-slate-800">
                  <h4 className="font-bold text-white text-sm mb-3 flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-emerald-400" />
                    Alım / Satım (tarayıcıda saklanır)
                  </h4>
                  <div className="flex items-center gap-2 mb-3">
                    <button
                      onClick={() => setTradeType('BUY')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                        tradeType === 'BUY' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-900 text-slate-400 border border-slate-800'
                      }`}
                    >
                      Al
                    </button>
                    <button
                      onClick={() => setTradeType('SELL')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                        tradeType === 'SELL' ? 'bg-rose-500 text-slate-950' : 'bg-slate-900 text-slate-400 border border-slate-800'
                      }`}
                    >
                      Sat
                    </button>
                    {lastPoint && (
                      <span className="text-[11px] text-slate-500 font-mono ml-auto">
                        Güncel: {fmt(lastPoint.close, 6)} {selectedFund.currency}
                      </span>
                    )}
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
                      placeholder="Fiyat"
                      className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
                    />
                    <input
                      value={tradeAmount}
                      onChange={(e) => setTradeAmount(e.target.value)}
                      placeholder="Tutar (TL/USD/EUR)"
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
                    onClick={submitTrade}
                    disabled={!tradeAmount || !lastPoint}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition-colors disabled:opacity-50"
                  >
                    {tradeType === 'BUY' ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                    <span>{tradeType === 'BUY' ? 'Alım Kaydet' : 'Satım Kaydet'}</span>
                  </button>
                  {tradeMsg && (
                    <div className="mt-2 text-[11px] text-emerald-300 bg-emerald-950/30 border border-emerald-500/25 rounded-lg px-3 py-2">
                      {tradeMsg}
                    </div>
                  )}
                </div>

                {/* Karşılaştırma */}
                <div className="p-4 rounded-2xl bg-slate-900/50 border border-slate-800">
                  <h4 className="font-bold text-white text-sm mb-3 flex items-center gap-2">
                    <Scale className="w-4 h-4 text-emerald-400" />
                    Fon vs Marifetli Hesap vs Vadeli Mevduat
                  </h4>
                  <div className="grid sm:grid-cols-3 gap-2 mb-3">
                    <input
                      value={cmpAmount}
                      onChange={(e) => setCmpAmount(e.target.value)}
                      placeholder="Tutar (TL)"
                      className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
                    />
                    <input
                      value={cmpDays}
                      onChange={(e) => setCmpDays(e.target.value)}
                      placeholder="Gün"
                      className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
                    />
                    <input
                      value={cmpStopaj}
                      onChange={(e) => setCmpStopaj(e.target.value)}
                      placeholder="Stopaj %"
                      className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <button
                    onClick={runCompare}
                    disabled={cmpLoading || !cmpAmount || !cmpDays}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition-colors disabled:opacity-50 mb-3"
                  >
                    {cmpLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BarChart2 className="w-3.5 h-3.5" />}
                    <span>Karşılaştır</span>
                  </button>
                  {cmpError && <div className="text-xs text-rose-300 mb-2">{cmpError}</div>}

                  {comparison && (
                    <div className="space-y-2">
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="text-slate-500 text-[10px] uppercase tracking-wider">
                              <th className="text-left font-medium py-1.5 pr-2">Seçenek</th>
                              <th className="text-right font-medium py-1.5 px-2">Yıllık oran</th>
                              <th className="text-right font-medium py-1.5 px-2">Brüt kazanç</th>
                              <th className="text-right font-medium py-1.5 px-2">Net kazanç</th>
                              <th className="text-right font-medium py-1.5 pl-2">Toplam</th>
                            </tr>
                          </thead>
                          <tbody className="font-mono">
                            <tr className={`border-t border-slate-800/60 ${comparison.best === 'fund' ? 'bg-emerald-950/20' : ''}`}>
                              <td className="py-2 pr-2 text-slate-200 font-sans font-medium">
                                {comparison.best === 'fund' && <CheckCircle2 className="w-3 h-3 inline mr-1 text-emerald-400" />}
                                Fon ({comparison.fund.code})
                              </td>
                              <td className="text-right px-2 text-slate-300">
                                {comparison.fund.dailyEquiv != null ? `${comparison.fund.dailyEquiv.toFixed(2)}% (günlük eşd.)` : '—'}
                              </td>
                              <td className="text-right px-2 text-slate-400">—</td>
                              <td className="text-right px-2 text-emerald-400 font-bold">
                                {comparison.fund.netAmount != null ? fmtMoney(comparison.fund.netAmount - comparison.amount) : '—'}
                              </td>
                              <td className="text-right pl-2 text-white font-bold">
                                {comparison.fund.netAmount != null ? fmtMoney(comparison.fund.netAmount) : '—'}
                              </td>
                            </tr>
                            <tr className={`border-t border-slate-800/60 ${comparison.best === 'marifetli' ? 'bg-emerald-950/20' : ''}`}>
                              <td className="py-2 pr-2 text-slate-200 font-sans font-medium">
                                {comparison.best === 'marifetli' && <CheckCircle2 className="w-3 h-3 inline mr-1 text-emerald-400" />}
                                Marifetli Hesap
                              </td>
                              <td className="text-right px-2 text-slate-300">
                                {comparison.marifetli.oran.toFixed(2)}%
                                {comparison.marifetli.tier?.hosgeldinOran && comparison.marifetli.tier.hosgeldinOran > 0 && (
                                  <span className="text-[9px] text-amber-400 ml-1">(hoş geldin)</span>
                                )}
                              </td>
                              <td className="text-right px-2 text-slate-400">{fmtMoney(comparison.marifetli.brut)}</td>
                              <td className="text-right px-2 text-emerald-400 font-bold">{fmtMoney(comparison.marifetli.net)}</td>
                              <td className="text-right pl-2 text-white font-bold">{fmtMoney(comparison.marifetli.netAmount)}</td>
                            </tr>
                            <tr className={`border-t border-slate-800/60 ${comparison.best === 'vadeli' ? 'bg-emerald-950/20' : ''}`}>
                              <td className="py-2 pr-2 text-slate-200 font-sans font-medium">
                                {comparison.best === 'vadeli' && <CheckCircle2 className="w-3 h-3 inline mr-1 text-emerald-400" />}
                                Vadeli Mevduat
                              </td>
                              <td className="text-right px-2 text-slate-300">
                                {comparison.vadeli.oran.toFixed(2)}%
                                {comparison.vadeli.tier && (
                                  <span className="text-[9px] text-slate-500 ml-1">
                                    ({comparison.vadeli.tier.vadeMin}-{comparison.vadeli.tier.vadeMax} gün)
                                  </span>
                                )}
                              </td>
                              <td className="text-right px-2 text-slate-400">{fmtMoney(comparison.vadeli.brut)}</td>
                              <td className="text-right px-2 text-emerald-400 font-bold">{fmtMoney(comparison.vadeli.net)}</td>
                              <td className="text-right pl-2 text-white font-bold">{fmtMoney(comparison.vadeli.netAmount)}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                      <div className="text-[10px] text-slate-500 flex items-center gap-1.5 flex-wrap">
                        <span>
                          Stopaj: %{comparison.stopajOrani} · {comparison.days} günlük dönem · fon getirisi{' '}
                          {comparison.fund.totalPct != null ? `${comparison.fund.totalPct.toFixed(2)}%` : '—'}
                        </span>
                        <span className="text-emerald-400 font-bold">
                          En iyi: {comparison.best === 'fund' ? 'Fon' : comparison.best === 'marifetli' ? 'Marifetli' : 'Vadeli'}
                        </span>
                      </div>
                      {comparison.marifetli.tier && (
                        <div className="text-[10px] text-slate-500">
                          Marifetli dilimi: {comparison.marifetli.tier.altLimit.toLocaleString('tr-TR')}–
                          {comparison.marifetli.tier.ustLimit.toLocaleString('tr-TR')} TL · vadesiz bakiye{' '}
                          {comparison.marifetli.tier.vadesizBakiye.toLocaleString('tr-TR')} TL
                          {comparison.marifetli.tier.fonEkFaizOrani > 0 && ` · fon ek faizi ${comparison.marifetli.tier.fonEkFaizOrani}%`}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
