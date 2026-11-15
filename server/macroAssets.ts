// Makro varlıklar: altın, gümüş, döviz, emtia, kripto.
// Yahoo Finance sembolleriyle 2 yıllık günlük veri çekilir ve BIST hisseleriyle
// AYNI tarama motorlarına (Dönüş Taraması + TD Sequential) sokulur — böylece
// "altın için de setup 9 çıktı" dediğimizde hisseyle aynı kural geçerli olur.
//
// ÖNEMLİ — spot altın/gümüş:
//   Yahoo'nun spot sembolleri (XAUUSD=X, XAGUSD=X) chart API'sinde 404 döner.
//   Bu yüzden kaynak olarak COMEX VADELİ fiyatları (GC=F, SI=F) kullanılır.
//   Bunlar uluslararası spot fiyata çok yakındır; vade primi/baki farkı küçüktür.
//   Türkiye'deki TL karşılığı kendimiz hesaplarız:
//       TL/gram = (USD/ons × USDTRY) ÷ 31,1035
//   Bu, ülkemizde satılan fiziki altının fiyatına en yakın kıyaslamadır.
//   (Yine de ürününüze özel makas/vergi farkı olabilir; yatırım tavsiyesi değildir.)

import { getMacroHistory, HistoryCandle, HistoryResponse } from './marketHistory.js';
import { analyzeReversalCandles, ReversalResult } from './reversalScan.js';
import { analyzeTdCandles, TdResult } from './tdSequential.js';

const GRAM_PER_OZ = 31.1035;
const GRAM_PER_LB = 453.592;

export type MacroCategory = 'metal' | 'doviz' | 'emtia' | 'kripto' | 'borc';

export interface MacroAssetDef {
  key: string;
  yahoo: string;
  name: string;
  short: string;
  category: MacroCategory;
  unit: string;
  currency: string;
  /** Gram cinsinden birim: 'oz' → 31.1035 g, 'lb' → 453.592 g. TL/gram hesabı için. */
  gramsPerUnit?: 'oz' | 'lb';
  decimals: number;
  bench?: string;
}

export const MACRO_ASSETS: MacroAssetDef[] = [
  // --- Metaller (kaynak: COMEX vadeli) ---
  {
    key: 'GC',
    yahoo: 'GC=F',
    name: 'Altın (COMEX vadeli)',
    short: 'Altın',
    category: 'metal',
    unit: 'USD/ons',
    currency: 'USD',
    gramsPerUnit: 'oz',
    decimals: 2,
  },
  {
    key: 'SI',
    yahoo: 'SI=F',
    name: 'Gümüş (COMEX vadeli)',
    short: 'Gümüş',
    category: 'metal',
    unit: 'USD/ons',
    currency: 'USD',
    gramsPerUnit: 'oz',
    decimals: 3,
  },
  {
    key: 'PL',
    yahoo: 'PL=F',
    name: 'Platin (COMEX vadeli)',
    short: 'Platin',
    category: 'metal',
    unit: 'USD/ons',
    currency: 'USD',
    gramsPerUnit: 'oz',
    decimals: 2,
  },
  {
    key: 'HG',
    yahoo: 'HG=F',
    name: 'Bakır (COMEX vadeli)',
    short: 'Bakır',
    category: 'metal',
    unit: 'USD/libre',
    currency: 'USD',
    gramsPerUnit: 'lb',
    decimals: 4,
  },

  // --- Döviz ---
  {
    key: 'USDTRY',
    yahoo: 'USDTRY=X',
    name: 'Dolar / TL (USDTRY)',
    short: 'Dolar',
    category: 'doviz',
    unit: '₺',
    currency: 'TRY',
    decimals: 4,
    bench: 'EURTRY=X',
  },
  {
    key: 'EURTRY',
    yahoo: 'EURTRY=X',
    name: 'Euro / TL (EURTRY)',
    short: 'Euro',
    category: 'doviz',
    unit: '₺',
    currency: 'TRY',
    decimals: 4,
  },
  {
    key: 'GBPTRY',
    yahoo: 'GBPTRY=X',
    name: 'Sterlin / TL (GBPTRY)',
    short: 'Sterlin',
    category: 'doviz',
    unit: '₺',
    currency: 'TRY',
    decimals: 4,
  },

  // --- Emtia & Borç ---
  {
    key: 'WTI',
    yahoo: 'CL=F',
    name: 'Petrol (WTI)',
    short: 'Petrol',
    category: 'emtia',
    unit: 'varil',
    currency: 'USD',
    decimals: 2,
  },
  {
    key: 'BRENT',
    yahoo: 'BZ=F',
    name: 'Petrol (Brent)',
    short: 'Brent',
    category: 'emtia',
    unit: 'varil',
    currency: 'USD',
    decimals: 2,
  },
  {
    key: 'US10Y',
    yahoo: '^TNX',
    name: 'ABD 10 Yıllık Tahvil Faizi',
    short: 'ABD 10Y',
    category: 'borc',
    unit: '%',
    currency: 'USD',
    decimals: 3,
  },

  // --- Kripto ---
  {
    key: 'BTCUSD',
    yahoo: 'BTC-USD',
    name: 'Bitcoin (USD)',
    short: 'Bitcoin',
    category: 'kripto',
    unit: 'BTC',
    currency: 'USD',
    decimals: 0,
  },
  {
    key: 'ETHUSD',
    yahoo: 'ETH-USD',
    name: 'Ethereum (USD)',
    short: 'Ethereum',
    category: 'kripto',
    unit: 'ETH',
    currency: 'USD',
    decimals: 0,
  },
];

