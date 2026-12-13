import { fetchFundNav } from '../functions/_fund-nav.js';
/**
 * 服务端拉取基金净值（优先东财正式净值），供 /api/fund-price 同源调用。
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

  const code = String(req.query.code || '').trim();
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: 'invalid code' });
  const quote = await fetchFundNav(code);
  return quote ? res.json(quote) : res.status(502).json({ error: 'fund price unavailable' });
}
