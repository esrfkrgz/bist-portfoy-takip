// TD Sequential (Tom DeMark) motoru — 3 aşamalı yorgunluk (exhaustion) dizisi.
//
//   1) PRICE FLIP  : Bullish flip = close[1] < close[5] ve close > close[4]
//                    Bearish flip = close[1] > close[5] ve close < close[4]
//   2) TD SETUP    : Fiyat çevriminden sonra 9 ARDIŞIK bar, her biri close 4 bar öncesinin
//                    ALTINDA (buy setup) / ÜSTÜNDE (sell setup). Tek bar ihlal ederse
//                    dizi sıfırlanır, yeni fiyat çevrimi beklenir.
//   3) TD COUNTDOWN: Setup bar 9'dan itibaren 13 bar — close, 2 bar öncesinin DİBİNİN
//                    ALTINDA (buy) / TEPESİNİN ÜSTÜNDE (sell). ARDIŞIK olmak zorunda
//                    değildir; uygun tüm barlar 13'e kadar sayılır.
//
// DeMark kuralları:
//   PERFECTION  : Buy'da bar 8 veya 9'un dibi, bar 6 VE bar 7'nin diplerinden ≤ olmalı.
//                 Sonradan da (deferred) mükemmelleşebilir.
//   INTERSECTION: Setup 8. barından itibaren bar tepesi ≥ 3+ eski günün herhangi bir dibi.
//   TDST        : Buy setup'ta direnç = 9 barın en yüksek tepesi, destek = en düşük dibi
//                 (satışta tersi). Geri sayım bu seviyeye kapanışla iptal olur.
//   QUALIFIER   : Geri sayım bar 13'ün dibi ≤ geri sayım bar 8'in KAPANIŞI.
//   RECYCLE     : 13'e ulaşıldıktan sonra fiyat devam ederse 13. bar 1 sayılır (en fazla 2).
//   PERMUTATION : Setup 9 tamamlandıktan sonra ters yönde fiyat çevrimi gelirse o setup
//                 başarısızdır; aynı yöndeki sonraki setup "permuted" (en güçlü) olur.
//   RECYCLED    : Setup 7. bardan sonra iptal edilmişse, sonraki setup "recycled" sayılır.
//   TD COMBO    : Setup bar 1'den başlayan, 13 hedefli, 4 koşulun AYNI anda sağlandığı
//                 hızlı varyant (Setup 9'u beklemez).
//
// Sihirli indikatör değildir; yalnızca "yapısal tükenme koşulları oluştu" der.
// Skor DeMark kurallarından türetilmiştir; yatırım tavsiyesi değildir.

import { getHistory, HistoryCandle } from './marketHistory.js';

const SETUP_LOOKBACK = 4;
const SETUP_TARGET = 9;
const CD_LOOKBACK = 2;
const CD_TARGET = 13;
const INTERSECTION_LB = 3;
const INTERSECTION_DEPTH = 8;
const RECYCLE_MAX = 2;
const RECYCLE_SETUP_MIN = 7;
const DEFERRED_PERFECT_BARS = 10;
const FRESH_13_BARS = 3; // 13 tetiklendikten sonra aksiyon penceresi

export type TdDirection = 'bull' | 'bear';

export type TdPhase =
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

export interface TdSignal {
  key: string;
  label: string;
  detail: string;
  points: number;
}

export interface TdBreakdown {
  key: string;
  label: string;
  detail: string;
  fatal: boolean;
}

export interface TdSetupInfo {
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
  setupBar8Close: number | null;
}

export interface TdCountdownInfo {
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
}

export interface TdResult {
  symbol: string;
  close: number;
  lastTime: number;
  direction: TdDirection;
  phase: TdPhase;
  phaseLabel: string;
  score: number;
  quality: number;
  timing: number;
  grade: 'GUCLU' | 'ORTA' | 'ZAYIF';
  setup: TdSetupInfo;
  countdown: TdCountdownInfo;
  combo: { count: number; active: boolean };
  signals: TdSignal[];
  breakdowns: TdBreakdown[];
  summary: string;
  rsi14: number | null;
  distanceToTdstPct: number | null;
}

interface CompletedSetup {
  dir: 1 | -1;
  idxs: number[];
  endIdx: number;
  perfect: boolean;
  perfectDeferred: boolean;
  intersection: boolean;
  recycled: boolean;
  permuted: boolean;
  tdstResistance: number;
  tdstSupport: number;
  bar8Close: number;
  countdownResolved: boolean;
  countdownDone: boolean;
}

interface CountdownState {
  armed: boolean;
  count: number;
  recycle: number;
  hit13: boolean;
  qualified13: boolean;
  barsSince13: number | null;
  bar8Close: number | null;
  bar13Extreme: number | null;
  cancelled: boolean;
  cancelReason: string | null;
}

interface TdCache {
  ts: number;
  results: TdResult[];
  scanned: number;
  skipped: number;
  ms: number;
}
const cache = new Map<string, TdCache>();
const CACHE_TTL_MS = 60 * 60 * 1000;

function avg(a: number[]): number {
  return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
}

function wilderRsiSeries(closes: number[], period = 14): (number | null)[] {
  const out: (number | null)[] = new Array(closes.length).fill(null);
  if (closes.length <= period) return out;
  let g = 0;
  let l = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) g += d;
    else l -= d;
  }
  g /= period;
  l /= period;
  out[period] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    g = (g * (period - 1) + Math.max(d, 0)) / period;
    l = (l * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  }
  return out;
}

// bar 8 veya 9 dibi ≤ bar 6 VE bar 7 dibi
function isPerfectBuy(candles: HistoryCandle[], idxs: number[]): boolean {
  if (idxs.length < 7) return false;
  const six = candles[idxs[5]].l;
  const seven = candles[idxs[6]].l;
  const eight = candles[idxs[7]].l;
  const nine = idxs.length > 8 ? candles[idxs[8]].l : candles[idxs[7]].l;
  const m = Math.min(eight, nine);
  return m <= six && m <= seven;
}

