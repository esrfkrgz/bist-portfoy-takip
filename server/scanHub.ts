// Taramalar Merkezi — "Dönüş Taraması" ve "TD Sequential" taramalarını tek yerde
// birleştirir. Amacı: iki bağımsız metodolojinin AYNI hisse üzerinde ne dediğini
// karşılaştırmak. Tek başına gelen bir sinyal zayıftır; iki bağımsız yöntemin aynı
// yönde aynı sonuca varması (confluence) sinyali güçlendirir, çelişmesi ise
// uyarı işareti olarak okunmalıdır.
//
// NOT: iki tarama tamamen bağımsız indikatör setleri kullanır.
//   Dönüş Taraması  : RSI uyumsuzluğu, MACD, Supertrend, EMA+hacim, BOS, cross, Stoch
//   TD Sequential   : Price Flip, Setup 9, Countdown 13, Perfect/Permuted/Recycled/TDST
// Bu yüzden örtüşme (overlap) gerçek bir teyittir, aynı verinin iki kez sayılması değil.

import { getReversal, ReversalResult, scanReversals } from './reversalScan.js';
import { getTdSequential, TdResult, scanTdSequential } from './tdSequential.js';

export type CombinedVerdict =
  | 'GUVCLU_TEYIT'
  | 'TEYITLI'
  | 'ZAYIF_TEYIT'
  | 'TD_TEYIT_BEKLIYOR'
  | 'CELISKI'
  | 'TEK_TARAMA';

export interface CombinedRow {
  symbol: string;
  close: number;
  lastTime: number;
  verdict: CombinedVerdict;
  verdictLabel: string;
  verdictColor: 'emerald' | 'sky' | 'amber' | 'rose' | 'slate';
  agree: boolean;
  combinedScore: number;
  // ortak yön (çelişki yoksa yön, çelişkide baskın olan)
  direction: 'bull' | 'bear';
  consensus: number; // -100..+100 arası uzlaşı gücü
  headline: string;
  reasons: string[];
  reversal: {
    direction: 'bull' | 'bear';
    score: number;
    grade: string;
    bullScore: number;
    bearScore: number;
    signals: { key: string; label: string; detail: string; points: number }[];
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
    signals: { key: string; label: string; detail: string; points: number }[];
    breakdowns: { key: string; label: string; detail: string; fatal: boolean }[];
  } | null;
}

