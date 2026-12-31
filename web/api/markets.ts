/**
 * Vercel Serverless Function: /api/markets
 * Fetches real delayed quotes for India/US indices, Commodities, and Crypto server-side
 * (avoids browser CORS issues and never fabricates prices).
 */

interface MinimalReq {
  method?: string;
}

interface MinimalRes {
  status: (code: number) => MinimalRes;
  json: (data: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

const SYMBOLS: Array<{ symbol: string; name: string; group: string; currency: string }> = [
  { symbol: '^NSEI', name: 'NIFTY 50', group: 'India', currency: 'INR' },
  { symbol: '^BSESN', name: 'SENSEX', group: 'India', currency: 'INR' },
  { symbol: '^NSEBANK', name: 'BANK NIFTY', group: 'India', currency: 'INR' },
  { symbol: '^GSPC', name: 'S&P 500', group: 'US', currency: 'USD' },
  { symbol: '^IXIC', name: 'NASDAQ', group: 'US', currency: 'USD' },
  { symbol: '^DJI', name: 'Dow Jones', group: 'US', currency: 'USD' },
  { symbol: 'GC=F', name: 'Gold', group: 'Commodities', currency: 'USD' },
  { symbol: 'SI=F', name: 'Silver', group: 'Commodities', currency: 'USD' },
];

export default async function handler(req: MinimalReq, res: MinimalRes) {
  res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=120');
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed.' });
  }
  const stamp = new Date().toISOString();

  const quotes = await Promise.all(
    SYMBOLS.map(async (item) => {
      try {
        const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(item.symbol)}?range=1d&interval=5m`;
        const upstream = await fetch(url, { headers: { 'User-Agent': 'JARVIS-Web/1.0' } });
        if (!upstream.ok) throw new Error(`HTTP ${upstream.status}`);
        const json = (await upstream.json()) as {
          chart?: { result?: Array<{ meta?: { regularMarketPrice?: number; chartPreviousClose?: number } }> };
        };
        const meta = json.chart?.result?.[0]?.meta;
        const price = meta?.regularMarketPrice ?? null;
        const prev = meta?.chartPreviousClose ?? null;
        const changePercent = price != null && prev ? ((price - prev) / prev) * 100 : null;
        return {
          ...item,
          price,
          changePercent,
          available: price != null,
          source: 'Yahoo Finance',
          delayedLabel: 'Delayed quote',
          updatedAt: stamp,
        };
      } catch {
        return {
          ...item,
          price: null,
          changePercent: null,
          available: false,
          source: 'Yahoo Finance',
          delayedLabel: 'Unavailable',
          updatedAt: stamp,
        };
      }
    })
  );

  return res.status(200).json({ quotes, updatedAt: stamp });
}