function isPerfectSell(candles: HistoryCandle[], idxs: number[]): boolean {
  if (idxs.length < 7) return false;
  const six = candles[idxs[5]].h;
  const seven = candles[idxs[6]].h;
  const eight = candles[idxs[7]].h;
  const nine = idxs.length > 8 ? candles[idxs[8]].h : candles[idxs[7]].h;
  const m = Math.max(eight, nine);
  return m >= six && m >= seven;
}

// 8. bar ve sonrası: tepes ≥ 3+ eski günün herhangi bir dibi
function passesIntersection(candles: HistoryCandle[], idxs: number[], dir: 1 | -1): boolean {
  for (let k = 7; k < idxs.length; k++) {
    const i = idxs[k];
    for (let j = Math.max(0, i - INTERSECTION_DEPTH); j <= i - INTERSECTION_LB; j++) {
      if (dir === 1 && candles[i].h >= candles[j].l) return true;
      if (dir === -1 && candles[i].l <= candles[j].h) return true;
    }
  }
  return false;
}

function emptyCountdown(): CountdownState {
  return {
    armed: false,
    count: 0,
    recycle: 0,
    hit13: false,
    qualified13: false,
    barsSince13: null,
    bar8Close: null,
    bar13Extreme: null,
    cancelled: false,
    cancelReason: null,
  };
}

interface EngineOut {
  lastSetup: CompletedSetup | null;
  lastBuySetup: CompletedSetup | null;
  lastSellSetup: CompletedSetup | null;
  developing: { dir: 1 | -1; idxs: number[] } | null;
  developingBarsAgo: number | null;
  buyCountdown: CountdownState;
  sellCountdown: CountdownState;
  comboBuy: number;
  comboSell: number;
  comboBuyActive: boolean;
  comboSellActive: boolean;
  lastFlip: 1 | -1 | null;
  lastFlipIdx: number;
  permuteBuyArmed: boolean;
  permuteSellArmed: boolean;
  priorCountdownDone: { dir: 1 | -1; idx: number } | null;
}