export interface CombinedSummary {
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

const DEAD_TD_PHASES = new Set(['YOK', 'BOZULDU', 'IPTAL']);

// DeMark dizisi = Setup 9 + Countdown 13. Setup tek başına sinyal sayılmaz,
// bu yüzden "aktif TD" için ikisinin de kurulmuş olması gerekir.
function tdIsActive(td: TdResult): boolean {
  if (DEAD_TD_PHASES.has(td.phase)) return false;
  return td.setup.completed && td.countdown.armed && td.countdown.count >= 1;
}

// Dönüş taraması bir DÖNÜŞ dedektörüdür. Skor düşükken (ZAYIF) yön bilgisi
// "henüz dönüş olmadı" demektir, "bu yöne gidiyor" değil — bu yüzden
// anlamlı bir görüş olarak saymıyoruz.
function revIsActive(rv: ReversalResult): boolean {
  return rv.score >= 3;
}
function revIsMeaningful(rv: ReversalResult): boolean {
  return rv.score >= 4;
}

const VERDICT_META: Record<CombinedVerdict, { label: string; color: CombinedRow['verdictColor'] }> = {
  GUVCLU_TEYIT: { label: 'Güçlü Te-yit', color: 'emerald' },
  TEYITLI: { label: 'Te-yitli', color: 'sky' },
  ZAYIF_TEYIT: { label: 'Zayıf Te-yit', color: 'slate' },
  TD_TEYIT_BEKLIYOR: { label: 'TD Te-yit Bekliyor', color: 'amber' },
  CELISKI: { label: 'Çelişki', color: 'rose' },
  TEK_TARAMA: { label: 'Tek Tarama', color: 'slate' },
};

function buildRow(symbol: string, rv: ReversalResult | null, td: TdResult | null): CombinedRow | null {
  const base = rv ?? td;
  if (!base) return null;
  const close = rv ? rv.close : (td as TdResult).close;
  const lastTime = rv ? rv.lastTime : (td as TdResult).lastTime;

  const revActive = rv ? revIsActive(rv) : false;
  const tdActive = td ? tdIsActive(td) : false;
  const both = revActive && tdActive;

  const reasons: string[] = [];
  let verdict: CombinedVerdict;
  let direction: 'bull' | 'bear';
  let combinedScore: number;
  let agree = false;
  let consensus: number;
  if (both && rv && td) {
    agree = rv.direction === td.direction;
    direction = agree ? rv.direction : td.direction;
    const rvWeight = rv.grade === 'GUCLU' ? 1.4 : rv.grade === 'ORTA' ? 1.0 : 0.6;
    const tdWeight = td.grade === 'GUCLU' ? 1.4 : td.grade === 'ORTA' ? 1.0 : 0.6;
    combinedScore = Math.round(rv.score * rvWeight + td.score * tdWeight);

    const dirWord = direction === 'bull' ? 'AL' : 'SAT';
    const revMeaningful = revIsMeaningful(rv);

    if (agree) {
      const bothStrong = rv.grade === 'GUCLU' && td.grade === 'GUCLU';
      const oneStrong = rv.grade === 'GUCLU' || td.grade === 'GUCLU';
      verdict = bothStrong ? 'GUVCLU_TEYIT' : oneStrong || rv.grade === 'ORTA' || td.grade === 'ORTA' ? 'TEYITLI' : 'ZAYIF_TEYIT';

      if (verdict === 'GUVCLU_TEYIT') {
        reasons.push(`Her iki bağımsız yöntem de ${dirWord} yönünde ve ikisi de "güçlü" kademede. Bu en yüksek kaliteli sinyaldir.`);
      } else if (verdict === 'TEYITLI') {
        reasons.push(`Her iki yöntem de ${dirWord} yönünde aynı sonuca varıyor.`);
      } else {
        reasons.push(`Her iki yöntem de ${dirWord} yönünde ama kademeler zayıf; temkinli yaklaş.`);
      }
      // Sinyalin niteliğini artıran TD kuralları
      if (td.setup.permuted) reasons.push('TD tarafında "permuted setup" var — DeMark’ın izin verdiği en güçlü setup tipi.');
      if (td.setup.perfect) reasons.push('TD setup’ı "perfect": bar 8/9, bar 6-7 ötesine uzandı.');
      if (td.countdown.qualified) reasons.push('Geri sayım 13 "qualify" koşulunu sağladı.');
      if (td.countdown.count >= 10) reasons.push(`Geri sayım ${td.countdown.count}/13 — tetik eşiğine çok yakın.`);
    } else if (!revMeaningful) {
      // TD bir yönü işaret ediyor, dönüş taraması henüz o yönde bir şey bulamıyor.
      // DeMark zaten trendin TÜKENME noktasında döndüğünü varsayar; teyit gecikmeli gelir.
      verdict = 'TD_TEYIT_BEKLIYOR';
      reasons.push(
        `TD Sequential ${dirWord} dizisini işaret ediyor (setup 9 tamam, geri sayım ${td.countdown.count}/13) ama dönüş taraması henüz aynı yönde teyit üretmedi.`
      );
      reasons.push(
        'Bu "çelişki" değil, sıralama farkıdır: TD tükenmeyi dönüşten ÖNCE görür, dönüş taraması dönüşü momentumla teyit eder.'
      );
      if (rv.score >= 3) {
        const topRev = [...rv.signals].sort((a, b) => b.points - a.points)[0];
        reasons.push(
          `Dönüş taramasındaki ${rv.direction === 'bull' ? 'AL' : 'SAT'} yönü sadece "${topRev?.label}" gibi zayıf bir gerekçeye dayanıyor (${rv.score} puan); bu bir teyit değil, sadece mevcut trend.`
        );
      }
      if (td.countdown.count >= 10) {
        reasons.push('Dönüş taraması bir sonraki taramada aynı yöne dönerse te-yit tamamlanır — en değerli senaryo budur.');
      }
    } else {
      // Dönüş taraması ANLAMLI ve ters yönde → gerçek çelişki
      verdict = 'CELISKI';
      reasons.push(
        `Gerçek çelişki: dönüş taraması ${rv.direction === 'bull' ? 'AL' : 'SAT'} yönünde anlamlı sinyal verirken (${rv.score} puan, ${rv.grade}) TD Sequential ${dirWord} diyor.`
      );
      reasons.push('Momentum TD dizisine karşı güçlü. TD mantığına göre bu, tükenme yerine trend devamı demektir.');
      const topRev = [...rv.signals].sort((a, b) => b.points - a.points)[0];
      if (topRev) reasons.push(`Dönüş taramasının ana argümanı: ${topRev.label} (+${topRev.points}).`);
      const fatalTd = td.breakdowns.find((b) => b.fatal);
      if (fatalTd) reasons.push(`TD tarafındaki zayıflık: ${fatalTd.label} — ${fatalTd.detail}`);
    }

    consensus = agree
      ? Math.round(Math.min(100, (Math.min(rv.score, 8) / 8) * 50 + (Math.min(td.score, 12) / 12) * 50))
      : verdict === 'TD_TEYIT_BEKLIYOR'
        ? -Math.round(Math.min(60, (rv.score / 10) * 60))
        : -Math.round(Math.min(100, 40 + (rv.score / 10) * 60));
  } else {
    verdict = 'TEK_TARAMA';
    direction = rv ? rv.direction : (td as TdResult).direction;
    combinedScore = rv ? rv.score : (td as TdResult).score;
    agree = true;
    consensus = 0;
    if (rv && !tdActive) reasons.push('Yalnızca Dönüş Taraması aktif sinyal veriyor; TD dizisi kurulmuş değil.');
    if (td && !revActive) reasons.push('Yalnızca TD Sequential aktif sinyal veriyor; momentum uyumsuzluğu yok.');
  }

  const dirWord = direction === 'bull' ? 'AL' : 'SAT';
  return {
    symbol,
    close,
    lastTime,
    verdict,
    verdictLabel: VERDICT_META[verdict].label,
    verdictColor: VERDICT_META[verdict].color,
    agree,
    combinedScore,
    direction,
    consensus,
    headline:
      verdict === 'GUVCLU_TEYIT'
        ? `İki yöntem de ${dirWord} — güçlü te-yit`
        : verdict === 'TEYITLI'
          ? `İki yöntem de ${dirWord} — te-yitli`
          : verdict === 'ZAYIF_TEYIT'
            ? `Aynı yön ama zayıf kademe`
            : verdict === 'TD_TEYIT_BEKLIYOR'
              ? `TD ${dirWord} diyor, dönüş taraması henüz teyit etmedi`
              : verdict === 'CELISKI'
                ? 'Momentum TD dizisine karşı — gerçek çelişki'
                : `Tek tarama: ${direction === 'bull' ? 'AL' : 'SAT'}`,
    reasons,
    reversal: rv
      ? {
          direction: rv.direction,
          score: rv.score,
          grade: rv.grade,
          bullScore: rv.bullScore,
          bearScore: rv.bearScore,
          signals: rv.signals,
        }
      : null,
    td: td
      ? {
          direction: td.direction,
          phase: td.phase,
          phaseLabel: td.phaseLabel,
          score: td.score,
          quality: td.quality,
          timing: td.timing,
          grade: td.grade,
          setupCount: td.setup.completed ? 9 : td.setup.count,
          perfect: td.setup.perfect || td.setup.perfectDeferred,
          permuted: td.setup.permuted,
          recycled: td.setup.recycled,
          countdownCount: td.countdown.count,
          qualified: td.countdown.qualified,
          tdstSupport: td.setup.tdstSupport,
          tdstResistance: td.setup.tdstResistance,
          signals: td.signals,
          breakdowns: td.breakdowns,
        }
      : null,
  };
}

interface HubCache {
  ts: number;
  rows: CombinedRow[];
  summary: CombinedSummary;
  revOnly: string[];
  tdOnly: string[];
}
const cache = new Map<string, HubCache>();
const CACHE_TTL_MS = 60 * 60 * 1000;

export async function runCombinedScan(
  symbols: string[],
  opts: { limit?: number; concurrency?: number } = {}
): Promise<{ rows: CombinedRow[]; summary: CombinedSummary; revOnly: string[]; tdOnly: string[] }> {
  const key = `${symbols.length}|${symbols.slice(0, 5).join(',')}`;
  const t0 = Date.now();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.ts < CACHE_TTL_MS) {
    return { rows: hit.rows, summary: { ...hit.summary, cached: true }, revOnly: hit.revOnly, tdOnly: hit.tdOnly };
  }

