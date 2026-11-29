import React, { useState, useEffect, useMemo } from 'react';
import {
  History,
  Loader2,
  TrendingUp,
  TrendingDown,
  Trash2,
  Filter,
  ArrowLeft,
  BarChart2,
  Coins,
  Wallet,
  Calendar,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { formatPercent } from '../utils/formatters';

interface UnifiedTx {
  id: string;
  source: 'stock' | 'macro' | 'fund';
  sourceLabel: string;
  asset: string;
  name: string;
  type: 'BUY' | 'SELL';
  units: number;
  price: number;
  amount: number;
  currency: string;
  date: string;
  note: string;
  // computed (only for SELL)
  pnl: number | null;
  pnlPct: number | null;
  matchedBuyPrice: number | null;
  matchedUnits: number | null;
}

function fmt(v: number, d = 4) {
  return v.toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
}
function fmtMoney(v: number) {
  return v.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// FIFO eşleştirme: her varlık için alım kuyruğu tut, satışta en eski alımdan düş
function computePnL(txs: UnifiedTx[]): UnifiedTx[] {
  // varlık bazında grupla
  const groups: Record<string, UnifiedTx[]> = {};
  txs.forEach((t) => {
    (groups[t.asset] = groups[t.asset] || []).push(t);
  });

  const result: UnifiedTx[] = [];
  Object.values(groups).forEach((group) => {
    // tarihe göre sırala
    const sorted = [...group].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
    // alım kuyruğu: { units, price }
    const buyQueue: { units: number; price: number }[] = [];
    sorted.forEach((t) => {
      if (t.type === 'BUY') {
        buyQueue.push({ units: t.units, price: t.price });
        result.push({ ...t, pnl: null, pnlPct: null, matchedBuyPrice: null, matchedUnits: null });
      } else {
        // SATIŞ: FIFO ile alımlardan düş
        let remaining = t.units;
        let costBasis = 0;
        let matchedUnits = 0;
        const newQueue: { units: number; price: number }[] = [];
        for (const lot of buyQueue) {
          if (remaining <= 0) { newQueue.push(lot); continue; }
          const take = Math.min(lot.units, remaining);
          costBasis += take * lot.price;
          matchedUnits += take;
          remaining -= take;
          const leftover = lot.units - take;
          if (leftover > 0) newQueue.push({ units: leftover, price: lot.price });
        }
        // kalan lotları kuyruğa geri koy
        buyQueue.length = 0;
        buyQueue.push(...newQueue);

        const sellAmount = t.amount;
        const pnl = matchedUnits > 0 ? sellAmount - costBasis : null;
        const pnlPct = pnl != null && costBasis > 0 ? (pnl / costBasis) * 100 : null;
        const avgBuyPrice = matchedUnits > 0 ? costBasis / matchedUnits : null;
        result.push({
          ...t,
          pnl,
          pnlPct,
          matchedBuyPrice: avgBuyPrice,
          matchedUnits: matchedUnits > 0 ? matchedUnits : null,
        });
      }
    });
  });

  // tarihe göre sırala (en yeni üstte)
  result.sort((a, b) => b.date.localeCompare(a.date));
  return result;
}

interface TransactionHistoryProps {
  onBack: () => void;
}

export const TransactionHistory: React.FC<TransactionHistoryProps> = ({ onBack }) => {
  const [txs, setTxs] = useState<UnifiedTx[]>([]);
  const [filter, setFilter] = useState<'all' | 'buy' | 'sell' | 'stock' | 'macro' | 'fund'>('all');
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    const all: UnifiedTx[] = [];

    // 1. BIST hisse işlemleri
    try {
      const raw = localStorage.getItem('bist_portfolio_tracker_v1');
      if (raw) {
        const data = JSON.parse(raw);
        const txs = Array.isArray(data?.transactions) ? data.transactions : [];
        txs.forEach((t: any) => {
          all.push({
            id: t.id,
            source: 'stock',
            sourceLabel: 'Hisse',
            asset: t.symbol,
            name: t.symbol,
            type: t.type === 'BUY' ? 'BUY' : 'SELL',
            units: t.shares,
            price: t.price,
            amount: t.totalAmount,
            currency: 'TL',
            date: t.date,
            note: t.note || '',
            pnl: null,
            pnlPct: null,
            matchedBuyPrice: null,
            matchedUnits: null,
          });
        });
      }
    } catch {}

    // 2. Makro pozisyonlar
    try {
      const raw = localStorage.getItem('bist-macro-positions');
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          arr.forEach((p: any) => {
            all.push({
              id: p.id,
              source: 'macro',
              sourceLabel: 'Makro',
              asset: p.key,
              name: p.short || p.name,
              type: p.type === 'BUY' ? 'BUY' : 'SELL',
              units: p.units,
              price: p.price,
              amount: p.amount,
              currency: p.currency || 'TL',
              date: (p.date || '').slice(0, 10),
              note: p.note || '',
              pnl: null,
              pnlPct: null,
              matchedBuyPrice: null,
              matchedUnits: null,
            });
          });
        }
      }
    } catch {}

    // 3. Fon pozisyonlar
    try {
      const raw = localStorage.getItem('bist-fund-positions');
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          arr.forEach((p: any) => {
            all.push({
              id: p.id,
              source: 'fund',
              sourceLabel: 'Fon',
              asset: p.code,
              name: p.name || p.code,
              type: p.type === 'BUY' ? 'BUY' : 'SELL',
              units: p.units,
              price: p.price,
              amount: p.amount,
              currency: 'TL',
              date: (p.date || '').slice(0, 10),
              note: p.note || '',
              pnl: null,
              pnlPct: null,
              matchedBuyPrice: null,
              matchedUnits: null,
            });
          });
        }
      }
    } catch {}

    const computed = computePnL(all);
    setTxs(computed);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const deleteTx = (tx: UnifiedTx) => {
    if (!confirm('Bu işlemi silmek istediğinize emin misiniz?')) return;
    if (tx.source === 'stock') {
      try {
        const raw = localStorage.getItem('bist_portfolio_tracker_v1');
        if (raw) {
          const data = JSON.parse(raw);
          data.transactions = (data.transactions || []).filter((t: any) => t.id !== tx.id);
          localStorage.setItem('bist_portfolio_tracker_v1', JSON.stringify(data));
        }
      } catch {}
    } else if (tx.source === 'macro') {
      try {
        const raw = localStorage.getItem('bist-macro-positions');
        if (raw) {
          const arr = JSON.parse(raw).filter((p: any) => p.id !== tx.id);
          localStorage.setItem('bist-macro-positions', JSON.stringify(arr));
        }
      } catch {}
    } else if (tx.source === 'fund') {
      try {
        const raw = localStorage.getItem('bist-fund-positions');
        if (raw) {
          const arr = JSON.parse(raw).filter((p: any) => p.id !== tx.id);
          localStorage.setItem('bist-fund-positions', JSON.stringify(arr));
        }
      } catch {}
    }
    load();
  };

  const filtered = useMemo(() => {
    return txs.filter((t) => {
      if (filter === 'buy') return t.type === 'BUY';
      if (filter === 'sell') return t.type === 'SELL';
      if (filter === 'stock') return t.source === 'stock';
      if (filter === 'macro') return t.source === 'macro';
      if (filter === 'fund') return t.source === 'fund';
      return true;
    });
  }, [txs, filter]);

  // Aggregate stats
  const stats = useMemo(() => {
    const sells = txs.filter((t) => t.type === 'SELL' && t.pnl != null);
    const totalProfit = sells.filter((t) => (t.pnl ?? 0) > 0).reduce((s, t) => s + (t.pnl ?? 0), 0);
    const totalLoss = sells.filter((t) => (t.pnl ?? 0) < 0).reduce((s, t) => s + (t.pnl ?? 0), 0);
    const netPnL = totalProfit + totalLoss;
    const buyCount = txs.filter((t) => t.type === 'BUY').length;
    const sellCount = txs.filter((t) => t.type === 'SELL').length;
    const wins = sells.filter((t) => (t.pnl ?? 0) > 0).length;
    const losses = sells.filter((t) => (t.pnl ?? 0) < 0).length;
    const winRate = sells.length > 0 ? (wins / sells.length) * 100 : 0;
    return { totalProfit, totalLoss, netPnL, buyCount, sellCount, wins, losses, winRate };
  }, [txs]);

  const sourceColor: Record<string, string> = {
    stock: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25',
    macro: 'bg-amber-500/15 text-amber-300 border-amber-500/25',
    fund: 'bg-sky-500/15 text-sky-300 border-sky-500/25',
  };

  const sourceIcon: Record<string, string> = {
    stock: '📈',
    macro: '🥇',
    fund: '💰',
  };

  if (loading) {
    return (
      <div className="p-12 text-center text-slate-400 text-sm">
        <Loader2 className="w-6 h-6 mx-auto animate-spin text-emerald-400 mb-2" />
        İşlem geçmişi yükleniyor...
      </div>
    );
  }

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
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[11px] text-slate-500">
            {txs.length} işlem · {stats.buyCount} alım · {stats.sellCount} satım
          </span>
        </div>
      </div>

      <div>
        <h2 className="text-lg font-bold text-white flex items-center gap-2">
          <History className="w-5 h-5 text-emerald-400" />
          İşlem Geçmişi
          <span className="text-xs px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-normal">
            Tüm alım/satımlar
          </span>
        </h2>
        <p className="text-xs text-slate-400 mt-1 leading-relaxed">
          BIST hisse, makro varlık ve TEB fonu işlemleriniz. Satışlar FIFO (ilk giren ilk çıkar) yöntemiyle
          eşleştirilir; kârla mı zararla mı sattığınız gösterilir.
        </p>
      </div>

      {/* Özet kartları */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800">
          <div className="text-[10px] uppercase tracking-wider text-slate-500 font-bold mb-1">Toplam Kâr</div>
          <div className="text-xl font-bold font-mono text-emerald-400">
            +{fmtMoney(stats.totalProfit)}
          </div>
          <div className="text-[10px] text-slate-500 mt-1">{stats.wins} kârlı satış</div>
        </div>
        <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800">
          <div className="text-[10px] uppercase tracking-wider text-slate-500 font-bold mb-1">Toplam Zarar</div>
          <div className="text-xl font-bold font-mono text-rose-400">
            {fmtMoney(stats.totalLoss)}
          </div>
          <div className="text-[10px] text-slate-500 mt-1">{stats.losses} zararlı satış</div>
        </div>
        <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800">
          <div className="text-[10px] uppercase tracking-wider text-slate-500 font-bold mb-1">Net K/Z</div>
          <div className={`text-xl font-bold font-mono ${stats.netPnL >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
            {stats.netPnL >= 0 ? '+' : ''}{fmtMoney(stats.netPnL)}
          </div>
          <div className="text-[10px] text-slate-500 mt-1">
            {stats.netPnL >= 0 ? 'Kârdasınız' : 'Zarardasınız'}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800">
          <div className="text-[10px] uppercase tracking-wider text-slate-500 font-bold mb-1">Başarı Oranı</div>
          <div className="text-xl font-bold font-mono text-white">
            %{stats.winRate.toFixed(1)}
          </div>
          <div className="text-[10px] text-slate-500 mt-1">
            {stats.wins} kazanan / {stats.losses} kaybeden
          </div>
        </div>
      </div>

      {/* Filtreler */}
      <div className="flex items-center gap-2 flex-wrap">
        <Filter className="w-3.5 h-3.5 text-slate-500" />
        {[
          { key: 'all', label: 'Tümü' },
          { key: 'buy', label: 'Alımlar' },
          { key: 'sell', label: 'Satımlar' },
          { key: 'stock', label: 'Hisseler' },
          { key: 'macro', label: 'Makro' },
          { key: 'fund', label: 'Fonlar' },
        ].map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key as any)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              filter === f.key
                ? 'bg-emerald-500 text-slate-950 font-bold'
                : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* İşlem tablosu */}
      {filtered.length === 0 ? (
        <div className="p-12 text-center text-slate-400 text-sm space-y-2 rounded-xl border border-slate-800 bg-slate-900/50">
          <History className="w-7 h-7 mx-auto text-slate-600" />
          <p>Henüz işlem yok.</p>
          <p className="text-xs text-slate-500">
            Alım/satım yaptıkça işlemleriniz burada listelenir.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 text-xs font-medium uppercase tracking-wider">
                  <th className="text-left py-3 px-3">Tarih</th>
                  <th className="text-left py-3 px-3">Kaynak</th>
                  <th className="text-left py-3 px-3">Varlık</th>
                  <th className="text-center py-3 px-3">Yön</th>
                  <th className="text-right py-3 px-3">Miktar</th>
                  <th className="text-right py-3 px-3">Fiyat</th>
                  <th className="text-right py-3 px-3">Tutar</th>
                  <th className="text-right py-3 px-3">K/Z</th>
                  <th className="text-right py-3 px-3">K/Z %</th>
                  <th className="text-center py-3 px-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filtered.map((t) => {
                  const isProfit = (t.pnl ?? 0) >= 0;
                  return (
                    <tr key={t.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-2.5 px-3 text-slate-300 font-mono text-xs">{t.date}</td>
                      <td className="py-2.5 px-3">
                        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold border ${sourceColor[t.source]}`}>
                          {sourceIcon[t.source]} {t.sourceLabel}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-white text-xs">{t.asset}</div>
                        <div className="text-[10px] text-slate-500 truncate max-w-[120px]">{t.name}</div>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold ${t.type === 'BUY' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'}`}>
                          {t.type === 'BUY' ? <TrendingUp className="w-2.5 h-2.5" /> : <TrendingDown className="w-2.5 h-2.5" />}
                          {t.type === 'BUY' ? 'AL' : 'SAT'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-300 text-xs">
                        {fmt(t.units, 4)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-400 text-xs">
                        {fmt(t.price, 4)}
                        {t.type === 'SELL' && t.matchedBuyPrice != null && (
                          <div className="text-[9px] text-slate-600">
                            (alış: {fmt(t.matchedBuyPrice, 4)})
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-200 text-xs">
                        {fmtMoney(t.amount)}
                      </td>
                      <td className={`py-2.5 px-3 text-right font-mono text-xs font-bold ${
                        t.type === 'BUY' ? 'text-slate-500' :
                        t.pnl != null ? (isProfit ? 'text-emerald-400' : 'text-rose-400') : 'text-slate-500'
                      }`}>
                        {t.type === 'BUY' ? '—' : t.pnl != null ? `${t.pnl >= 0 ? '+' : ''}${fmtMoney(t.pnl)}` : '—'}
                      </td>
                      <td className={`py-2.5 px-3 text-right font-mono text-xs font-bold ${
                        t.type === 'BUY' ? 'text-slate-500' :
                        t.pnlPct != null ? (isProfit ? 'text-emerald-400' : 'text-rose-400') : 'text-slate-500'
                      }`}>
                        {t.type === 'BUY' ? '—' : t.pnlPct != null ? `${t.pnlPct >= 0 ? '+' : ''}${t.pnlPct.toFixed(2)}%` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <button
                          onClick={() => deleteTx(t)}
                          className="p-1 rounded bg-slate-800 hover:bg-rose-900/40 text-slate-500 hover:text-rose-400 transition-colors"
                          title="İşlemi sil"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="p-3 border-t border-slate-800 bg-slate-950/60 text-[11px] text-slate-500 flex items-center justify-between gap-3">
            <span>
              FIFO eşleştirme: satışlar en eski alımdan düşülür. K/Z = satış tutarı − (eşleşen birim × alış fiyatı).
            </span>
            <span className="shrink-0">{filtered.length} işlem gösteriliyor</span>
          </div>
        </div>
      )}
    </div>
  );
};
