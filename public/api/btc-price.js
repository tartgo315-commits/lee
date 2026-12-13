import { fetchBtcUsd } from '../functions/_btc-quote.js';
/**
 * 比特币实时报价（USD + 24h 涨跌），供前端 /api/btc-price 同源调用。
 */
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'method not allowed' });
  }

  const quote = await fetchBtcUsd();
  return quote ? res.json(quote) : res.status(502).json({ error: 'btc price unavailable' });
}