  // İki tarama aynı evren üzerinde paralel çalışır; getHistory önbelleği ikinciyi ucuzlatır
  const [rev, td] = await Promise.all([
    scanReversals(symbols, { direction: 'both', minScore: 1, concurrency: opts.concurrency ?? 12 }),
    scanTdSequential(symbols, { direction: 'both', minScore: 1, concurrency: opts.concurrency ?? 12 }),
  ]);

  const revMap = new Map<string, ReversalResult>();
  rev.results.forEach((r) => revMap.set(r.symbol, r));
  const tdMap = new Map<string, TdResult>();
  td.results.forEach((r) => tdMap.set(r.symbol, r));

  const rows: CombinedRow[] = [];
  for (const sym of symbols) {
    const rv = revMap.get(sym) ?? null;
    const t = tdMap.get(sym) ?? null;
    const rvOk = rv ? revIsActive(rv) : false;
    const tdOk = t ? tdIsActive(t) : false;
    if (!rvOk && !tdOk) continue;
    // Sadece AKTİZ sinyaller birleşik değerlendirmeye girer
    const row = buildRow(sym, rvOk ? rv : null, tdOk ? t : null);
    if (row) rows.push(row);
  }
  rows.sort((a, b) => b.combinedScore - a.combinedScore);

  const revActiveSet = new Set(rev.results.filter(revIsActive).map((r) => r.symbol));
  const tdActiveSet = new Set(td.results.filter(tdIsActive).map((r) => r.symbol));
  const revOnly = [...revActiveSet].filter((s) => !tdActiveSet.has(s));
  const tdOnly = [...tdActiveSet].filter((s) => !revActiveSet.has(s));