function runEngine(candles: HistoryCandle[]): EngineOut {
  const n = candles.length;
  const c = candles.map((x) => x.c);
  const l = candles.map((x) => x.l);
  const h = candles.map((x) => x.h);
  const v = candles.map((x) => x.v);

  const out: EngineOut = {
    lastSetup: null,
    lastBuySetup: null,
    lastSellSetup: null,
    developing: null,
    developingBarsAgo: null,
    buyCountdown: emptyCountdown(),
    sellCountdown: emptyCountdown(),
    comboBuy: 0,
    comboSell: 0,
    comboBuyActive: false,
    comboSellActive: false,
    lastFlip: null,
    lastFlipIdx: -1,
    permuteBuyArmed: false,
    permuteSellArmed: false,
    priorCountdownDone: null,
  };

  let armedBuy = false;
  let armedSell = false;
  let prevBuyCancelCount = -1;
  let prevSellCancelCount = -1;
  let comboPrevBuyClose: number | null = null;
  let comboPrevSellClose: number | null = null;
  let comboBuyTrail: number[] = [];
  let comboSellTrail: number[] = [];

  for (let i = 5; i < n; i++) {
    // 1) PRICE FLIP
    //    Bearish flip (satış tetikleyici) = close[1] > close[5] ve close < close[4]
    //      → BUY setup'ı silahlandırır (flip barın kendisi setup bar 1'i olabilir)
    //    Bullish flip (alış tetikleyici) = close[1] < close[5] ve close > close[4]
    //      → SELL setup'ı silahlandırır
    if (c[i - 1] > c[i - 5] && c[i] < c[i - SETUP_LOOKBACK]) {
      armedBuy = true;
      armedSell = false;
      out.lastFlip = 1;
      out.lastFlipIdx = i;
      // BEARISH flip after a completed-but-unresolved SELL setup = o setup başarısız
      if (out.lastSellSetup && !out.lastSellSetup.countdownDone) out.permuteSellArmed = true;
    } else if (c[i - 1] < c[i - 5] && c[i] > c[i - SETUP_LOOKBACK]) {
      armedSell = true;
      armedBuy = false;
      out.lastFlip = -1;
      out.lastFlipIdx = i;
      // BULLISH flip after a completed-but-unresolved BUY setup = o setup başarısız
      if (out.lastBuySetup && !out.lastBuySetup.countdownDone) out.permuteBuyArmed = true;
    }

    // 2) SETUP sayımı (ardışık 9)
    const downBar = c[i] < c[i - SETUP_LOOKBACK];
    const upBar = c[i] > c[i - SETUP_LOOKBACK];

    if (downBar) {
      if (out.developing && out.developing.dir === -1) {
        prevSellCancelCount = out.developing.idxs.length;
        out.developing = null;
        armedSell = false;
      }
      if (out.developing && out.developing.dir === 1) {
        out.developing.idxs.push(i);
        out.comboBuy = 0;
        out.comboBuyActive = true;
        comboBuyTrail = [c[i]];
        comboPrevBuyClose = c[i];
      } else if (!out.developing && armedBuy) {
        out.developing = { dir: 1, idxs: [i] };
        armedBuy = false;
        out.comboBuy = 0;
        out.comboBuyActive = true;
        comboBuyTrail = [c[i]];
        comboPrevBuyClose = c[i];
        // Aynı yönde yeni setup başladı → eski geri sayımın yerini alır
        if (out.buyCountdown.armed) {
          out.buyCountdown = { ...out.buyCountdown, armed: false, cancelReason: 'Yeni buy setup geri sayımın yerini aldı' };
        }
      }
    } else if (upBar) {
      if (out.developing && out.developing.dir === 1) {
        prevBuyCancelCount = out.developing.idxs.length;
        out.developing = null;
        armedBuy = false;
      }
      if (out.developing && out.developing.dir === -1) {
        out.developing.idxs.push(i);
        out.comboSell = 0;
        out.comboSellActive = true;
        comboSellTrail = [c[i]];
        comboPrevSellClose = c[i];
      } else if (!out.developing && armedSell) {
        out.developing = { dir: -1, idxs: [i] };
        armedSell = false;
        out.comboSell = 0;
        out.comboSellActive = true;
        comboSellTrail = [c[i]];
        comboPrevSellClose = c[i];
        if (out.sellCountdown.armed) {
          out.sellCountdown = { ...out.sellCountdown, armed: false, cancelReason: 'Yeni sell setup geri sayımın yerini aldı' };
        }
      }
    } else if (out.developing) {
      // close == close[4] → eşitlik, dizi sıfırlanır
      if (out.developing.dir === 1) prevBuyCancelCount = out.developing.idxs.length;
      else prevSellCancelCount = out.developing.idxs.length;
      out.developing = null;
    }
    out.developingBarsAgo = out.developing ? n - 1 - out.developing.idxs[out.developing.idxs.length - 1] : null;

    // 3) SETUP tamamlandı mı?
    if (out.developing && out.developing.idxs.length >= SETUP_TARGET) {
      const dir = out.developing.dir;
      const idxs = out.developing.idxs.slice(0, SETUP_TARGET);
      const setup: CompletedSetup = {
        dir,
        idxs,
        endIdx: idxs[idxs.length - 1],
        perfect: dir === 1 ? isPerfectBuy(candles, idxs) : isPerfectSell(candles, idxs),
        perfectDeferred: false,
        intersection: passesIntersection(candles, idxs, dir),
        recycled:
          dir === 1 ? prevBuyCancelCount >= RECYCLE_SETUP_MIN : prevSellCancelCount >= RECYCLE_SETUP_MIN,
        permuted: dir === 1 ? out.permuteBuyArmed : out.permuteSellArmed,
        tdstResistance: Math.max(...idxs.map((x) => h[x])),
        tdstSupport: Math.min(...idxs.map((x) => l[x])),
        bar8Close: c[idxs[7]],
        countdownResolved: false,
        countdownDone: false,
      };
      if (dir === 1) {
        out.lastBuySetup = setup;
        out.buyCountdown = { ...emptyCountdown(), armed: true };
        prevBuyCancelCount = -1;
        out.permuteBuyArmed = false;
      } else {
        out.lastSellSetup = setup;
        out.sellCountdown = { ...emptyCountdown(), armed: true };
        prevSellCancelCount = -1;
        out.permuteSellArmed = false;
      }
      out.lastSetup = setup;
      out.developing = null;
    }

    // 4) TD COMBO — 4 koşul aynı anda, hedef 13
    if (out.comboBuyActive && i >= 2 && out.comboBuy < CD_TARGET) {
      const cond =
        c[i] <= l[i - CD_LOOKBACK] && l[i] < l[i - 1] && c[i] <= c[i - 1] &&
        (comboPrevBuyClose === null || c[i] <= comboPrevBuyClose);
      if (cond) {
        out.comboBuy++;
        comboPrevBuyClose = c[i];
        comboBuyTrail.push(c[i]);
        // 11-12-13 sıralı düşüş şartı
        if (out.comboBuy >= 11) {
          const t = comboBuyTrail.slice(-3);
          if (!(t[0] > t[1] && t[1] > t[2])) out.comboBuy = 10;
        }
      }
    }
    if (out.comboSellActive && i >= 2 && out.comboSell < CD_TARGET) {
      const cond =
        c[i] >= h[i - CD_LOOKBACK] && h[i] > h[i - 1] && c[i] >= c[i - 1] &&
        (comboPrevSellClose === null || c[i] >= comboPrevSellClose);
      if (cond) {
        out.comboSell++;
        comboPrevSellClose = c[i];
        comboSellTrail.push(c[i]);
        if (out.comboSell >= 11) {
          const t = comboSellTrail.slice(-3);
          if (!(t[0] < t[1] && t[1] < t[2])) out.comboSell = 10;
        }
      }
    }

    // 5) TD COUNTDOWN — 13, ardışık olmayan
    if (out.buyCountdown.armed && out.lastBuySetup) {
      const s = out.lastBuySetup;
      if (out.buyCountdown.barsSince13 !== null) out.buyCountdown.barsSince13++;
      if (i > s.endIdx) {
        if (c[i] > s.tdstResistance) {
          out.buyCountdown.cancelled = true;
          out.buyCountdown.cancelReason = `TDST direnci ${s.tdstResistance.toFixed(2)} aşıldı`;
          out.buyCountdown.armed = false;
          s.countdownResolved = true;
        } else if (c[i] <= l[i - CD_LOOKBACK]) {
          out.buyCountdown.count++;
          if (out.buyCountdown.count === 8) out.buyCountdown.bar8Close = c[i];
          if (out.buyCountdown.count === CD_TARGET) {
            out.buyCountdown.hit13 = true;
            out.buyCountdown.bar13Extreme = l[i];
            out.buyCountdown.qualified13 =
              out.buyCountdown.bar8Close !== null && l[i] <= out.buyCountdown.bar8Close;
            out.buyCountdown.barsSince13 = 0;
            s.countdownDone = true;
            if (out.buyCountdown.recycle < RECYCLE_MAX) {
              // Fiyat 13'e rağmen devam etti → DeMark recycle: 13. bar yeni 1. bar olur
              out.buyCountdown.recycle++;
              out.buyCountdown.count = 1;
              out.buyCountdown.bar8Close = null;
            } else {
              out.buyCountdown.armed = false;
              out.buyCountdown.cancelReason = '13’e iki kez ulaşıldı, üçüncüsü aranmıyor';
              s.countdownResolved = true;
            }
          }
        }
      }
    }

    if (out.sellCountdown.armed && out.lastSellSetup) {
      const s = out.lastSellSetup;
      if (out.sellCountdown.barsSince13 !== null) out.sellCountdown.barsSince13++;
      if (i > s.endIdx) {
        if (c[i] < s.tdstSupport) {
          out.sellCountdown.cancelled = true;
          out.sellCountdown.cancelReason = `TDST desteği ${s.tdstSupport.toFixed(2)} kırıldı`;
          out.sellCountdown.armed = false;
          s.countdownResolved = true;
        } else if (c[i] >= h[i - CD_LOOKBACK]) {
          out.sellCountdown.count++;
          if (out.sellCountdown.count === 8) out.sellCountdown.bar8Close = c[i];
          if (out.sellCountdown.count === CD_TARGET) {
            out.sellCountdown.hit13 = true;
            out.sellCountdown.bar13Extreme = h[i];
            out.sellCountdown.qualified13 =
              out.sellCountdown.bar8Close !== null && h[i] >= out.sellCountdown.bar8Close;
            out.sellCountdown.barsSince13 = 0;
            s.countdownDone = true;
            if (out.sellCountdown.recycle < RECYCLE_MAX) {
              out.sellCountdown.recycle++;
              out.sellCountdown.count = 1;
              out.sellCountdown.bar8Close = null;
            } else {
              out.sellCountdown.armed = false;
              out.sellCountdown.cancelReason = '13’e iki kez ulaşıldı, üçüncüsü aranmıyor';
              s.countdownResolved = true;
            }
          }
        }
      }
    }

    // Deferred perfection: setup sonrası 10 bar içinde bar 6 ve 7 diplerinin altı
    if (out.lastSetup && !out.lastSetup.perfect && !out.lastSetup.perfectDeferred) {
      const s = out.lastSetup;
      if (i > s.endIdx && i <= s.endIdx + DEFERRED_PERFECT_BARS) {
        const lim = Math.min(candles[s.idxs[5]].l, candles[s.idxs[6]].l);
        if (s.dir === 1 && l[i] <= lim) s.perfectDeferred = true;
        if (s.dir === -1 && h[i] >= Math.max(candles[s.idxs[5]].h, candles[s.idxs[6]].h)) s.perfectDeferred = true;
      }
    }
  }

  void v;
  return out;
}

