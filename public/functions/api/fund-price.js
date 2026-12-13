import { fetchFundNav } from '../_fund-nav.js';
import { jsonResponse, optionsResponse, getQueryParam } from '../_helpers.js';

/**
 * 服务端拉取基金净值（优先东财正式净值），供 /api/fund-price 同源调用。
 */
export async function onRequest(context) {
  const { request } = context;

  if (request.method === 'OPTIONS') {
    return optionsResponse('GET, OPTIONS');
  }
  if (request.method !== 'GET') {
    return jsonResponse({ error: 'method not allowed' }, 405);
  }

  const code = String(getQueryParam(new URL(request.url), 'code') || '').trim();
  if (!/^\d{6}$/.test(code)) return jsonResponse({ error: 'invalid code' }, 400);
  const quote = await fetchFundNav(code);
  return jsonResponse(quote || { error: 'fund price unavailable' }, quote ? 200 : 502, { 'Cache-Control': 'no-store, max-age=0' });
}