export const CATEGORY_LABEL: Record<MacroCategory, string> = {
  metal: 'Metaller',
  doviz: 'Döviz',
  emtia: 'Emtia',
  borc: 'Borç & Faiz',
  kripto: 'Kripto',
};

export interface MacroScanRow {
  key: string;
  yahoo: string;
  name: string;
  short: string;
  category: MacroCategory;
  unit: string;
  decimals: number;
  /** Ana grafik fiyatı (vb. spot USD/ons) */
  lastClose: number;
  /** 1 günlük değişim % */
  change1d: number | null;
  /** TL/gram karşılık (USD/ons × USDTRY ÷ gram) — metal tanımlıysa */
  lastCloseTRYPerGram: number | null;
  /** Dönem getirileri */
  returns: HistoryResponse['returns'];
  indicators: HistoryResponse['indicators'];
  candles: HistoryCandle[];
  sma50: (number | null)[];
  sma200: (number | null)[];
  reversal: ReversalResult | null;
  td: TdResult | null;
  /** İki taramanın ortak yönü */
  combined: {
    direction: 'bull' | 'bear' | 'none';
    label: string;
    agree: boolean;
    reversalScore: number;
    tdScore: number;
    headline: string;
  };
}

const cache = new Map<string, { ts: number; data: MacroScanRow[] }>();
const CACHE_TTL_MS = 30 * 60 * 1000;

// TL/ons dönüşümü için USDTRY
let usdTryCache: { ts: number; rate: number } | null = null;
async function getUsdTry(): Promise<number | null> {
  const now = Date.now();
  if (usdTryCache && now - usdTryCache.ts < CACHE_TTL_MS) return usdTryCache.rate;
  const h = await getMacroHistory('USDTRY=X', { currency: 'TRY' });
  if (!h) return null;
  usdTryCache = { ts: now, rate: h.lastClose };
  return usdTryCache.rate;
}

function pctChange(candles: HistoryCandle[]): number | null {
  if (candles.length < 2) return null;
  const a = candles[candles.length - 2].c;
  const b = candles[candles.length - 1].c;
  if (!a) return null;
  return ((b - a) / a) * 100;
}

async function loadOne(def: MacroAssetDef): Promise<MacroScanRow | null> {
  const hist = await getMacroHistory(def.yahoo, { currency: def.currency, bench: def.bench });
  if (!hist || hist.candles.length < 215) return null;

  const reversal = analyzeReversalCandles(def.key, hist.candles);
  const td = analyzeTdCandles(def.key, hist.candles);

  let lastCloseTRYPerGram: number | null = null;
  if (def.gramsPerUnit) {
    const rate = await getUsdTry();
    if (rate) {
      const grams = def.gramsPerUnit === 'oz' ? GRAM_PER_OZ : GRAM_PER_LB;
      lastCloseTRYPerGram = (hist.lastClose * rate) / grams;
    }
  }

  // Ortak değerlendirme
  let direction: 'bull' | 'bear' | 'none' = 'none';
  let agree = false;
  let headline = 'İki taramada da aktif sinyal yok';
  const revActive = reversal && reversal.score >= 3;
  const tdActive =
    td && !['YOK', 'BOZULDU', 'IPTAL'].includes(td.phase) && td.setup.completed && td.countdown.armed && td.countdown.count >= 1;

  if (revActive && tdActive && reversal && td) {
    agree = reversal.direction === td.direction;
    direction = agree ? reversal.direction : td.direction;
    headline = agree
      ? `Her iki tarama da ${direction === 'bull' ? 'AL' : 'SAT'} yönünde`
      : `Tarama ayrışıyor: dönüş ${reversal.direction === 'bull' ? 'AL' : 'SAT'}, TD ${td.direction === 'bull' ? 'AL' : 'SAT'}`;
  } else if (tdActive && td) {
    direction = td.direction;
    headline = `Yalnızca TD Sequential aktif: ${td.phaseLabel}`;
  } else if (revActive && reversal) {
    direction = reversal.direction;
    headline = 'Yalnızca Dönüş Taraması aktif';
  }

  return {
    key: def.key,
    yahoo: def.yahoo,
    name: def.name,
    short: def.short,
    category: def.category,
    unit: def.unit,
    decimals: def.decimals,
    lastClose: hist.lastClose,
    change1d: pctChange(hist.candles),
    lastCloseTRYPerGram,
    returns: hist.returns,
    indicators: hist.indicators,
    candles: hist.candles,
    sma50: hist.sma50,
    sma200: hist.sma200,
    reversal,
    td,
    combined: {
      direction,
      label:
        direction === 'none' ? 'Sinyal yok' : direction === 'bull' ? 'AL' : 'SAT',
      agree,
      reversalScore: reversal ? reversal.score : 0,
      tdScore: td ? td.score : 0,
      headline,
    },
  };
}

export async function scanMacroAssets(keys?: string[]): Promise<{ rows: MacroScanRow[]; ms: number; cached: boolean }> {
  const wanted = keys && keys.length ? MACRO_ASSETS.filter((a) => keys.includes(a.key)) : MACRO_ASSETS;
  const ck = wanted.map((a) => a.key).join(',');
  const now = Date.now();
  const hit = cache.get(ck);
  if (hit && now - hit.ts < CACHE_TTL_MS) {
    return { rows: hit.data, ms: 0, cached: true };
  }

  const t0 = Date.now();
  const settled = await Promise.all(
    wanted.map(async (def) => {
      try {
        return await loadOne(def);
      } catch {
        return null;
      }
    })
  );
  const rows = settled.filter((x): x is MacroScanRow => x !== null);
  cache.set(ck, { ts: now, data: rows });
  return { rows, ms: Date.now() - t0, cached: false };
}