// ---- Tek hisse skorlama ----

const PHASE_LABEL: Record<TdPhase, string> = {
  YOK: 'Sinyal Yok',
  SETUP_GELISIYOR: 'Setup Gelişiyor',
  SETUP_9: 'Setup 9 Tamamlandı',
  GERI_SAYIM_1_7: 'Geri Sayım 1-7',
  GERI_SAYIM_8_9: 'Geri Sayım 8-9',
  GERI_SAYIM_10_12: 'Geri Sayım 10-12',
  GERI_SAYIM_13: 'Geri Sayım 13',
  GERI_SAYIM_NITELIKLI: '13 + Qualify (Nitelikli)',
  IPTAL: 'İptal Edildi',
  BOZULDU: 'Bozuldu',
};

function scoreSetup(dir: TdDirection, eng: EngineOut, n: number, candles: HistoryCandle[]): {
  setup: TdSetupInfo;
  signals: TdSignal[];
  breakdowns: TdBreakdown[];
} {
  const signals: TdSignal[] = [];
  const breakdowns: TdBreakdown[] = [];
  const isBull = dir === 'bull';
  const dev = eng.developing && eng.developing.dir === (isBull ? 1 : -1) ? eng.developing : null;
  const s = isBull ? eng.lastBuySetup : eng.lastSellSetup;

  const setup: TdSetupInfo = {
    completed: false,
    count: dev ? dev.idxs.length : 0,
    perfect: false,
    perfectDeferred: false,
    intersection: false,
    recycled: false,
    permuted: false,
    barsAgo: null,
    tdstResistance: null,
    tdstSupport: null,
    setupBar8Close: null,
  };

  if (dev) {
    setup.count = dev.idxs.length;
    setup.barsAgo = eng.developingBarsAgo;
    if (dev.idxs.length >= 7) {
      signals.push({
        key: 'setup-forming',
        label: `Setup ${dev.idxs.length}/9 Gelişiyor`,
        detail: `${n - dev.idxs[dev.idxs.length - 1]} bar önce başladı, ${SETUP_TARGET - dev.idxs.length} bar kaldı`,
        points: dev.idxs.length >= 8 ? 2 : 1,
      });
    } else if (dev.idxs.length >= 4) {
      signals.push({
        key: 'setup-forming',
        label: `Setup ${dev.idxs.length}/9 Gelişiyor`,
        detail: `${n - dev.idxs[dev.idxs.length - 1]} bar önce başladı`,
        points: 1,
      });
    }
    if (dev.idxs.length < SETUP_TARGET) {
      breakdowns.push({
        key: 'setup-incomplete',
        label: 'Setup Henüz Tamamlanmadı',
        detail: `9’a ulaşmadan (şu an ${dev.idxs.length}) iptal edilirse dizi geçersiz sayılır`,
        fatal: false,
      });
    }
    return { setup, signals, breakdowns };
  }

  if (!s) {
    breakdowns.push({
      key: 'no-setup',
      label: 'Aktif TD Yapısı Yok',
      detail: isBull
        ? 'Son fiyat çevriminden bu yana 9 ardışık düşüş barı oluşmadı'
        : 'Son fiyat çevriminden bu yana 9 ardışık yükseliş barı oluşmadı',
      fatal: true,
    });
    return { setup, signals, breakdowns };
  }

  setup.completed = true;
  setup.perfect = s.perfect;
  setup.perfectDeferred = s.perfectDeferred;
  setup.intersection = s.intersection;
  setup.recycled = s.recycled;
  setup.permuted = s.permuted;
  setup.tdstResistance = s.tdstResistance;
  setup.tdstSupport = s.tdstSupport;
  setup.setupBar8Close = s.bar8Close;
  setup.barsAgo = n - 1 - s.endIdx;
  setup.count = SETUP_TARGET;

  const barsSince = n - 1 - s.endIdx;
  if (barsSince > 30) {
    breakdowns.push({
      key: 'stale',
      label: 'Setup Eski',
      detail: `Setup ${barsSince} bar önce tamamlandı; dizi güncelliğini yitiriyor`,
      fatal: false,
    });
  }

  signals.push({
    key: 'setup9',
    label: 'TD Setup 9 Tamamlandı',
    detail: `9 ardışık bar 4 bar öncesinin ${isBull ? 'altında' : 'üstünde'} kapandı (${barsSince} bar önce)`,
    points: 3,
  });

  if (s.perfect) {
    signals.push({
      key: 'perfect',
      label: 'Perfect (Mükemmel) Setup',
      detail: 'Bar 8 veya 9, bar 6 ve 7’nin ötesine uzandı — DeMark’ın en güçlü setup kalitesi',
      points: 3,
    });
  } else if (s.perfectDeferred) {
    signals.push({
      key: 'perfect-deferred',
      label: 'Gecikmeli Perfect Setup',
      detail: 'Setup sonrası fiyat bar 6-7 diplerinin altına indi; mükemmelleşme tamamlandı',
      points: 2,
    });
  } else {
    breakdowns.push({
      key: 'imperfect',
      label: 'Setup Mükemmel Değil',
      detail: 'Bar 8-9, bar 6-7 ötesine uzanmadı; dönüş olasılığı perfect setup’a göre daha düşük',
      fatal: false,
    });
  }

  if (s.permuted) {
    signals.push({
      key: 'permuted',
      label: 'Permuted Setup',
      detail: 'Önceki setup 9’a ulaştı ama dönüş gelmedi; DeMark izin verdiği EN GÜÇLÜ setup',
      points: 3,
    });
  }
  if (s.recycled) {
    signals.push({
      key: 'recycled',
      label: 'Recycled Setup',
      detail: `Önceki setup 7+ bar'da iptal edildi; bu setup onun devamı (daha güçlü)`,
      points: 2,
    });
  }
  if (s.intersection) {
    signals.push({
      key: 'intersection',
      label: 'Intersection Teyidi',
      detail: isBull
        ? 'Setup 8. bardan sonra tepeler 3+ eski günün diplerinin üstünde — düzenli iniş'
        : 'Setup 8. bardan sonra dipler 3+ eski günün tepelerinin altında — düzenli yükseliş',
      points: 1,
    });
  } else {
    breakdowns.push({
      key: 'no-intersection',
      label: 'Intersection Yok',
      detail: 'Fiyat düzensiz hareket etti; DeMark düzenli trend koşulunu karşılamıyor',
      fatal: false,
    });
  }

  void candles;
  return { setup, signals, breakdowns };
}

