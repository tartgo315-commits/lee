// Only USD markets. Retain provider time even if an upstream cache returns an old tick.
const providers = [
  ['bitstamp', 'https://www.bitstamp.net/api/v2/ticker/btcusd/', d => {
    if (d.market_type && d.market_type !== 'SPOT') return null;
    return [d.last, Number(d.timestamp) * 1000, d.percent_change_24];
  }],
  ['coinbase', 'https://api.exchange.coinbase.com/products/BTC-USD/ticker',
    d => [d.price, Date.parse(d.time)]],
  ['coingecko', 'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd&include_24hr_change=true&include_last_updated_at=true',
    d => [d.bitcoin.usd, Number(d.bitcoin.last_updated_at) * 1000, d.bitcoin.usd_24h_change]],
];

export async function fetchBtcUsd(request = fetch, now = Date.now) {
  const seen=await Promise.all(providers.map(async ([source,url,parse])=>{
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      const response = await request(url, {
        signal: controller.signal, headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
      });
      if (!response.ok) return null;
      const row = parse(await response.json());
      if (!row) return null;
      const [raw, quoteAt, pct] = row;
      const usd = Number(raw), age = now() - quoteAt;
      if (!(usd > 1000 && usd < 10000000) || !Number.isFinite(age) || age < -15000 || age > 120000) return null;
      const change = pct == null || pct === '' ? NaN : Number(pct);
      return { pair: 'BTC/USD', usd, source, quoteAt, change24hPct: Number.isFinite(change) ? change : null };
    } catch {
      // Timeouts, malformed data and provider outages fall through to the next USD source.
    } finally {
      clearTimeout(timer);
    }
  }));
  const ticks=seen.filter(q=>q&&now()-q.quoteAt<=120000).sort((a,b)=>a.usd-b.usd);
  if(ticks.length<2)return ticks[0]||null;
  // Reject a lone outlier. When two fresh sources disagree, keep the last known
  // price in the UI rather than choosing an arbitrary venue.
  const agrees=(a,b)=>Math.abs(a.usd-b.usd)/Math.min(a.usd,b.usd)<=.01;
  const valid=ticks.filter(q=>ticks.some(other=>other!==q&&agrees(q,other)));
  if(!valid.length)return null;
  const best=valid.length===3?valid[1]:valid.slice().sort((a,b)=>b.quoteAt-a.quoteAt)[0];
  return {...best,confirmedBy:valid.map(q=>q.source),discarded:ticks.length-valid.length};
}
