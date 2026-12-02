import { Capacitor } from '@capacitor/core';
import { getEffectiveApiBase } from './config';
import { fetchBistStocksFromTradingView } from '../server/tradingViewScanner';
import { getEvaluatedEconomyNews, getEconomyNewsForStock } from '../server/economyNewsService';
import { scanNewsForStock } from '../server/stockNewsScanner';
import { getHistory } from '../server/marketHistory';
import { getStockAnalysis } from '../server/stockAnalysis';
import { scanReversals } from '../server/reversalScan';
import { scanTdSequential, getTdSequential } from '../server/tdSequential';
import { runCombinedScan, getScanStatus } from '../server/scanHub';
import { scanMacroAssets, MACRO_ASSETS, CATEGORY_LABEL } from '../server/macroAssets';
import {
  getAllFunds,
  getFundPrices,
  getMarifetliRates,
  getVadeliRates,
  compareFund,
  calcMarifetli,
} from '../server/tebFunds';

interface CachedStocks {
  timestamp: number;
  stocks: any[];
}

let stockCache: CachedStocks | null = null;
const CACHE_TTL_MS = 60 * 1000;

async function ensureStockCache(force = false): Promise<any[]> {
  const now = Date.now();
  if (!force && stockCache && now - stockCache.timestamp < CACHE_TTL_MS * 5) {
    return stockCache.stocks;
  }
  try {
    const stocks = await fetchBistStocksFromTradingView();
    stockCache = { timestamp: now, stocks };
    return stocks;
  } catch (err) {
    if (stockCache) return stockCache.stocks;
    throw err;
  }
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function enrichWithStockMap(rows: any[], stocks: any[]) {
  const map: Record<string, any> = {};
  for (const s of stocks) map[s.symbol] = s;
  return rows.map((r) => {
    const s = map[r.symbol] || {};
    return {
      ...r,
      change: s.change ?? null,
      sector: s.sector ?? null,
      valueTraded: s.valueTraded ?? null,
      peRatio: s.peRatio ?? null,
      pbRatio: s.pbRatio ?? null,
    };
  });
}

async function parseBody(init?: RequestInit): Promise<any> {
  if (!init?.body) return {};
  if (typeof init.body === 'string') {
    try {
      return JSON.parse(init.body);
    } catch {
      return {};
    }
  }
  return {};
}

async function handleLocalApiRequest(
  pathname: string,
  query: URLSearchParams,
  init?: RequestInit
): Promise<Response> {
  try {
    if (pathname === '/api/health') {
      return jsonResponse({
        app: 'bist-portfoy',
        mode: 'on-device',
        status: 'ok',
        time: new Date().toISOString(),
      });
    }

    if (pathname === '/api/stocks') {
      const forceRefresh = query.get('refresh') === 'true';
      const now = Date.now();
      if (!forceRefresh && stockCache && now - stockCache.timestamp < CACHE_TTL_MS) {
        return jsonResponse({
          success: true,
          cached: true,
          lastUpdated: new Date(stockCache.timestamp).toISOString(),
          count: stockCache.stocks.length,
          data: stockCache.stocks,
        });
      }
      try {
        const stocks = await fetchBistStocksFromTradingView();
        stockCache = { timestamp: now, stocks };
        return jsonResponse({
          success: true,
          cached: false,
          lastUpdated: new Date(now).toISOString(),
          count: stocks.length,
          data: stocks,
        });
      } catch (err: any) {
        if (stockCache) {
          return jsonResponse({
            success: true,
            cached: true,
            stale: true,
            lastUpdated: new Date(stockCache.timestamp).toISOString(),
            count: stockCache.stocks.length,
            data: stockCache.stocks,
            warning: 'TradingView canlı verisi alınamadı, önbellek kullanılıyor.',
          });
        }
        return jsonResponse({ success: false, error: err?.message || 'TradingView verisi çekilemedi' }, 500);
      }
    }

    if (pathname.startsWith('/api/stocks/')) {
      const target = decodeURIComponent(pathname.slice('/api/stocks/'.length)).toUpperCase();
      const stocks = await ensureStockCache();
      const stock = stocks.find((s: any) => s.symbol === target);
      if (!stock) return jsonResponse({ success: false, error: 'Hisse bulunamadı: ' + target }, 404);
      return jsonResponse({ success: true, data: stock });
    }

    if (pathname === '/api/economy-news') {
      const refresh = query.get('refresh') === 'true';
      const symbol = query.get('symbol') || undefined;
      const items = symbol ? await getEconomyNewsForStock(symbol) : await getEvaluatedEconomyNews(refresh);
      return jsonResponse({ success: true, lastUpdated: new Date().toISOString(), count: items.length, items });
    }

    if (pathname === '/api/stock-news-scan') {
      const symbol = query.get('symbol') || '';
      const company = query.get('company') || undefined;
      const range = query.get('range') || '30d';
      if (!symbol) return jsonResponse({ success: false, error: 'Symbol parameter is required' }, 400);
      const items = await scanNewsForStock(symbol, company, range);
      return jsonResponse({ success: true, symbol: symbol.toUpperCase(), count: items.length, items });
    }

    if (pathname.startsWith('/api/history/')) {
      const symbol = decodeURIComponent(pathname.slice('/api/history/'.length)).toUpperCase();
      if (!/^[A-ZÇĞİÖŞÜ0-9]{1,8}$/.test(symbol)) {
        return jsonResponse({ success: false, error: 'Geçersiz sembol: ' + symbol }, 400);
      }
      const data = await getHistory(symbol);
      if (!data) return jsonResponse({ success: false, error: 'Geçmiş veri bulunamadı: ' + symbol }, 404);
      return jsonResponse({ success: true, data });
    }

    if (pathname.startsWith('/api/analysis/')) {
      const target = decodeURIComponent(pathname.slice('/api/analysis/'.length)).toUpperCase();
      const refresh = query.get('refresh') === 'true';
      const stocks = await ensureStockCache(refresh);
      const stock = stocks.find((s: any) => s.symbol === target);
      if (!stock) return jsonResponse({ success: false, error: 'Hisse bulunamadı: ' + target }, 404);
      const report = await getStockAnalysis(stock);
      return jsonResponse({ success: true, data: report });
    }

    if (pathname === '/api/reversals') {
      const dq = query.get('direction');
      const direction: 'bull' | 'bear' | 'both' = dq === 'bull' || dq === 'bear' ? dq : 'both';
      const limit = Math.max(10, Math.min(649, Number(query.get('limit')) || 200));
      const minScore = Math.max(1, Math.min(12, Number(query.get('minScore')) || 3));
      const stocks = await ensureStockCache();
      const universe = stocks.slice(0, limit).map((s: any) => s.symbol);
      const scan = await scanReversals(universe, { direction, minScore });
      return jsonResponse({
        success: true,
        direction,
        minScore,
        universe: universe.length,
        ...scan,
        results: enrichWithStockMap(scan.results, stocks),
      });
    }

    if (pathname === '/api/td-sequential') {
      const dq = query.get('direction');
      const direction: 'bull' | 'bear' | 'both' = dq === 'bull' || dq === 'bear' ? dq : 'both';
      const limit = Math.max(10, Math.min(649, Number(query.get('limit')) || 200));
      const minScore = Math.max(1, Math.min(30, Number(query.get('minScore')) || 4));
      const phases = (query.get('phases') || '').split(',').map((x) => x.trim()).filter(Boolean);
      const stocks = await ensureStockCache();
      const universe = stocks.slice(0, limit).map((s: any) => s.symbol);
      const scan = await scanTdSequential(universe, { direction, minScore, phases });
      return jsonResponse({
        success: true,
        direction,
        minScore,
        phases,
        universe: universe.length,
        ...scan,
        results: enrichWithStockMap(scan.results, stocks),
      });
    }

    if (pathname.startsWith('/api/td-sequential/')) {
      const symbol = decodeURIComponent(pathname.slice('/api/td-sequential/'.length)).toUpperCase();
      const result = await getTdSequential(symbol);
      if (!result) return jsonResponse({ success: false, error: 'Yeterli veri yok' }, 404);
      return jsonResponse({ success: true, data: result });
    }

    if (pathname === '/api/scan-hub') {
      const limit = Math.max(10, Math.min(649, Number(query.get('limit')) || 649));
      const minScore = Math.max(0, Math.min(40, Number(query.get('minScore')) || 0));
      const stocks = await ensureStockCache();
      const universe = stocks.slice(0, limit).map((s: any) => s.symbol);
      const hub = await runCombinedScan(universe);
      const rows = enrichWithStockMap(
        hub.rows.filter((r) => r.combinedScore >= minScore),
        stocks
      );
      return jsonResponse({
        success: true,
        limit,
        minScore,
        rows,
        summary: hub.summary,
        revOnly: hub.revOnly.slice(0, 60),
        tdOnly: hub.tdOnly.slice(0, 60),
      });
    }

    if (pathname.startsWith('/api/scan-status/')) {
      const symbol = decodeURIComponent(pathname.slice('/api/scan-status/'.length)).toUpperCase();
      const status = await getScanStatus(symbol);
      return jsonResponse({ success: true, ...status });
    }

    if (pathname === '/api/macro-assets') {
      const keys = (query.get('keys') || '')
        .split(',')
        .map((x) => x.trim().toUpperCase())
        .filter(Boolean);
      const scan = await scanMacroAssets(keys.length ? keys : undefined);
      return jsonResponse({
        success: true,
        catalog: MACRO_ASSETS.map((a) => ({
          key: a.key,
          yahoo: a.yahoo,
          name: a.name,
          short: a.short,
          category: a.category,
          unit: a.unit,
          decimals: a.decimals,
        })),
        categoryLabels: CATEGORY_LABEL,
        rows: scan.rows,
        ms: scan.ms,
        cached: scan.cached,
      });
    }

    if (pathname === '/api/teb/funds') {
      const force = query.get('refresh') === '1';
      const funds = await getAllFunds(force);
      return jsonResponse({ success: true, count: funds.length, funds });
    }

    if (pathname === '/api/teb/fund-prices') {
      const body = await parseBody(init);
      const force = query.get('refresh') === '1';
      const funds: string[] = Array.isArray(body?.funds) ? body.funds : [];
      const beginDate = String(body?.beginDate || '');
      const endDate = String(body?.endDate || '');
      if (!funds.length || !beginDate || !endDate) {
        return jsonResponse({ success: false, error: 'funds, beginDate, endDate gerekli' }, 400);
      }
      const series = await getFundPrices(funds, beginDate, endDate, force);
      return jsonResponse({ success: true, series });
    }

    if (pathname === '/api/teb/marifetli') {
      const force = query.get('refresh') === '1';
      const tiers = await getMarifetliRates(force);
      return jsonResponse({ success: true, count: tiers.length, tiers });
    }

    if (pathname === '/api/teb/vadeli') {
      const force = query.get('refresh') === '1';
      const tiers = await getVadeliRates(force);
      return jsonResponse({ success: true, count: tiers.length, tiers });
    }

    if (pathname === '/api/teb/compare') {
      const body = await parseBody(init);
      const force = query.get('refresh') === '1';
      const fundCode = String(body?.fundCode || '');
      const fundName = String(body?.fundName || fundCode);
      const amount = Number(body?.amount);
      const days = Number(body?.days);
      const stopajOrani = Number(body?.stopajOrani) || 15;
      if (!fundCode || !isFinite(amount) || amount <= 0 || !isFinite(days) || days <= 0) {
        return jsonResponse({ success: false, error: 'fundCode, amount, days gerekli' }, 400);
      }
      const result = await compareFund(fundCode, fundName, amount, days, stopajOrani, force);
      return jsonResponse({ success: true, ...result });
    }

    if (pathname === '/api/teb/marifetli-calc') {
      const body = await parseBody(init);
      const anapara = Number(body?.anapara);
      const yillikOran = Number(body?.yillikOran);
      const vadesizBakiye = Number(body?.vadesizBakiye) || 0;
      const gunSayisi = Number(body?.gunSayisi);
      const stopajOrani = Number(body?.stopajOrani) || 15;
      if (!isFinite(anapara) || anapara <= 0 || !isFinite(yillikOran) || !isFinite(gunSayisi) || gunSayisi <= 0) {
        return jsonResponse({ success: false, error: 'anapara, yillikOran, gunSayisi gerekli' }, 400);
      }
      const r = calcMarifetli(anapara, yillikOran, vadesizBakiye, gunSayisi, stopajOrani);
      return jsonResponse({ success: true, ...r });
    }

    if (pathname === '/api/watch-performance') {
      const body = await parseBody(init);
      const items = Array.isArray(body?.items) ? body.items : [];
      const results = await Promise.all(
        items.slice(0, 100).map(async (it: any) => {
          const symbol = String(it?.symbol || '').toUpperCase();
          const addedAt = Number(it?.addedAt || 0);
          if (!symbol || !addedAt) return { symbol, entryPrice: null, entryDate: null, currentPrice: null, pct: null };
          try {
            const h = await getHistory(symbol);
            if (!h || !h.candles.length) {
              return { symbol, entryPrice: null, entryDate: null, currentPrice: null, pct: null };
            }
            const addedSec = Math.floor(addedAt / 1000);
            let entry = h.candles[0];
            for (const c of h.candles) {
              if (c.t <= addedSec) entry = c;
              else break;
            }
            const current = h.lastClose;
            const pct = entry.c ? ((current - entry.c) / entry.c) * 100 : null;
            return { symbol, entryPrice: entry.c, entryDate: entry.t * 1000, currentPrice: current, pct };
          } catch {
            return { symbol, entryPrice: null, entryDate: null, currentPrice: null, pct: null };
          }
        })
      );
      return jsonResponse({ success: true, data: results });
    }

    if (pathname === '/api/news') {
      const symbol = query.get('symbol') || '';
      const url = symbol
        ? `https://news-headlines.tradingview.com/v2/headlines?symbol=BIST:${encodeURIComponent(symbol.toUpperCase())}&client=web&lang=tr`
        : 'https://news-headlines.tradingview.com/v2/headlines?category=stock&client=web&lang=tr';
      try {
        const res = await fetch(url);
        if (!res.ok) {
          const fb = await fetch('https://news-headlines.tradingview.com/v2/headlines?category=stock&client=web&lang=tr');
          const fj = await fb.json();
          return jsonResponse({ success: true, items: fj.items || [] });
        }
        const json = await res.json();
        return jsonResponse({ success: true, items: json.items || [] });
      } catch {
        return jsonResponse({ success: true, items: [] });
      }
    }

    return jsonResponse({ success: false, error: `Bilinmeyen endpoint: ${pathname}` }, 404);
  } catch (err: any) {
    console.error('[localApi] error:', pathname, err);
    return jsonResponse({ success: false, error: err?.message || 'Yerel API hatası' }, 500);
  }
}

export function shouldUseOnDeviceApi(): boolean {
  // Eğer kullanıcı özel bir sunucu adresi girmişse yerel motor yerine onu kullan
  if (getEffectiveApiBase()) return false;
  // Capacitor Android/iOS native ortamında doğrudan cihaz içi motor çalışır
  return Capacitor.isNativePlatform();
}

export function installLocalApiInterceptor(): void {
  const originalFetch = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

    if (shouldUseOnDeviceApi()) {
      try {
        const parsed = new URL(rawUrl, window.location.origin);
        if (parsed.origin === window.location.origin && parsed.pathname.startsWith('/api/')) {
          return await handleLocalApiRequest(parsed.pathname, parsed.searchParams, init);
        }
      } catch {
        // URL parse edilemezse normal fetch'e devam et
      }
    }

    return originalFetch(input, init);
  };
}