function scoreCountdown(
  dir: TdDirection,
  eng: EngineOut,
  close: number
): {
  countdown: TdCountdownInfo;
  signals: TdSignal[];
  breakdowns: TdBreakdown[];
  distancePct: number | null;
  timing: number;
} {
  const signals: TdSignal[] = [];
  const breakdowns: TdBreakdown[] = [];
  const isBull = dir === 'bull';
  const cd = isBull ? eng.buyCountdown : eng.sellCountdown;
  const s = isBull ? eng.lastBuySetup : eng.lastSellSetup;

  const countdown: TdCountdownInfo = {
    armed: cd.armed,
    count: cd.count,
    recycle: cd.recycle,
    qualified: cd.qualified13,
    completed: cd.hit13,
    barsSince13: cd.barsSince13,
    bar8Close: cd.bar8Close,
    bar13Extreme: cd.bar13Extreme,
    cancelled: cd.cancelled,
    cancelReason: cd.cancelReason,
  };

  const limit = isBull ? s?.tdstResistance ?? null : s?.tdstSupport ?? null;
  const distancePct = limit && limit > 0 ? ((close - limit) / limit) * 100 : null;

  if (!cd.armed) {
    if (!s) {
      // O yönde hiç setup tamamlanmamış — geri sayım zaten konu dışı, uyarı üretme
      return { countdown, signals, breakdowns, distancePct, timing: 0 };
    }
    const devNow = eng.developing && eng.developing.dir === (isBull ? 1 : -1) ? eng.developing : null;
    if (devNow) {
      breakdowns.push({
        key: 'cd-superseded',
        label: 'Geri Sayımın Yerini Yeni Setup Aldı',
        detail: `${isBull ? 'Buy' : 'Sell'} setup ${devNow.idxs.length}/9 gelişiyor; eski geri sayım geçersiz`,
        fatal: false,
      });
      return { countdown, signals, breakdowns, distancePct, timing: 0 };
    }
    if (cd.cancelled) {
      breakdowns.push({
        key: 'cd-cancelled',
        label: 'Geri Sayım İptal',
        detail: cd.cancelReason || 'DeMark iptal koşulu tetiklendi',
        fatal: true,
      });
    } else {
      breakdowns.push({
        key: 'cd-none',
        label: 'Geri Sayım Başlamadı',
        detail: `Setup 9 tamamlandı ama 13 barlık geri sayımda henüz uygun bar oluşmadı (${cd.count}/13)`,
        fatal: true,
      });
    }
    return { countdown, signals, breakdowns, distancePct, timing: 0 };
  }

  const remaining = CD_TARGET - cd.count;
  let timing = 0;
  // Tek bantlı puanlama: aynı anda çift sayım olmasın
  if (cd.hit13) {
    if (cd.recycle > 0) {
      breakdowns.push({
        key: 'cd-recycle',
        label: `${cd.recycle}. Recycle — Dönüş Gerçekleşmedi`,
        detail: isBull
          ? 'Geri sayım 13’e ulaştı ama fiyat almayı sürdürdü. DeMark sistemi trendin yeniden üretildiğini söyler: bu tükenme değil, trend sürmesi.'
          : 'Geri sayım 13’e ulaştı ama fiyat satmayı sürdürdü. DeMark sistemi trendin yeniden üretildiğini söyler: bu tükenme değil, trend sürmesi.',
        fatal: true,
      });
    } else if (cd.barsSince13 !== null && cd.barsSince13 > FRESH_13_BARS) {
      breakdowns.push({
        key: 'cd-13-stale',
        label: '13 Sinyali Bayatladı',
        detail: `13 tetiklendi ama ${cd.barsSince13} bar oldu ve dönüş gerçekleşmedi; fırsat penceresi kapandı`,
        fatal: true,
      });
    }
    signals.push({
      key: 'cd-13',
      label: cd.qualified13 ? 'Geri Sayım 13 + Qualify' : 'Geri Sayım 13',
      detail: cd.qualified13
        ? `13 bar tamamlandı ve nitelik sağlandı: bar 13 ${isBull ? 'dibi' : 'tepesi'} (${cd.bar13Extreme?.toFixed(2)}) ≤ bar 8 kapanışı (${cd.bar8Close?.toFixed(2)})`
        : `13 bar tamamlandı ancak nitelik sağlanmadı — dönüş zayıf`,
      points: cd.recycle > 0 ? 4 : cd.qualified13 ? 12 : 8,
    });
    timing = cd.recycle > 0 ? 4 : cd.qualified13 ? 12 : 8;
  } else if (cd.count >= 10) {
    signals.push({
      key: 'cd-10-12',
      label: `Geri Sayım ${cd.count}/13 — Sinyale Yakın`,
      detail: `Sadece ${remaining} bar kaldı, tetik neredeyse aktif`,
      points: 6,
    });
    timing = 6;
  } else if (cd.count >= 8) {
    signals.push({
      key: 'cd-8-9',
      label: `Geri Sayım ${cd.count}/13 — Anahtar Bölge`,
      detail: `8. bar sonrası kritik eşik; ${remaining} bar sonra 13`,
      points: 3,
    });
    timing = 3;
  } else if (cd.count >= 1) {
    signals.push({
      key: 'cd-1-7',
      label: `Geri Sayım ${cd.count}/13`,
      detail: `${remaining} bar kaldı${cd.recycle > 0 ? ` • ${cd.recycle}. recycle` : ''}`,
      points: 1,
    });
    timing = 1;
  }

  if (cd.recycle > 0) {
    breakdowns.push({
      key: 'cd-recycle',
      label: `${cd.recycle}. Recycle — Dönüş Gerçekleşmedi`,
      detail: isBull
        ? 'Geri sayım 13’e ulaştı ama fiyat almayı sürdürdü. DeMark sistemi trendin yeniden üretildiğini söyler: bu tükenme değil, trend sürmesi.'
        : 'Geri sayım 13’e ulaştı ama fiyat satmayı sürdürdü. DeMark sistemi trendin yeniden üretildiğini söyler: bu tükenme değil, trend sürmesi.',
      fatal: true,
    });
  } else if (cd.hit13 && !cd.qualified13) {
    breakdowns.push({
      key: 'cd-not-qualified',
      label: 'Qualify Yok',
      detail: isBull
        ? 'Bar 13 dibi bar 8 kapanışının altına inmedi — DeMark nitelik dönüşü değil'
        : 'Bar 13 tepesi bar 8 kapanışının üstüne çıkmadı — DeMark nitelik dönüşü değil',
      fatal: false,
    });
  } else if (!cd.hit13 && cd.count >= 8) {
    breakdowns.push({
      key: 'cd-no-qualify-yet',
      label: 'Qualify Henüz Belirsiz',
      detail: 'Qualify koşulu ancak 13. barda kesinleşir; 8-12 arası henüz değerlendirilemez',
      fatal: false,
    });
  }

  return { countdown, signals, breakdowns, distancePct, timing };
}

