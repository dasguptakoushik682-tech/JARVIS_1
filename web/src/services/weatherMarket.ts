import type { MarketQuote, WeatherSnapshot } from '../shared/types';

function weatherLabel(code: number): string {
  if (code === 0) return 'Clear Sky';
  if ([1, 2, 3].includes(code)) return 'Partly Cloudy';
  if ([45, 48].includes(code)) return 'Foggy';
  if ([51, 53, 55, 61, 63, 65].includes(code)) return 'Rain';
  if ([80, 81, 82].includes(code)) return 'Showers';
  if ([95, 96, 99].includes(code)) return 'Thunderstorm';
  return 'Variable';
}

export async function fetchWeather(
  locationName = 'Siliguri, West Bengal, India',
  lat = 26.7271,
  lon = 88.3953
): Promise<WeatherSnapshot> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    '&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
    '&forecast_days=6&timezone=auto';

  const res = await fetch(url);
  if (!res.ok) throw new Error(`Weather provider unavailable (HTTP ${res.status}).`);
  const data = (await res.json()) as {
    current: { temperature_2m: number; relative_humidity_2m: number; wind_speed_10m: number; weather_code: number };
    daily: {
      time: string[];
      weather_code: number[];
      temperature_2m_max: number[];
      temperature_2m_min: number[];
      precipitation_probability_max: number[];
    };
  };

  const daily = data.daily.time.slice(0, 5).map((dateStr, idx) => ({
    date: dateStr,
    label: idx === 0 ? 'Today' : idx === 1 ? 'Tomorrow' : dateStr,
    minC: data.daily.temperature_2m_min[idx],
    maxC: data.daily.temperature_2m_max[idx],
    rainProbPercent: data.daily.precipitation_probability_max[idx] ?? 0,
    condition: weatherLabel(data.daily.weather_code[idx]),
  }));

  return {
    locationName,
    temperatureC: data.current.temperature_2m,
    humidityPercent: data.current.relative_humidity_2m,
    windKmh: data.current.wind_speed_10m,
    rainProbPercent: daily[0]?.rainProbPercent ?? 0,
    condition: weatherLabel(data.current.weather_code),
    updatedAt: new Date().toLocaleTimeString(),
    source: 'Open-Meteo (Live)',
    daily,
  };
}

export async function fetchMarkets(): Promise<MarketQuote[]> {
  const stamp = new Date().toLocaleTimeString();
  const baseQuotes: MarketQuote[] = [
    { symbol: '^NSEI', name: 'NIFTY 50', group: 'India', price: null, changePercent: null, currency: 'INR', available: false, source: 'Yahoo Finance (CORS proxy needed in browser)', delayedLabel: 'Delayed / Unavailable in Browser', updatedAt: stamp },
    { symbol: '^BSESN', name: 'SENSEX', group: 'India', price: null, changePercent: null, currency: 'INR', available: false, source: 'Yahoo Finance (CORS proxy needed in browser)', delayedLabel: 'Delayed / Unavailable in Browser', updatedAt: stamp },
    { symbol: '^NSEBANK', name: 'BANK NIFTY', group: 'India', price: null, changePercent: null, currency: 'INR', available: false, source: 'Yahoo Finance (CORS proxy needed in browser)', delayedLabel: 'Delayed / Unavailable in Browser', updatedAt: stamp },
    { symbol: '^GSPC', name: 'S&P 500', group: 'US', price: null, changePercent: null, currency: 'USD', available: false, source: 'Yahoo Finance (CORS proxy needed in browser)', delayedLabel: 'Delayed / Unavailable in Browser', updatedAt: stamp },
    { symbol: '^IXIC', name: 'NASDAQ', group: 'US', price: null, changePercent: null, currency: 'USD', available: false, source: 'Yahoo Finance (CORS proxy needed in browser)', delayedLabel: 'Delayed / Unavailable in Browser', updatedAt: stamp },
    { symbol: '^DJI', name: 'Dow Jones', group: 'US', price: null, changePercent: null, currency: 'USD', available: false, source: 'Yahoo Finance (CORS proxy needed in browser)', delayedLabel: 'Delayed / Unavailable in Browser', updatedAt: stamp },
    { symbol: 'GC=F', name: 'Gold', group: 'Commodities', price: null, changePercent: null, currency: 'USD', available: false, source: 'Yahoo Finance (CORS proxy needed in browser)', delayedLabel: 'Delayed / Unavailable in Browser', updatedAt: stamp },
    { symbol: 'SI=F', name: 'Silver', group: 'Commodities', price: null, changePercent: null, currency: 'USD', available: false, source: 'Yahoo Finance (CORS proxy needed in browser)', delayedLabel: 'Delayed / Unavailable in Browser', updatedAt: stamp },
  ];

  // Fetch live Crypto prices directly from CoinGecko (CORS-friendly, never fabricated!)
  try {
    const cgRes = await fetch(
      'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum&vs_currencies=usd&include_24hr_change=true'
    );
    if (cgRes.ok) {
      const cg = (await cgRes.json()) as {
        bitcoin?: { usd?: number; usd_24h_change?: number };
        ethereum?: { usd?: number; usd_24h_change?: number };
      };
      return [
        ...baseQuotes,
        {
          symbol: 'BTC',
          name: 'Bitcoin',
          group: 'Crypto',
          price: cg.bitcoin?.usd ?? null,
          changePercent: cg.bitcoin?.usd_24h_change ?? null,
          currency: 'USD',
          available: cg.bitcoin?.usd != null,
          source: 'CoinGecko',
          delayedLabel: 'Live / ~1m cache',
          updatedAt: stamp,
        },
        {
          symbol: 'ETH',
          name: 'Ethereum',
          group: 'Crypto',
          price: cg.ethereum?.usd ?? null,
          changePercent: cg.ethereum?.usd_24h_change ?? null,
          currency: 'USD',
          available: cg.ethereum?.usd != null,
          source: 'CoinGecko',
          delayedLabel: 'Live / ~1m cache',
          updatedAt: stamp,
        },
      ];
    }
  } catch {
    // Fall through with honest unavailable markers
  }

  return [
    ...baseQuotes,
    { symbol: 'BTC', name: 'Bitcoin', group: 'Crypto', price: null, changePercent: null, currency: 'USD', available: false, source: 'CoinGecko', delayedLabel: 'Unavailable', updatedAt: stamp },
    { symbol: 'ETH', name: 'Ethereum', group: 'Crypto', price: null, changePercent: null, currency: 'USD', available: false, source: 'CoinGecko', delayedLabel: 'Unavailable', updatedAt: stamp },
  ];
}