  const summary: CombinedSummary = {
    universe: symbols.length,
    reversalCount: revActiveSet.size,
    tdCount: tdActiveSet.size,
    commonCount: rows.filter((r) => r.reversal && r.td).length,
    strongCount: rows.filter((r) => r.verdict === 'GUVCLU_TEYIT').length,
    confirmedCount: rows.filter((r) => r.verdict === 'GUVCLU_TEYIT' || r.verdict === 'TEYITLI').length,
    conflictCount: rows.filter((r) => r.verdict === 'CELISKI').length,
    pendingCount: rows.filter((r) => r.verdict === 'TD_TEYIT_BEKLIYOR').length,
    reversalOnlyCount: revOnly.length,
    tdOnlyCount: tdOnly.length,
    ms: Date.now() - t0,
    cached: false,
  };

  const out = { rows, summary, revOnly, tdOnly };
  cache.set(key, { ts: Date.now(), ...out });
  return out;
}

// Tek hisse için iki taramanın ortak durumu (hisse detay sekmesi)
export async function getScanStatus(symbol: string): Promise<{
  symbol: string;
  combined: CombinedRow | null;
  reversal: ReversalResult | null;
  td: TdResult | null;
}> {
  const [rv, td] = await Promise.all([getReversal(symbol), getTdSequential(symbol)]);
  const combined = buildRow(symbol, rv, td);
  return { symbol, combined, reversal: rv, td };
}