function scoreContext(
  dir: TdDirection,
  candles: HistoryCandle[],
  signals: TdSignal[],
  breakdowns: TdBreakdown[]
): void {
  const n = candles.length;
  const c = candles.map((x) => x.c);
  const v = candles.map((x) => x.v);
  const i = n - 1;
  const close = c[i];
  const isBull = dir === 'bull';

  // Konum: yılın dibine/tepesine yakınlık
  const win = Math.min(250, n);
  const lo52 = Math.min(...candles.slice(n - win).map((x) => x.c));
  const hi52 = Math.max(...candles.slice(n - win).map((x) => x.c));
  if (isBull && close <= lo52 * 1.03) {
    signals.push({
      key: 'at-low',
      label: 'Yıl Dibine Yakın',
      detail: `Fiyat ${close.toFixed(2)}, 1 yıllık dip ${lo52.toFixed(2)} seviyesinin %3'ü içinde`,
      points: 1,
    });
  }
  if (!isBull && close >= hi52 * 0.97) {
    signals.push({
      key: 'at-high',
      label: 'Yıl Tepeye Yakın',
      detail: `Fiyat ${close.toFixed(2)}, 1 yıllık tepe ${hi52.toFixed(2)} seviyesinin %3'ü içinde`,
      points: 1,
    });
  }

  // Hacim bitkinliği: son 3 bar hacmi setup barlarının ortalamasından düşük
  if (n >= 30) {
    const recent = avg(v.slice(i - 2, i + 1));
    const base = avg(v.slice(Math.max(0, i - 25), i - 2));
    if (base > 0 && recent < base * 0.75) {
      signals.push({
        key: 'vol-exhaust',
        label: 'Hacim Bitkinliği',
        detail: `Son 3 bar hacmi 25 barın %${Math.round((recent / base) * 100)}'i — düşen fiyat + düşen hacim`,
        points: 1,
      });
    } else if (base > 0 && recent > base * 1.8) {
      signals.push({
        key: 'vol-surge',
        label: 'Hacim Patlaması',
        detail: `Son 3 bar hacmi 25 barın %${Math.round((recent / base) * 100)}'i — yön değişimi olabilir`,
        points: 1,
      });
    }
  }

  // Trend bağlamı
  if (n >= 60) {
    const ema20 = avg(c.slice(i - 19, i + 1));
    if (isBull && close < ema20) {
      signals.push({
        key: 'below-ema20',
        label: 'EMA20 Altında',
        detail: `Fiyat ${close.toFixed(2)}, EMA20 ${ema20.toFixed(2)} altında — aşırı satım lehine`,
        points: 1,
      });
    }
    if (!isBull && close > ema20) {
      signals.push({
        key: 'above-ema20',
        label: 'EMA20 Üstünde',
        detail: `Fiyat ${close.toFixed(2)}, EMA20 ${ema20.toFixed(2)} üstünde — aşırı alım lehine`,
        points: 1,
      });
    }
  }

  if (!isBull && close < lo52) {
    breakdowns.push({
      key: 'below-52w-low',
      label: 'Yıl Dibi Kırıldı',
      detail: `Fiyat 1 yıllık dibin (${lo52.toFixed(2)}) altında; bu bir çöküş, tükenme değil`,
      fatal: true,
    });
  }
  if (isBull && close > hi52) {
    breakdowns.push({
      key: 'above-52w-high',
      label: 'Yıl Tepesi Aşıldı',
      detail: `Fiyat 1 yıllık tepenin (${hi52.toFixed(2)}) üstünde; alım sinyali değil`,
      fatal: true,
    });
  }
}

