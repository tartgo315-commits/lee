import { fetchBtcUsd } from '../_btc-quote.js';
import { jsonResponse, optionsResponse } from '../_helpers.js';

/**
 * 比特币实时报价（USD + 24h 涨跌），供前端 /api/btc-price 同源调用。
 */
export async function onRequest(context) {
  const { request } = context;

  if (request.method === 'OPTIONS') {
    return optionsResponse('GET, OPTIONS');
  }
  if (request.method !== 'GET') {
    return jsonResponse({ error: 'method not allowed' }, 405);
  }

  const quote = await fetchBtcUsd();
  return jsonResponse(quote || { error: 'btc price unavailable' }, quote ? 200 : 502, { 'Cache-Control': 'no-store, max-age=0' });
}
