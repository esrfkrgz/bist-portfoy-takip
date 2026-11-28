// TEB Fon & Faiz API proxy + hesaplama motoru.
//
// 4 resmi TEB/CEPTETEB uç noktası kullanılır (API anahtarı gerektirmez).
// Tarayıcıdan doğrudan istek CORS/WAF engeline takıldığı için tüm istekler
// sunucu tarafında (backend) yapılır ve /api/teb/... üzerinden sunulur.
//
// Önbellek: 10 dakika bellek içi; ?refresh=1 ile yenilenebilir.
// Hata durumunda asla uydurma veri üretilmez — HTTP 502 döner.

import { getMacroHistory } from './marketHistory.js';

const TEB_BASE = 'https://www.tebportfoy.com.tr';
const CEPTETEB_BASE = 'https://www.cepteteb.com.tr';
const CACHE_TTL_MS = 10 * 60 * 1000;

interface CacheEntry<T> {
  ts: number;
  data: T;
}
const cache = new Map<string, CacheEntry<any>>();

function cached<T>(key: string, force: boolean, fn: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = cache.get(key);
  if (!force && hit && now - hit.ts < CACHE_TTL_MS) return Promise.resolve(hit.data);
  return fn().then((data) => {
    cache.set(key, { ts: now, data });
    return data;
  });
}

async function fetchJson(url: string, init: RequestInit): Promise<any> {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
  const text = await res.text();
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('JSON parse hatası');
  }
  return json;
}

// ---------- 1. Tüm TEB fonları ----------
export interface TebFund {
  spkCode: string;
  title: string;
  category: string;
  currency: string;
  benchmark: string;
  processHours: string;
  content: string;
  tradingContent: string;
}

export async function getAllFunds(force = false): Promise<TebFund[]> {
  return cached('teb:funds', force, async () => {
    const json = await fetchJson(`${TEB_BASE}/api/funds/GetAll?key=&beginDate=null&endDate=null`, {
      method: 'GET',
      headers: {
        'X-Bone-Language': 'tr-TR',
        Accept: 'application/json',
      },
    });
    const arr = Array.isArray(json) ? json : json?.data || json?.funds || [];
    return arr.map((f: any) => ({
      spkCode: String(f.SpkCode ?? f.spkCode ?? ''),
      title: String(f.Title ?? f.title ?? ''),
      category: String(f.Category?.Title ?? f.category?.title ?? f.Category ?? f.category ?? ''),
      currency: String(f.FundCurrency ?? f.fundCurrency ?? 'TL'),
      benchmark: String(f.Benchmark ?? f.benchmark ?? ''),
      processHours: String(f.FundProcessHours ?? f.fundProcessHours ?? ''),
      content: String(f.Content ?? f.content ?? ''),
      tradingContent: String(f.TradingContent ?? f.tradingContent ?? ''),
    }));
  });
}

// ---------- 2. Fon fiyatları + getiriler + endeksler ----------
export interface FundPricePoint {
  date: string;
  close: number;
  value: number; // kümülatif getiri %
  grossBenchmarkIndex: number | null;
}

export interface FundPriceSeries {
  code: string;
  values: FundPricePoint[];
}

export async function getFundPrices(
  funds: string[],
  beginDate: string,
  endDate: string,
  force = false
): Promise<FundPriceSeries[]> {
  const key = `teb:prices:${funds.join(',')}:${beginDate}:${endDate}`;
  return cached(key, force, async () => {
    const json = await fetchJson(`${TEB_BASE}/api/Funds/FundROCCompareDates`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Bone-Language': 'tr-TR',
      },
      body: JSON.stringify({ Funds: funds, BeginDate: beginDate, EndDate: endDate }),
    });
    const arr = Array.isArray(json) ? json : json?.data || json?.result || [];
    return arr.map((s: any) => {
      const raw = Array.isArray(s.Values) ? s.Values : s.values || [];
      // Tekrar eden kapanış noktasını ayıkla (TEB yeni günün fiyatını henüz açıklamamış olabilir)
      const cleaned: any[] = [];
      for (let i = 0; i < raw.length; i++) {
        const prev = cleaned[cleaned.length - 1];
        const cur = raw[i];
        if (prev && cur.Close === prev.Close && cur.Value === prev.Value && i === raw.length - 1) {
          // son nokta tekrar ediyorsa atla (yeni gün henüz yok)
          continue;
        }
        cleaned.push(cur);
      }
      return {
        code: String(s.Code ?? s.code ?? s.FundCode ?? ''),
        values: cleaned.map((v: any) => ({
          date: String(v.Date ?? v.date ?? ''),
          close: Number(v.Close ?? v.close ?? 0),
          value: Number(v.Value ?? v.value ?? 0),
          grossBenchmarkIndex: v.GrossBenchmarkIndex != null ? Number(v.GrossBenchmarkIndex) : null,
        })),
      };
    });
  });
}