function analyzeOne(symbol: string, candles: HistoryCandle[]): TdResult | null {
  if (candles.length < 120) return null;
  const n = candles.length;
  const close = candles[n - 1].c;
  const rsi = wilderRsiSeries(candles.map((x) => x.c), 14);
  const eng = runEngine(candles);

  const bullDev = eng.developing && eng.developing.dir === 1 ? eng.developing.idxs.length : 0;
  const sellDev = eng.developing && eng.developing.dir === -1 ? eng.developing.idxs.length : 0;
  const bullCd = eng.buyCountdown;
  const sellCd = eng.sellCountdown;

  // Yön seçimi: en olgun (en ileri) yön
  const bullStrength =
    bullDev * 2 +
    (eng.lastBuySetup ? 10 : 0) +
    bullCd.count * 1.5 +
    (bullCd.hit13 ? 8 : 0) +
    (bullCd.qualified13 ? 6 : 0) +
    (eng.comboBuy >= 8 ? 3 : 0);
  const sellStrength =
    sellDev * 2 +
    (eng.lastSellSetup ? 10 : 0) +
    sellCd.count * 1.5 +
    (sellCd.hit13 ? 8 : 0) +
    (sellCd.qualified13 ? 6 : 0) +
    (eng.comboSell >= 8 ? 3 : 0);

  const direction: TdDirection = bullStrength >= sellStrength ? 'bull' : 'bear';
  const isBull = direction === 'bull';

  const { setup, signals, breakdowns } = scoreSetup(direction, eng, n, candles);
  const cd = scoreCountdown(direction, eng, close);
  signals.push(...cd.signals);
  breakdowns.push(...cd.breakdowns);
  scoreContext(direction, candles, signals, breakdowns);

  // TD Combo 8+
  const comboCount = isBull ? eng.comboBuy : eng.comboSell;
  if (comboCount >= 8) {
    signals.push({
      key: 'combo',
      label: `TD Combo ${comboCount}/13`,
      detail: 'Setup 9’u beklemeden, 4 koşulun aynı anda sağlandığı hızlı varyant',
      points: comboCount >= 11 ? 3 : 1,
    });
  }

  // 9-13-9 dizisi
  if (setup.completed && setup.permuted) {
    signals.push({
      key: '9-13-9',
      label: '9-13-9 Dizisi',
      detail: 'Setup 9 → Geri Sayım 13 → Setup 9; DeMark’ın üçlü sayma yapısı',
      points: 2,
    });
  }

  // TDST yakınlığı
  if (setup.tdstSupport != null && isBull) {
    const d = ((close - setup.tdstSupport) / setup.tdstSupport) * 100;
    if (d >= 0 && d <= 2) {
      signals.push({
        key: 'tdst-near',
        label: 'TDST Desteğinde',
        detail: `Fiyat TDST desteğinin %${d.toFixed(1)} üstünde — DeMark'ın ideal giriş noktası`,
        points: 2,
      });
    }
  }
  if (setup.tdstResistance != null && !isBull) {
    const d = ((setup.tdstResistance - close) / setup.tdstResistance) * 100;
    if (d >= 0 && d <= 2) {
      signals.push({
        key: 'tdst-near',
        label: 'TDST Direncinde',
        detail: `Fiyat TDST direncinin %${d.toFixed(1)} altında — DeMark'ın ideal giriş noktası`,
        points: 2,
      });
    }
  }

  // Aşırı bölge
  const r = rsi[n - 1];
  if (r != null) {
    if (isBull && r < 30) {
      signals.push({
        key: 'rsi-oversold',
        label: `RSI ${r.toFixed(0)} Aşırı Satım`,
        detail: 'TD yapısına momentum aşırı satımı da eşlik ediyor',
        points: 1,
      });
    }
    if (!isBull && r > 70) {
      signals.push({
        key: 'rsi-overbought',
        label: `RSI ${r.toFixed(0)} Aşırı Alım`,
        detail: 'TD yapısına momentum aşırı alımı da eşlik ediyor',
        points: 1,
      });
    }
  }

  // ---- Faz belirleme (öncelik sırası önemli) ----
  const devCount = isBull ? bullDev : sellDev;
  const cdState = isBull ? bullCd : sellCd;
  const relSetup = isBull ? eng.lastBuySetup : eng.lastSellSetup;
  const fatalHit = breakdowns.some((b) => b.fatal);

  let phase: TdPhase;
  const fresh13 = cdState.hit13 && cdState.recycle === 0 && cdState.barsSince13 !== null && cdState.barsSince13 <= FRESH_13_BARS;
  if (devCount > 0) {
    // Yeni setup gelişiyor → eski yapının fazı geçersiz
    phase = 'SETUP_GELISIYOR';
  } else if (fresh13 && cdState.qualified13) {
    phase = 'GERI_SAYIM_NITELIKLI';
  } else if (fresh13) {
    phase = 'GERI_SAYIM_13';
  } else if (cdState.hit13) {
    // 13'e ulaşıldı ama recycle oldu veya fırsat penceresi kapandı
    phase = 'BOZULDU';
  } else if (cdState.armed && cdState.count >= 10) {
    phase = 'GERI_SAYIM_10_12';
  } else if (cdState.armed && cdState.count >= 8) {
    phase = 'GERI_SAYIM_8_9';
  } else if (cdState.armed && cdState.count >= 1) {
    phase = 'GERI_SAYIM_1_7';
  } else if (cdState.cancelled) {
    phase = fatalHit ? 'BOZULDU' : 'IPTAL';
  } else if (relSetup) {
    phase = fatalHit ? 'BOZULDU' : 'SETUP_9';
  } else {
    phase = fatalHit ? 'BOZULDU' : 'YOK';
  }

  // ---- Skor: kalite (setup+bağlam) ve zamanlama (geri sayım) ayrı değerlendirilir ----
  const positive = signals.reduce((s, x) => s + x.points, 0);
  const quality = Math.max(0, positive - cd.timing);
  const timing = cd.timing;
  const penalty = breakdowns.filter((b) => b.fatal).reduce((s) => s + 4, 0);
  const softPenalty = breakdowns.filter((b) => !b.fatal).reduce((s) => s + 1, 0);
  const score = Math.max(0, positive - penalty - softPenalty);
  // DeMark kuralı: setup tek başına sinyal değildir. "Güçlü" için zamanlama
  // en az 8/13 eşiğinde (veya taze bir 13) olmalı.
  const grade: 'GUCLU' | 'ORTA' | 'ZAYIF' =
    score >= 14 && timing >= 6 ? 'GUCLU' : score >= 9 ? 'ORTA' : 'ZAYIF';

  // ---- Özet ----
  const dirWord = isBull ? 'AL' : 'SAT';
  const barsAgo = setup.barsAgo ?? 0;
  const since13 = cd.countdown.barsSince13;
  let summary: string;
  if (phase === 'GERI_SAYIM_NITELIKLI') {
    summary = `${dirWord} sinyali olgunlaştı: Setup 9 + Geri Sayım 13 + Qualify. DeMark’ın en güçlü kombinasyonu${since13 !== null ? ` (${since13} bar önce)` : ''}.`;
  } else if (phase === 'GERI_SAYIM_13') {
    summary = `${dirWord} sinyali tetiklendi: Setup 9 + Geri Sayım 13${cd.countdown.qualified ? '' : ' (qualify yok)'}${since13 !== null ? ` (${since13} bar önce)` : ''}.`;
  } else if (phase === 'BOZULDU' && cd.countdown.completed) {
    summary = `${dirWord} dizisi 13’e ulaştı ama fiyat ${isBull ? 'yükselmeye' : 'düşmeye'} devam etti (${cd.countdown.recycle}. recycle). DeMark’a göre bu tükenme değil, trend sürmesidir.`;
  } else if (phase === 'GERI_SAYIM_10_12') {
    summary = `${dirWord} sinyali yakında: Geri Sayım ${cd.countdown.count}/13, sadece ${CD_TARGET - cd.countdown.count} bar kaldı.`;
  } else if (phase === 'GERI_SAYIM_8_9') {
    summary = `${dirWord} dizisi anahtar bölgede: Geri Sayım ${cd.countdown.count}/13, ${CD_TARGET - cd.countdown.count} bar sonra 13.`;
  } else if (phase === 'GERI_SAYIM_1_7') {
    summary = `${dirWord} dizisi gelişiyor: Setup 9 tamam, geri sayım ${cd.countdown.count}/13.`;
  } else if (phase === 'SETUP_9') {
    summary = `${dirWord} Setup 9 tamamlandı (${barsAgo} bar önce) ama geri sayım henüz başlamadı.`;
  } else if (phase === 'SETUP_GELISIYOR') {
    summary = `${dirWord} setup ${setup.count}/9 gelişiyor; 9'a ulaşmadan iptal edilirse dizi geçersiz.`;
  } else if (phase === 'IPTAL') {
    summary = `${dirWord} geri sayımı iptal oldu: ${cd.countdown.cancelReason || 'koşul tetiklendi'}.`;
  } else if (phase === 'BOZULDU') {
    summary = `${dirWord} TD yapısı bozuldu — artık işlem sinyali değil, sadece bilgi.`;
  } else {
    const alt = isBull ? 'düşüş' : 'yükseliş';
    summary = `Aktif TD yapısı yok: 9 ardışık ${alt} barı oluşmadı.`;
  }

  return {
    symbol,
    close,
    lastTime: candles[n - 1].t,
    direction,
    phase,
    phaseLabel: PHASE_LABEL[phase],
    score,
    quality,
    timing,
    grade,
    setup,
    countdown: cd.countdown,
    combo: { count: comboCount, active: isBull ? eng.comboBuyActive : eng.comboSellActive },
    signals: signals.sort((a, b) => b.points - a.points),
    breakdowns,
    summary,
    rsi14: r,
    distanceToTdstPct: cd.distancePct,
  };
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let idx = 0;
  const workers = new Array(Math.min(n, items.length)).fill(null).map(async () => {
    while (idx < items.length) {
      const cur = idx++;
      out[cur] = await fn(items[cur]);
    }
  });
  await Promise.all(workers);
  return out;
}

