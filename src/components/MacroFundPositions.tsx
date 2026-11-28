import React, { useState, useEffect, useMemo } from 'react';
import {
  Wallet,
  TrendingUp,
  TrendingDown,
  Loader2,
  Info,
  RefreshCw,
  Trash2,
  Coins,
  BarChart2,
} from 'lucide-react';
import { formatPercent } from '../utils/formatters';
import { apiUrl } from '../config';

interface MacroPosition {
  id: string;
  key: string;
  name: string;
  short: string;
  type: 'BUY' | 'SELL';
  amount: number;
  units: number;
  price: number;
  currency: string;
  date: string;
  note: string;
}

interface FundPosition {
  id: string;
  code: string;
  name: string;
  type: 'BUY' | 'SELL';
  amount: number;
  units: number;
  price: number;
  date: string;
  note: string;
}

interface MacroPriceMap {
  [key: string]: number;
}

interface FundPriceMap {
  [code: string]: number;
}

function fmt(v: number, d = 4) {
  return v.toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
}

function fmtMoney(v: number) {
  return v.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

interface MacroFundPositionsProps {
  stockValue?: number;
  stockPnL?: number;
}

export const MacroFundPositions: React.FC<MacroFundPositionsProps> = ({ stockValue = 0, stockPnL = 0 }) => {
  const [macroPos, setMacroPos] = useState<MacroPosition[]>([]);
  const [fundPos, setFundPos] = useState<FundPosition[]>([]);
  const [macroPrices, setMacroPrices] = useState<MacroPriceMap>({});
  const [fundPrices, setFundPrices] = useState<FundPriceMap>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadPositions = () => {
    try {
      setMacroPos(JSON.parse(localStorage.getItem('bist-macro-positions') || '[]'));
    } catch {
      setMacroPos([]);
    }
    try {
      setFundPos(JSON.parse(localStorage.getItem('bist-fund-positions') || '[]'));
    } catch {
      setFundPos([]);
    }
  };

  const loadPrices = async () => {
    setLoading(true);
    setError('');
    try {
      const mRes = await fetch(apiUrl('/api/macro-assets'));
      const mj = await mRes.json();
      if (mj.success) {
        const mp: MacroPriceMap = {};
        (mj.rows || []).forEach((r: any) => {
          mp[r.key] = r.lastClose;
        });
        setMacroPrices(mp);
      }
      const codes = Array.from(new Set(fundPos.map((p) => p.code)));
      if (codes.length) {
        try {
          const endDate = new Date().toISOString().slice(0, 10);
          const beginDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
          const fRes = await fetch(apiUrl('/api/teb/fund-prices'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ funds: codes, beginDate, endDate }),
          });
          const fj = await fRes.json();
          if (fj.success) {
            const fp: FundPriceMap = {};
            (fj.series || []).forEach((s: any) => {
              if (s.values?.length) fp[s.code] = s.values[s.values.length - 1].close;
            });
            setFundPrices(fp);
          }
        } catch {
          // fon fiyatları alınamadı, makro fiyatları yine de gösterilir
        }
      }
    } catch {
      setError('Fiyatlar alınamadı');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPositions();
  }, []);

  useEffect(() => {
    if (macroPos.length || fundPos.length) loadPrices();
    else setLoading(false);
  }, [macroPos.length, fundPos.length]);

  const deleteMacro = (id: string) => {
    const next = macroPos.filter((p) => p.id !== id);
    setMacroPos(next);
    localStorage.setItem('bist-macro-positions', JSON.stringify(next));
  };

  const deleteFund = (id: string) => {
    const next = fundPos.filter((p) => p.id !== id);
    setFundPos(next);
    localStorage.setItem('bist-fund-positions', JSON.stringify(next));
  };

  const handleImport = () => {
    const text = window.prompt('Pozisyon JSON dizisi yapıştırın:');
    if (!text) return;
    try {
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed)) throw new Error('JSON bir dizi (array) olmalı');
      const macro = parsed.filter((p: any) => p && p.key && p.units != null);
      const fund = parsed.filter((p: any) => p && p.code && p.units != null);
      if (macro.length) {
        const existing = JSON.parse(localStorage.getItem('bist-macro-positions') || '[]');
        localStorage.setItem('bist-macro-positions', JSON.stringify([...existing, ...macro]));
      }
      if (fund.length) {
        const existing = JSON.parse(localStorage.getItem('bist-fund-positions') || '[]');
        localStorage.setItem('bist-fund-positions', JSON.stringify([...existing, ...fund]));
      }
      loadPositions();
      alert(`${macro.length} makro + ${fund.length} fon pozisyonu eklendi.`);
    } catch (e: any) {
      alert('Hata: ' + (e.message || 'geçersiz JSON'));
    }
  };

  const macroRows = useMemo(() => {
    return macroPos.map((p) => {
      const cur = macroPrices[p.key];
      const curValue = cur != null ? p.units * cur : null;
      const pnl = curValue != null ? (p.type === 'BUY' ? curValue - p.amount : p.amount - curValue) : null;
      const pnlPct = pnl != null && p.amount > 0 ? (pnl / p.amount) * 100 : null;
      return { ...p, cur, curValue, pnl, pnlPct };
    });
  }, [macroPos, macroPrices]);

  const fundRows = useMemo(() => {
    return fundPos.map((p) => {
      const cur = fundPrices[p.code];
      const curValue = cur != null ? p.units * cur : null;
      const pnl = curValue != null ? (p.type === 'BUY' ? curValue - p.amount : p.amount - curValue) : null;
      const pnlPct = pnl != null && p.amount > 0 ? (pnl / p.amount) * 100 : null;
      return { ...p, cur, curValue, pnl, pnlPct };
    });
  }, [fundPos, fundPrices]);

  const totalMacroValue = macroRows.reduce((s, r) => s + (r.curValue ?? 0) * (r.type === 'BUY' ? 1 : -1), 0);
  const totalFundValue = fundRows.reduce((s, r) => s + (r.curValue ?? 0) * (r.type === 'BUY' ? 1 : -1), 0);
  const totalMacroPnl = macroRows.reduce((s, r) => s + (r.pnl ?? 0), 0);
  const totalFundPnl = fundRows.reduce((s, r) => s + (r.pnl ?? 0), 0);

  const hasAny = macroPos.length > 0 || fundPos.length > 0;

  if (!hasAny) {
    return (
      <div className="p-4 rounded-xl bg-slate-900/40 border border-slate-800 border-dashed text-center space-y-2">
        <Info className="w-5 h-5 mx-auto text-slate-600" />
        <p className="text-xs text-slate-400">Henüz makro varlık veya TEB fonu pozisyonu yok.</p>
        <p className="text-xs text-slate-500">
          "Makro" veya "TEB Fonları" sekmelerinden alım yaparak burada takip edebilirsiniz.
        </p>
        <button
          onClick={handleImport}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white transition-all"
        >
          <Info className="w-3 h-3" />
          <span>Pozisyon İçe Aktar (JSON)</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h3 className="font-bold text-white text-sm flex items-center gap-2">
          <Wallet className="w-4 h-4 text-emerald-400" />
          Makro & Fon Pozisyonları
        </h3>
        <div className="flex items-center gap-2">
          <button
            onClick={loadPrices}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-[11px] font-medium text-slate-300 hover:text-white transition-all disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            <span>Fiyatları Güncelle</span>
          </button>
          <button
            onClick={handleImport}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-[11px] font-medium text-slate-300 hover:text-white transition-all"
          >
            <Info className="w-3 h-3" />
            <span>İçe Aktar</span>
          </button>
        </div>
      </div>

      {/* Özet kartları */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
          <div className="text-xs uppercase tracking-wider text-slate-500 font-bold mb-1">Makro Değer</div>
          <div className="text-lg font-bold font-mono text-white">{fmtMoney(totalMacroValue)}</div>
          <div className={`text-xs font-mono mt-0.5 ${totalMacroPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
            {totalMacroPnl >= 0 ? '+' : ''}
            {fmtMoney(totalMacroPnl)}
          </div>
        </div>
        <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
          <div className="text-xs uppercase tracking-wider text-slate-500 font-bold mb-1">Fon Değer</div>
          <div className="text-lg font-bold font-mono text-white">{fmtMoney(totalFundValue)}</div>
          <div className={`text-xs font-mono mt-0.5 ${totalFundPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
            {totalFundPnl >= 0 ? '+' : ''}
            {fmtMoney(totalFundPnl)}
          </div>
        </div>
        <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
          <div className="text-xs uppercase tracking-wider text-slate-500 font-bold mb-1">Borsa Değeri</div>
          <div className="text-lg font-bold font-mono text-white">{fmtMoney(stockValue)}</div>
          <div className={`text-xs font-mono mt-0.5 ${stockPnL >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
            {stockPnL >= 0 ? '+' : ''}
            {fmtMoney(stockPnL)}
          </div>
        </div>

      </div>


      {/* Makro pozisyonlar */}
      {macroRows.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 overflow-hidden">
          <div className="px-3 py-2 bg-slate-950/50 border-b border-slate-800 text-xs uppercase tracking-wider font-bold text-slate-400 flex items-center gap-1.5">
            <Coins className="w-3 h-3" />
            Makro Pozisyonlar ({macroRows.length})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-slate-500 text-xs uppercase tracking-wider">
                  <th className="text-left font-medium py-2 px-3">Varlik</th>
                  <th className="text-center font-medium py-2 px-2">Yon</th>
                  <th className="text-right font-medium py-2 px-2">Miktar</th>
                  <th className="text-right font-medium py-2 px-2">Alis fiyati</th>
                  <th className="text-right font-medium py-2 px-2">Guncel</th>
                  <th className="text-right font-medium py-2 px-2">Deger</th>
                  <th className="text-right font-medium py-2 px-2">K/Z</th>
                  <th className="text-right font-medium py-2 px-2">K/Z %</th>
                  <th className="text-center font-medium py-2 px-2"></th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {macroRows.map((r) => (
                  <tr key={r.id} className="border-t border-slate-800/60 hover:bg-slate-800/20">
                    <td className="py-2 px-3">
                      <div className="text-slate-200 font-sans font-medium">{r.short}</div>
                      <div className="text-xs text-slate-500">{r.date.slice(0, 10)}</div>
                    </td>
                    <td className="text-center px-2">
                      <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-xs font-bold ${r.type === 'BUY' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'}`}>
                        {r.type === 'BUY' ? <TrendingUp className="w-2.5 h-2.5" /> : <TrendingDown className="w-2.5 h-2.5" />}
                        {r.type === 'BUY' ? 'AL' : 'SAT'}
                      </span>
                    </td>
                    <td className="text-right px-2 text-slate-300">{fmt(r.units, 6)}</td>
                    <td className="text-right px-2 text-slate-400">{fmt(r.price, 4)}</td>
                    <td className="text-right px-2 text-white">{r.cur != null ? fmt(r.cur, 4) : '—'}</td>
                    <td className="text-right px-2 text-slate-200">{r.curValue != null ? fmtMoney(r.curValue) : '—'}</td>
                    <td className={`text-right px-2 font-bold ${r.pnl != null && r.pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {r.pnl != null ? `${r.pnl >= 0 ? '+' : ''}${fmtMoney(r.pnl)}` : '—'}
                    </td>
                    <td className={`text-right px-2 font-bold ${r.pnlPct != null && r.pnlPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {r.pnlPct != null ? `${r.pnlPct >= 0 ? '+' : ''}${r.pnlPct.toFixed(2)}%` : '—'}
                    </td>
                    <td className="text-center px-2">
                      <button
                        onClick={() => deleteMacro(r.id)}
                        className="p-1 rounded bg-slate-800 hover:bg-rose-900/40 text-slate-500 hover:text-rose-400 transition-colors"
                        title="Pozisyonu sil"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Fon pozisyonları */}
      {fundRows.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 overflow-hidden">
          <div className="px-3 py-2 bg-slate-950/50 border-b border-slate-800 text-xs uppercase tracking-wider font-bold text-slate-400 flex items-center gap-1.5">
            <BarChart2 className="w-3 h-3" />
            TEB Fon Pozisyonları ({fundRows.length})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-slate-500 text-xs uppercase tracking-wider">
                  <th className="text-left font-medium py-2 px-3">Fon</th>
                  <th className="text-center font-medium py-2 px-2">Yön</th>
                  <th className="text-right font-medium py-2 px-2">Birim</th>
                  <th className="text-right font-medium py-2 px-2">Alış fiyatı</th>
                  <th className="text-right font-medium py-2 px-2">Güncel</th>
                  <th className="text-right font-medium py-2 px-2">Değer</th>
                  <th className="text-right font-medium py-2 px-2">K/Z</th>
                  <th className="text-right font-medium py-2 px-2">K/Z %</th>
                  <th className="text-center font-medium py-2 px-2"></th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {fundRows.map((r) => (
                  <tr key={r.id} className="border-t border-slate-800/60 hover:bg-slate-800/20">
                    <td className="py-2 px-3">
                      <div className="text-slate-200 font-sans font-medium">{r.code}</div>
                      <div className="text-xs text-slate-500 truncate max-w-[140px]">{r.name}</div>
                      <div className="text-xs text-slate-500">{r.date.slice(0, 10)}</div>
                    </td>
                    <td className="text-center px-2">
                      <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-xs font-bold ${r.type === 'BUY' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'}`}>
                        {r.type === 'BUY' ? <TrendingUp className="w-2.5 h-2.5" /> : <TrendingDown className="w-2.5 h-2.5" />}
                        {r.type === 'BUY' ? 'AL' : 'SAT'}
                      </span>
                    </td>
                    <td className="text-right px-2 text-slate-300">{fmt(r.units, 4)}</td>
                    <td className="text-right px-2 text-slate-400">{fmt(r.price, 6)}</td>
                    <td className="text-right px-2 text-white">{r.cur != null ? fmt(r.cur, 6) : '—'}</td>
                    <td className="text-right px-2 text-slate-200">{r.curValue != null ? fmtMoney(r.curValue) : '—'}</td>
                    <td className={`text-right px-2 font-bold ${r.pnl != null && r.pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {r.pnl != null ? `${r.pnl >= 0 ? '+' : ''}${fmtMoney(r.pnl)}` : '—'}
                    </td>
                    <td className={`text-right px-2 font-bold ${r.pnlPct != null && r.pnlPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {r.pnlPct != null ? `${r.pnlPct >= 0 ? '+' : ''}${r.pnlPct.toFixed(2)}%` : '—'}
                    </td>
                    <td className="text-center px-2">
                      <button
                        onClick={() => deleteFund(r.id)}
                        className="p-1 rounded bg-slate-800 hover:bg-rose-900/40 text-slate-500 hover:text-rose-400 transition-colors"
                        title="Pozisyonu sil"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