// ---------- 3. Marifetli hesap faiz dilimleri ----------
export interface MarifetliTier {
  altLimit: number;
  ustLimit: number;
  hosgeldinOran: number; // yıllık %
  tabelaOran: number; // yıllık %
  vadesizBakiye: number; // faiz işlemeyen tutar
  fonEkFaizOrani: number;
  fonAdet: number;
  fonTuru: string;
}

export async function getMarifetliRates(force = false): Promise<MarifetliTier[]> {
  return cached('teb:marifetli', force, async () => {
    const res = await fetch(`${CEPTETEB_BASE}/Services/GetCeptetebMarifetliTabela`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
        Referer: 'https://www.cepteteb.com.tr/cepteteb-marifetli-hesap-faiz-oranlari',
      },
      body: 'paraKod=TL&ceptetebEH=E',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const arr = Array.isArray(json) ? json : json?.data || json?.result || json?.items || [];
    return arr.map((t: any) => ({
      altLimit: Number(t.altLimit ?? t.AltLimit ?? 0),
      ustLimit: Number(t.ustLimit ?? t.UstLimit ?? 0),
      hosgeldinOran: Number(t.hosgeldinOran ?? t.HosgeldinOran ?? 0),
      tabelaOran: Number(t.tabelaOran ?? t.TabelaOran ?? 0),
      vadesizBakiye: Number(t.vadesizBakiye ?? t.VadesizBakiye ?? 0),
      fonEkFaizOrani: Number(t.fonEkFaizOrani ?? t.FonEkFaizOrani ?? 0),
      fonAdet: Number(t.fonAdet ?? t.FonAdet ?? 0),
      fonTuru: String(t.fonTuru ?? t.FonTuru ?? ''),
    }));
  });
}

// ---------- 4. Normal vadeli mevduat faiz tablosu ----------
export interface VadeliTier {
  tutarMin: number;
  tutarMax: number;
  vadeMin: number;
  vadeMax: number;
  faizOran: number; // yıllık %
}

export async function getVadeliRates(force = false): Promise<VadeliTier[]> {
  return cached('teb:vadeli', force, async () => {
    const res = await fetch(`${CEPTETEB_BASE}/Services/VadeliHesapFaizOranList`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
        Referer: 'https://www.cepteteb.com.tr/hesaplama/mevduat-faizi-hesaplama',
      },
      body: 'paraKod=TL&ceptetebEH=E',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const arr = Array.isArray(json) ? json : json?.data || json?.result || json?.items || [];
    return arr.map((t: any) => ({
      tutarMin: Number(t.tutarMin ?? t.TutarMin ?? 0),
      tutarMax: Number(t.tutarMax ?? t.TutarMax ?? 0),
      vadeMin: Number(t.vadeMin ?? t.VadeMin ?? 0),
      vadeMax: Number(t.vadeMax ?? t.VadeMax ?? 0),
      faizOran: Number(t.faizOran ?? t.FaizOran ?? 0),
    }));
  });
}

// ---------- Hesaplama motorları ----------

// Marifetli hesap: günlük bileşik, vadesiz bakiye düşülür
export function calcMarifetli(
  anapara: number,
  yillikOran: number,
  vadesizBakiye: number,
  gunSayisi: number,
  stopajOrani = 15
): { brut: number; net: number; gunlukNet: number[] } {
  const faizIsleyen0 = Math.max(0, anapara - vadesizBakiye);
  let faizIsleyen = faizIsleyen0;
  const gunlukNet: number[] = [];
  let toplamNet = 0;
  for (let g = 0; g < gunSayisi; g++) {
    const brut = faizIsleyen * (yillikOran / 100) / 365;
    const stopaj = brut * (stopajOrani / 100);
    const net = brut - stopaj;
    gunlukNet.push(net);
    toplamNet += net;
    faizIsleyen += net;
  }
  const brutToplam = faizIsleyen - faizIsleyen0;
  return { brut: brutToplam + toplamNet * (stopajOrani / (100 - stopajOrani)), net: toplamNet, gunlukNet };
}

// Vadeli mevduat: basit faiz
export function calcVadeli(
  anapara: number,
  faizOran: number,
  gunSayisi: number,
  stopajOrani = 15
): { brut: number; net: number } {
  const brut = anapara * (faizOran / 100) * (gunSayisi / 365);
  const net = brut * (1 - stopajOrani / 100);
  return { brut, net };
}