export async function scanTdSequential(
  symbols: string[],
  opts: {
    direction?: 'bull' | 'bear' | 'both';
    minScore?: number;
    phases?: string[];
    concurrency?: number;
  } = {}
): Promise<{
  results: TdResult[];
  scanned: number;
  skipped: number;
  ms: number;
  cached: boolean;
}> {
  const direction = opts.direction || 'both';
  const minScore = opts.minScore ?? 4;
  const phases = opts.phases && opts.phases.length ? opts.phases : null;
  const key = `${direction}|${minScore}|${phases ? phases.join(',') : ''}|${symbols.length}|${symbols
    .slice(0, 5)
    .join(',')}`;
  const t0 = Date.now();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.ts < CACHE_TTL_MS) {
    return { ...hit, cached: true };
  }

  const analyzed = await pool(symbols, opts.concurrency ?? 12, async (sym) => {
    try {
      const h = await getHistory(sym);
      if (!h || h.candles.length < 120) return null;
      return analyzeOne(sym, h.candles);
    } catch {
      return null;
    }
  });

  const all = analyzed.filter((x): x is TdResult => x !== null);
  const results = all
    .filter((r) => {
      if (phases && !phases.includes(r.phase)) return false;
      if (direction === 'bull' && r.direction !== 'bull') return false;
      if (direction === 'bear' && r.direction !== 'bear') return false;
      return r.score >= minScore;
    })
    .sort((a, b) => b.score - a.score);

  const out = {
    results,
    scanned: all.length,
    skipped: symbols.length - all.length,
    ms: Date.now() - t0,
    cached: false,
  };
  cache.set(key, { ts: Date.now(), ...out });
  return out;
}

// Saf analiz: dışarıdan verilen mumlardan TD Sequential sonucu üretir.
// Makro varlıklar (altın/gümüş/döviz) de aynı moturu kullanır.
export function analyzeTdCandles(symbol: string, candles: HistoryCandle[]): TdResult | null {
  if (candles.length < 120) return null;
  return analyzeOne(symbol, candles);
}

export async function getTdSequential(symbol: string): Promise<TdResult | null> {
  const h = await getHistory(symbol);
  if (!h || h.candles.length < 120) return null;
  return analyzeOne(symbol, h.candles);
}
