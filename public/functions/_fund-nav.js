// Prefer dated published NAVs, including QDII funds without a live estimate.
export async function fetchFundNav(code, request = fetch) {
  if (!/^\d{6}$/.test(code)) return null;
  const urls = [
    `https://api.fund.eastmoney.com/f10/lsjz?fundCode=${code}&pageIndex=1&pageSize=1&_=${Date.now()}`,
    `https://fundgz.1234567.com.cn/js/${code}.js?callback=X&v=${Date.now()}`,
  ];
  for (const [index,url] of urls.entries()) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4400);
    try {
      const r = await request(url, {
        headers: { Referer: 'https://fund.eastmoney.com/', 'Cache-Control': 'no-cache' },
        signal: controller.signal,
      });
      if (!r.ok) continue;
      let price, date, name = code, type = 'official';
      if (index === 0) {
        const item = (await r.json())?.Data?.LSJZList?.[0];
        price = Number(item?.DWJZ);
        date = item?.FSRQ;
      } else {
        const m = (await r.text()).match(/^\s*(?:X|jsonpgz)\((\{.*\})\);?\s*$/s);
        if (!m) continue;
        const d = JSON.parse(m[1]);
        if (d.fundcode !== code) continue;
        name = d.name || code;
        if (Number(d.dwjz) > 0) {
          price = Number(d.dwjz);
          date = d.jzrq;
        } else {
          type = 'estimate';
          price = Number(d.gsz);
          date = d.gztime?.slice(0,10);
        }
      }
      if (!Number.isFinite(price) || price <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const day = Date.parse(date);
      if (!Number.isFinite(day) || day > Date.now()+28800000 || new Date(day).toISOString().slice(0,10) !== date) continue;
      return { code, price, date, name, type };
    } catch {
      // Unavailable source. A failed request must not create a new NAV date.
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}
