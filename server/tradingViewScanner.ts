const TV_SCAN_COLUMNS = [
  'name',
  'close',
  'change',
  'volume',
  'Value.Traded',
  'high',
  'low',
  'open',
  'price_52_week_high',
  'price_52_week_low',
  'market_cap_basic',
  'price_earnings_ttm',
  'price_book_ratio',
  'Recommend.All',
  'Recommend.Other',
  'Recommend.MA',
  'RSI',
  'description',
  'sector',
  'dividend_yield_recent',
  'price_book_fq',
  'total_revenue_ttm',
  'gross_profit_ttm',
  'oper_income_ttm',
  'net_income_ttm',
  'ebitda_ttm',
  'earnings_per_share_diluted_ttm',
  'revenue_per_share_ttm',
  'total_assets_fq',
  'total_liabilities_fq',
  'total_equity_fq',
  'total_debt_fq',
  'net_debt_fq',
  'current_ratio_fq',
  'quick_ratio_fq',
  'return_on_equity_fq',
  'enterprise_value_fq',
  'price_sales_current',
  'price_cash_flow_current',
  'price_free_cash_flow_current',
  'free_cash_flow_ttm',
  'beta_1_year',
  'float_shares_outstanding',
  'total_shares_outstanding_fundamental',
  'number_of_employees',
  'earnings_release_next_date',
  'earnings_release_date',
  'dividend_ex_date_recent',
  'total_revenue_fq',
  'net_income_fq',
  'ebitda_fq',
  'dividends_yield_current',
];

export async function fetchBistStocksFromTradingView() {
  const url = 'https://scanner.tradingview.com/turkey/scan';
  const payload = {
    filter: [],
    options: { lang: 'tr' },
    symbols: { query: { types: [] }, tickers: [] },
    columns: TV_SCAN_COLUMNS,
    sort: { sortBy: 'Value.Traded', sortOrder: 'desc' },
    range: [0, 800],
  };

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(`TradingView scanner responded with status: ${response.status}`);
  }

  const json = await response.json();
  const data = json.data || [];

  return data.map((item: any) => {
    const d = item.d || [];
    const symbol = item.s ? item.s.replace('BIST:', '') : d[0] || '';
    const num = (i: number): number | null => (typeof d[i] === 'number' ? d[i] : null);
    const close = num(1) ?? 0;

    const revenueTtm = num(21);
    const grossProfitTtm = num(22);
    const operatingIncomeTtm = num(23);
    const netIncomeTtm = num(24);
    const ebitdaTtm = num(25);
    const epsDilutedTtm = num(26);
    const totalAssetsFq = num(28);
    const totalLiabilitiesFq = num(29);
    const totalEquityFq = num(30);
    const enterpriseValueFq = num(36);
    const floatShares = num(42);
    const totalShares = num(43);
    const dividendYield = num(19) ?? num(51);

    const pct = (part: number | null, whole: number | null): number | null =>
      part !== null && whole !== null && whole !== 0 ? (part / whole) * 100 : null;

    return {
      symbol: symbol,
      ticker: symbol,
      fullSymbol: item.s || `BIST:${symbol}`,
      name: d[0] || symbol,
      close: close,
      change: typeof d[2] === 'number' ? d[2] : 0,
      volume: typeof d[3] === 'number' ? d[3] : 0,
      valueTraded: typeof d[4] === 'number' ? d[4] : 0,
      high: typeof d[5] === 'number' ? d[5] : 0,
      low: typeof d[6] === 'number' ? d[6] : 0,
      open: typeof d[7] === 'number' ? d[7] : 0,
      week52High: typeof d[8] === 'number' ? d[8] : 0,
      week52Low: typeof d[9] === 'number' ? d[9] : 0,
      marketCap: typeof d[10] === 'number' ? d[10] : 0,
      peRatio: typeof d[11] === 'number' ? d[11] : null,
      pbRatio:
        typeof d[20] === 'number'
          ? d[20]
          : typeof d[12] === 'number'
            ? d[12]
            : null,
      technicalRating: typeof d[13] === 'number' ? d[13] : 0,
      oscillatorRating: typeof d[14] === 'number' ? d[14] : 0,
      maRating: typeof d[15] === 'number' ? d[15] : 0,
      rsi: typeof d[16] === 'number' ? d[16] : null,
      description: d[17] || symbol,
      sector: d[18] || 'Diğer',
      dividendYield: dividendYield,
      revenueTtm: revenueTtm,
      grossProfitTtm: grossProfitTtm,
      operatingIncomeTtm: operatingIncomeTtm,
      netIncomeTtm: netIncomeTtm,
      ebitdaTtm: ebitdaTtm,
      epsDilutedTtm: epsDilutedTtm,
      revenuePerShareTtm: num(27),
      revenueFq: num(48),
      netIncomeFq: num(49),
      ebitdaFq: num(50),
      totalAssetsFq: totalAssetsFq,
      totalLiabilitiesFq: totalLiabilitiesFq,
      totalEquityFq: totalEquityFq,
      totalDebtFq: num(31),
      netDebtFq: num(32),
      currentRatioFq: num(33),
      quickRatioFq: num(34),
      roeFq: num(35),
      grossMarginTtm: pct(grossProfitTtm, revenueTtm),
      operatingMarginTtm: pct(operatingIncomeTtm, revenueTtm),
      netMarginTtm: pct(netIncomeTtm, revenueTtm),
      ebitdaMarginTtm: pct(ebitdaTtm, revenueTtm),
      roaTtm: pct(netIncomeTtm, totalAssetsFq),
      debtToEquityFq: totalLiabilitiesFq !== null && totalEquityFq ? totalLiabilitiesFq / totalEquityFq : null,
      enterpriseValueFq: enterpriseValueFq,
      evEbitda: enterpriseValueFq !== null && ebitdaTtm ? enterpriseValueFq / ebitdaTtm : null,
      evSales: enterpriseValueFq !== null && revenueTtm ? enterpriseValueFq / revenueTtm : null,
      priceSales: num(37),
      priceCashFlow: num(38),
      priceFreeCashFlow: num(39),
      freeCashFlowTtm: num(40),
      payoutRatio:
        dividendYield !== null && epsDilutedTtm
          ? ((dividendYield / 100) * close) / epsDilutedTtm * 100
          : null,
      beta1y: num(41),
      floatShares: floatShares,
      totalSharesOut: totalShares,
      freeFloatPct: pct(floatShares, totalShares),
      paidCapital: totalShares !== null ? totalShares * 1 : null,
      employees: num(44),
      nextEarningsDate: num(45),
      lastEarningsDate: num(46),
      lastDividendDate: num(47),
    };
  });
}
