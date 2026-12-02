import 'dotenv/config';
import express from 'express';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { getEvaluatedEconomyNews, getEconomyNewsForStock } from './server/economyNewsService.js';
import { scanNewsForStock } from './server/stockNewsScanner.js';
import { fetchBistStocksFromTradingView } from './server/tradingViewScanner.js';
import { getHistory } from './server/marketHistory.js';
import { getStockAnalysis } from './server/stockAnalysis.js';
import { scanReversals } from './server/reversalScan.js';
import { scanTdSequential, getTdSequential } from './server/tdSequential.js';
import { runCombinedScan, getScanStatus } from './server/scanHub.js';
import { scanMacroAssets, MACRO_ASSETS, CATEGORY_LABEL } from './server/macroAssets.js';
import {
  getAllFunds,
  getFundPrices,
  getMarifetliRates,
  getVadeliRates,
  compareFund,
  calcMarifetli,
  calcVadeli,
} from './server/tebFunds.js';

const __filename = typeof import.meta !== 'undefined' && import.meta.url
  ? fileURLToPath(import.meta.url)
  : (process.argv[1] ? path.resolve(process.argv[1]) : '');
const __dirname = path.dirname(__filename || process.cwd());

const app = express();
const PORT = Number(process.env.PORT) || 3888;

app.use(express.json());

// CORS: Mobil uygulama (Capacitor WebView) ve yerel ag/harici istemciler icin
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  } else {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});

// In-memory cache for BIST stock scan data
interface CachedData {
  timestamp: number;
  stocks: any[];
}

let stockCache: CachedData | null = null;
const CACHE_TTL_MS = 60 * 1000; // 1 minute cache

// API Routes
app.get('/api/health', (req, res) => {
  res.json({ app: 'bist-portfoy', status: 'ok', time: new Date().toISOString() });
});

// Get all BIST stocks with TradingView data
app.get('/api/stocks', async (req, res) => {
  const forceRefresh = req.query.refresh === 'true';
  const now = Date.now();

  if (!forceRefresh && stockCache && now - stockCache.timestamp < CACHE_TTL_MS) {
    return res.json({
      success: true,
      cached: true,
      lastUpdated: new Date(stockCache.timestamp).toISOString(),
      count: stockCache.stocks.length,
      data: stockCache.stocks,
    });
  }

  try {
    const stocks = await fetchBistStocksFromTradingView();
    stockCache = {
      timestamp: now,
      stocks: stocks,
    };

    return res.json({
      success: true,
      cached: false,
      lastUpdated: new Date(now).toISOString(),
      count: stocks.length,
      data: stocks,
    });
  } catch (error: any) {
    console.error('Error fetching TradingView data:', error);
    if (stockCache) {
      return res.json({
        success: true,
        cached: true,
        stale: true,
        lastUpdated: new Date(stockCache.timestamp).toISOString(),
        count: stockCache.stocks.length,
        data: stockCache.stocks,
        warning: 'TradingView canlı verisi alınamadı, önbellek kullanılıyor.',
      });
    }

    return res.status(500).json({
      success: false,
      error: 'TradingView verisi çekilemedi',
      details: error.message,
    });
  }
});

// Single stock info
app.get('/api/stocks/:symbol', async (req, res) => {
  const target = req.params.symbol.toUpperCase();
  if (!stockCache || Date.now() - stockCache.timestamp >= CACHE_TTL_MS * 5) {
    try {
      const stocks = await fetchBistStocksFromTradingView();
      stockCache = {
        timestamp: Date.now(),
        stocks: stocks,
      };
    } catch (err) {
      // Continue to check existing cache if any
    }
  }

  const stock = stockCache?.stocks.find((s: any) => s.symbol === target);
  if (stock) {
    return res.json({ success: true, data: stock });
  }

  return res.status(404).json({ success: false, error: 'Hisse bulunamadı: ' + target });
});