// Fondan getiri: kümülatif Value %'sini kullan (TEB'in kendi hesaplaması)
export function fundReturnPct(points: FundPricePoint[]): number | null {
  if (!points || points.length < 2) return null;
  const first = points[0].value;
  const last = points[points.length - 1].value;
  if (!isFinite(first) || !isFinite(last)) return null;
  return last - first;
}

// Günlük eşdeğer getiri (geometrik): (1+r)^(1/n)-1
export function dailyEquivalent(totalPct: number, days: number): number {
  if (days <= 0) return 0;
  return (Math.pow(1 + totalPct / 100, 1 / days) - 1) * 100;
}

// Marifetli dilimini bul
export function findMarifetliTier(tiers: MarifetliTier[], amount: number): MarifetliTier | null {
  return tiers.find((t) => amount >= t.altLimit && (t.ustLimit === 0 || amount <= t.ustLimit)) || null;
}

// Vadeli dilimini bul
export function findVadeliTier(tiers: VadeliTier[], amount: number, days: number): VadeliTier | null {
  return (
    tiers.find((t) => amount >= t.tutarMin && (t.tutarMax === 0 || amount <= t.tutarMax) && days >= t.vadeMin && days <= t.vadeMax) ||
    null
  );
}

// Marifetli + Vadeli + Fon karşılaştırma
export interface ComparisonResult {
  amount: number;
  days: number;
  stopajOrani: number;
  fund: {
    code: string;
    name: string;
    totalPct: number | null;
    netAmount: number | null;
    dailyEquiv: number | null;
  };
  marifetli: {
    tier: MarifetliTier | null;
    oran: number; // uygulanan yıllık oran
    brut: number;
    net: number;
    netAmount: number;
    dailyEquiv: number;
  };
  vadeli: {
    tier: VadeliTier | null;
    oran: number;
    brut: number;
    net: number;
    netAmount: number;
    dailyEquiv: number;
  };
  best: 'fund' | 'marifetli' | 'vadeli';
}

export async function compareFund(
  fundCode: string,
  fundName: string,
  amount: number,
  days: number,
  stopajOrani = 15,
  force = false
): Promise<ComparisonResult> {
  const endDate = new Date();
  const beginDate = new Date(endDate.getTime() - days * 24 * 60 * 60 * 1000);
  const fmt = (d: Date) => d.toISOString().slice(0, 10);

  const [prices, marifetliTiers, vadeliTiers] = await Promise.all([
    getFundPrices([fundCode], fmt(beginDate), fmt(endDate), force),
    getMarifetliRates(force),
    getVadeliRates(force),
  ]);

  const series = prices[0];
  const pts = series?.values || [];
  const totalPct = fundReturnPct(pts);
  const fundNetAmount = totalPct != null ? amount * (1 + totalPct / 100) : null;

  // Marifetli: hoş geldin oranı varsa onu kullan (ilk 3 ay için), yoksa tabela
  const mTier = findMarifetliTier(marifetliTiers, amount);
  const mOran = mTier ? (mTier.hosgeldinOran > 0 ? mTier.hosgeldinOran : mTier.tabelaOran) : 0;
  const mCalc = calcMarifetli(amount, mOran, mTier?.vadesizBakiye ?? 0, days, stopajOrani);

  // Vadeli: en iyi vadeyi bul (amount + days aralığı)
  const vTier = findVadeliTier(vadeliTiers, amount, days);
  const vOran = vTier?.faizOran ?? 0;
  const vCalc = calcVadeli(amount, vOran, days, stopajOrani);

  const fundDaily = totalPct != null ? dailyEquivalent(totalPct, days) : 0;
  const marDaily = dailyEquivalent((mCalc.net / amount) * 100, days);
  const vadDaily = dailyEquivalent((vCalc.net / amount) * 100, days);

  const best: 'fund' | 'marifetli' | 'vadeli' =
    (fundNetAmount ?? amount) >= amount + mCalc.net && (fundNetAmount ?? amount) >= amount + vCalc.net
      ? 'fund'
      : mCalc.net >= vCalc.net
        ? 'marifetli'
        : 'vadeli';

  return {
    amount,
    days,
    stopajOrani,
    fund: {
      code: fundCode,
      name: fundName,
      totalPct,
      netAmount: fundNetAmount,
      dailyEquiv: fundDaily,
    },
    marifetli: {
      tier: mTier,
      oran: mOran,
      brut: mCalc.brut,
      net: mCalc.net,
      netAmount: amount + mCalc.net,
      dailyEquiv: marDaily,
    },
    vadeli: {
      tier: vTier,
      oran: vOran,
      brut: vCalc.brut,
      net: vCalc.net,
      netAmount: amount + vCalc.net,
      dailyEquiv: vadDaily,
    },
    best,
  };
}