// BIST & Turkish Economy News evaluated with Market Impact (Sectors & Stocks)
app.get('/api/economy-news', async (req, res) => {
  try {
    const refresh = req.query.refresh === 'true';
    const symbol = req.query.symbol as string | undefined;

    let items;
    if (symbol) {
      items = await getEconomyNewsForStock(symbol);
    } else {
      items = await getEvaluatedEconomyNews(refresh);
    }

    res.json({
      success: true,
      lastUpdated: new Date().toISOString(),
      count: items.length,
      items,
    });
  } catch (err: any) {
    console.error('Error in /api/economy-news:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Deep Web & Financial Media Scanner for specific BIST stock
app.get('/api/stock-news-scan', async (req, res) => {
  try {
    const symbol = req.query.symbol as string;
    const company = req.query.company as string | undefined;
    const range = (req.query.range as string) || '30d';

    if (!symbol) {
      return res.status(400).json({ success: false, error: 'Symbol parameter is required' });
    }

    const items = await scanNewsForStock(symbol, company, range);
    res.json({
      success: true,
      symbol: symbol.toUpperCase(),
      count: items.length,
      items,
    });
  } catch (err: any) {
    console.error('Error in /api/stock-news-scan:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Fiyat geçmişi + teknik indikatörler + XU100 kıyas (Yahoo Finance, ücretsiz)
app.get('/api/history/:symbol', async (req, res) => {
  try {
    const symbol = req.params.symbol.toUpperCase();
    if (!/^[A-ZÇĞİÖŞÜ0-9]{1,8}$/.test(symbol)) {
      return res.status(400).json({ success: false, error: 'Geçersiz sembol: ' + symbol });
    }
    const data = await getHistory(symbol);
    if (!data) {
      return res.status(404).json({ success: false, error: 'Geçmiş veri bulunamadı: ' + symbol });
    }
    res.json({ success: true, data });
  } catch (err: any) {
    console.error('Error in /api/history:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// AI Hisse Analizi: tüm veriler + haberlerle bütüncül rapor (yön, hedefler, riskler)
app.get('/api/analysis/:symbol', async (req, res) => {
  try {
    const target = req.params.symbol.toUpperCase();
    const refresh = req.query.refresh === 'true';
    if (!stockCache || Date.now() - stockCache.timestamp >= CACHE_TTL_MS * 5 || refresh) {
      try {
        const stocks = await fetchBistStocksFromTradingView();
        stockCache = { timestamp: Date.now(), stocks };
      } catch {
        /* mevcut önbellekle devam */
      }
    }
    const stock = stockCache?.stocks.find((s: any) => s.symbol === target);
    if (!stock) {
      return res.status(404).json({ success: false, error: 'Hisse bulunamadı: ' + target });
    }
    const report = await getStockAnalysis(stock);
    res.json({ success: true, data: report });
  } catch (err: any) {
    console.error('Error in /api/analysis:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Trend-dönüş taraması: RSI uyumsuzluğu + MACD + Supertrend + EMA + hacim + yapı kırılımı
// ?direction=bull|bear|both &limit=N (likiditeye göre ilk N) &minScore=N
app.get('/api/reversals', async (req, res) => {
  try {
    const direction = (req.query.direction as string) === 'bull' || (req.query.direction as string) === 'bear'
      ? (req.query.direction as 'bull' | 'bear')
      : 'both';
    const limit = Math.max(10, Math.min(649, Number(req.query.limit) || 200));
    const minScore = Math.max(1, Math.min(12, Number(req.query.minScore) || 3));

    if (!stockCache || Date.now() - stockCache.timestamp >= CACHE_TTL_MS * 5) {
      try {
        const stocks = await fetchBistStocksFromTradingView();
        stockCache = { timestamp: Date.now(), stocks };
      } catch {
        /* mevcut önbellekle devam */
      }
    }
    if (!stockCache) return res.status(500).json({ success: false, error: 'Hisse verisi yok' });

    const universe = stockCache.stocks.slice(0, limit).map((s: any) => s.symbol);
    const scan = await scanReversals(universe, { direction, minScore });
    const map: Record<string, any> = {};
    stockCache.stocks.forEach((s: any) => {
      map[s.symbol] = s;
    });
    const enriched = scan.results.map((r) => {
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
    res.json({ success: true, direction, minScore, universe: universe.length, ...scan, results: enriched });
  } catch (err: any) {
    console.error('Error in /api/reversals:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// TD Sequential (DeMark) taraması: Price Flip → Setup 9 → Countdown 13.
// ?direction=bull|bear|both &limit=N (likiditeye göre ilk N) &minScore=N &phases=a,b
app.get('/api/td-sequential', async (req, res) => {
  try {
    const dq = req.query.direction as string;
    const direction = dq === 'bull' || dq === 'bear' ? dq : 'both';
    const limit = Math.max(10, Math.min(649, Number(req.query.limit) || 200));
    const minScore = Math.max(1, Math.min(30, Number(req.query.minScore) ?? 4));
    const phases = String(req.query.phases || '')
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);

    if (!stockCache || Date.now() - stockCache.timestamp >= CACHE_TTL_MS * 5) {
      try {
        const stocks = await fetchBistStocksFromTradingView();
        stockCache = { timestamp: Date.now(), stocks };
      } catch {
        /* mevcut önbellekle devam */
      }
    }
    if (!stockCache) return res.status(500).json({ success: false, error: 'Hisse verisi yok' });

    const universe = stockCache.stocks.slice(0, limit).map((s: any) => s.symbol);
    const scan = await scanTdSequential(universe, { direction, minScore, phases });
    const map: Record<string, any> = {};
    stockCache.stocks.forEach((s: any) => {
      map[s.symbol] = s;
    });
    const enriched = scan.results.map((r) => {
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
    res.json({ success: true, direction, minScore, phases, universe: universe.length, ...scan, results: enriched });
  } catch (err: any) {
    console.error('Error in /api/td-sequential:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Tek hisse TD Sequential durumu (hisse detay sekmesi için)
app.get('/api/td-sequential/:symbol', async (req, res) => {
  try {
    const symbol = String(req.params.symbol || '').toUpperCase();
    if (!symbol) return res.status(400).json({ success: false, error: 'Sembol gerekli' });
    const result = await getTdSequential(symbol);
    if (!result) return res.status(404).json({ success: false, error: 'Yeterli veri yok' });
    res.json({ success: true, data: result });
  } catch (err: any) {
    console.error('Error in /api/td-sequential/:symbol:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Taramalar Merkezi: Dönüş Taraması + TD Sequential birlikte, ortak hisseler
// te-yit/çelişki analiziyle. ?limit=N (likiditeye göre ilk N)
app.get('/api/scan-hub', async (req, res) => {
  try {
    const limit = Math.max(10, Math.min(649, Number(req.query.limit) || 649));
    const minScore = Math.max(0, Math.min(40, Number(req.query.minScore) || 0));

    if (!stockCache || Date.now() - stockCache.timestamp >= CACHE_TTL_MS * 5) {
      try {
        const stocks = await fetchBistStocksFromTradingView();
        stockCache = { timestamp: Date.now(), stocks };
      } catch {
        /* mevcut önbellekle devam */
      }
    }
    if (!stockCache) return res.status(500).json({ success: false, error: 'Hisse verisi yok' });

    const universe = stockCache.stocks.slice(0, limit).map((s: any) => s.symbol);
    const hub = await runCombinedScan(universe);
    const map: Record<string, any> = {};
    stockCache.stocks.forEach((s: any) => {
      map[s.symbol] = s;
    });

    const rows = hub.rows
      .filter((r) => r.combinedScore >= minScore)
      .map((r) => {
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

    // Sadece tek taramada çıkanlar (özet için, detay tabloda gerekmiyor)
    const revOnly = hub.revOnly.slice(0, 60);
    const tdOnly = hub.tdOnly.slice(0, 60);

    res.json({ success: true, limit, minScore, rows, summary: hub.summary, revOnly, tdOnly });
  } catch (err: any) {
    console.error('Error in /api/scan-hub:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Tek hisse için iki taramanın ortak durumu
app.get('/api/scan-status/:symbol', async (req, res) => {
  try {
    const symbol = String(req.params.symbol || '').toUpperCase();
    if (!symbol) return res.status(400).json({ success: false, error: 'Sembol gerekli' });
    const status = await getScanStatus(symbol);
    res.json({ success: true, ...status });
  } catch (err: any) {
    console.error('Error in /api/scan-status/:symbol:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Makro varlıklar (altın, gümüş, döviz, emtia, kripto) — aynı iki tarama motoru
// ?keys=XAUUSD,XAGUSD (boş = hepsi)
app.get('/api/macro-assets', async (req, res) => {
  try {
    const keys = String(req.query.keys || '')
      .split(',')
      .map((x) => x.trim().toUpperCase())
      .filter(Boolean);
    const scan = await scanMacroAssets(keys.length ? keys : undefined);
    res.json({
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
  } catch (err: any) {
    console.error('Error in /api/macro-assets:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ---------- TEB Fon & Faiz API proxy'leri ----------
// Tüm TEB/CEPTETEB istekleri sunucu tarafında yapılır (CORS/WAF engeli).
// ?refresh=1 → 10 dk'lık önbelleği atla.

app.get('/api/teb/funds', async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    const funds = await getAllFunds(force);
    res.json({ success: true, count: funds.length, funds });
  } catch (err: any) {
    console.error('Error in /api/teb/funds:', err);
    res.status(502).json({ success: false, error: err.message || 'TEB fon listesi alınamadı' });
  }
});

app.post('/api/teb/fund-prices', async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    const funds: string[] = Array.isArray(req.body?.funds) ? req.body.funds : [];
    const beginDate = String(req.body?.beginDate || '');
    const endDate = String(req.body?.endDate || '');
    if (!funds.length || !beginDate || !endDate) {
      return res.status(400).json({ success: false, error: 'funds, beginDate, endDate gerekli' });
    }
    const series = await getFundPrices(funds, beginDate, endDate, force);
    res.json({ success: true, series });
  } catch (err: any) {
    console.error('Error in /api/teb/fund-prices:', err);
    res.status(502).json({ success: false, error: err.message || 'Fon fiyatları alınamadı' });
  }
});

app.get('/api/teb/marifetli', async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    const tiers = await getMarifetliRates(force);
    res.json({ success: true, count: tiers.length, tiers });
  } catch (err: any) {
    console.error('Error in /api/teb/marifetli:', err);
    res.status(502).json({ success: false, error: err.message || 'Marifetli faiz oranları alınamadı' });
  }
});

app.get('/api/teb/vadeli', async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    const tiers = await getVadeliRates(force);
    res.json({ success: true, count: tiers.length, tiers });
  } catch (err: any) {
    console.error('Error in /api/teb/vadeli:', err);
    res.status(502).json({ success: false, error: err.message || 'Vadeli faiz oranları alınamadı' });
  }
});

// Tek seferde fon vs Marifetli vs Vadeli karşılaştırması
app.post('/api/teb/compare', async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    const fundCode = String(req.body?.fundCode || '');
    const fundName = String(req.body?.fundName || fundCode);
    const amount = Number(req.body?.amount);
    const days = Number(req.body?.days);
    const stopajOrani = Number(req.body?.stopajOrani) || 15;
    if (!fundCode || !isFinite(amount) || amount <= 0 || !isFinite(days) || days <= 0) {
      return res.status(400).json({ success: false, error: 'fundCode, amount, days gerekli' });
    }
    const result = await compareFund(fundCode, fundName, amount, days, stopajOrani, force);
    res.json({ success: true, ...result });
  } catch (err: any) {
    console.error('Error in /api/teb/compare:', err);
    res.status(502).json({ success: false, error: err.message || 'Karşılaştırma yapılamadı' });
  }
});

// Marifetli hesap makinesi (tek başına)
app.post('/api/teb/marifetli-calc', async (req, res) => {
  try {
    const anapara = Number(req.body?.anapara);
    const yillikOran = Number(req.body?.yillikOran);
    const vadesizBakiye = Number(req.body?.vadesizBakiye) || 0;
    const gunSayisi = Number(req.body?.gunSayisi);
    const stopajOrani = Number(req.body?.stopajOrani) || 15;
    if (!isFinite(anapara) || anapara <= 0 || !isFinite(yillikOran) || !isFinite(gunSayisi) || gunSayisi <= 0) {
      return res.status(400).json({ success: false, error: 'anapara, yillikOran, gunSayisi gerekli' });
    }
    const r = calcMarifetli(anapara, yillikOran, vadesizBakiye, gunSayisi, stopajOrani);
    res.json({ success: true, ...r });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// İzleme performansı: her hissenin eklenme tarihindeki fiyata göre getirisi.
// Eklenme fiyatı = eklenme anından önceki son kapanış (Yahoo geçmişi, önbellekli).
app.post('/api/watch-performance', async (req, res) => {
  try {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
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
          return {
            symbol,
            entryPrice: entry.c,
            entryDate: entry.t * 1000,
            currentPrice: current,
            pct,
          };
        } catch {
          return { symbol, entryPrice: null, entryDate: null, currentPrice: null, pct: null };
        }
      })
    );
    res.json({ success: true, data: results });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// TradingView News for BIST
app.get('/api/news', async (req, res) => {
  try {
    const symbol = req.query.symbol as string;
    let url = 'https://news-headlines.tradingview.com/v2/headlines?category=stock&client=web&lang=tr';
    if (symbol) {
      url = `https://news-headlines.tradingview.com/v2/headlines?symbol=BIST:${encodeURIComponent(symbol.toUpperCase())}&client=web&lang=tr`;
    }

    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      },
    });

    if (!response.ok) {
      // Fallback to Turkish general news
      const fallbackRes = await fetch('https://news-headlines.tradingview.com/v2/headlines?category=stock&client=web&lang=tr');
      const json = await fallbackRes.json();
      return res.json({ success: true, items: json.items || [] });
    }

    const json = await response.json();
    res.json({ success: true, items: json.items || [] });
  } catch (err: any) {
    console.error('Error fetching news:', err);
    res.json({ success: true, items: [] });
  }
});

// Vite middleware & SPA setup
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production' || __dirname.includes('dist');
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
    const nets = os.networkInterfaces();
    for (const name of Object.keys(nets)) {
      for (const net of nets[name] || []) {
        if (net.family === 'IPv4' && !net.internal) {
          console.log(`Mobile / LAN access: http://${net.address}:${PORT}`);
        }
      }
    }
  });
}

startServer();
