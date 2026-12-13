// Public issuer files only. Never send portfolio symbols, balances or account IDs.
const ivv='https://www.ishares.com/us/products/239726/ishares-core-s-p-500-etf/latest-holdings.csv';
const qqq='https://dng-api.invesco.com/cache/v1/accounts/en_US/shareclasses/QQQ/holdings/fund?idType=ticker&interval=daily&productType=ETF';

function equities(date,entries,min,max){
  const day=Date.parse(date);
  if(!Number.isFinite(day)||day>Date.now()+86400000)throw Error('Invalid holdings date');
  const weights={};
  for(const [raw,pct] of entries){
    const symbol=String(raw||'').trim().toUpperCase().replace(/[ -]/g,'.');
    if(!/^[A-Z][A-Z0-9.]{0,10}$/.test(symbol)||!(pct>0)||!Number.isFinite(pct))continue;
    weights[symbol]=(weights[symbol]||0)+pct;
  }
  const all=Object.values(weights),total=all.reduce((a,b)=>a+b,0);
  if(all.length<min||all.length>max||total<96||total>103||Math.max(...all)>30)throw Error('Incomplete equity holdings');
  return {date:new Date(day).toISOString().slice(0,10),weights};
}
export function parseIvv(text){
  const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/);
  if(!/iShares Core S&P 500 ETF/i.test(lines[0]))throw Error('IVV file expected');
  const date=lines.find(l=>l.startsWith('Fund Holdings as of,'))?.split('"')[1];
  const start=lines.findIndex(l=>l.startsWith('Ticker,Name,'));
  if(start<0)throw Error('IVV header missing');
  const fields=lines[start].split(','),weight=fields.indexOf('Market Weight'),type=fields.indexOf('Type');
  const rows=[];
  for(const line of lines.slice(start+1)){
    if(!line.trim())break;
    const parts=line.slice(1,-1).split('","');
    if(parts[type]==='EQUITY')rows.push([parts[0],Number(parts[weight])]);
  }
  return equities(date+' 00:00 UTC',rows,470,540);
}
export function parseQqq(data){
  if(data.cusip!=='QQQ')throw Error('QQQ file expected');
  const rows=data.holdings.filter(h=>['COM','ADR','DRNY'].includes(h.securityTypeCode));
  return equities(data.effectiveDate,rows.map(h=>[h.ticker,Number(h.percentageOfTotalNetAssets)]),94,112);
}
export async function indexFunds(request=fetch){
  const load=async(url,parse)=>{
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8500);
    try{
      const res=await request(url,{signal:controller.signal,cf:{cacheTtl:21600,cacheEverything:true}});
      if(!res.ok)throw Error('Holdings request failed');
      return parse(await res.text());
    }finally{clearTimeout(timer);}
  };
  const [sp,nd]=await Promise.all([load(ivv,parseIvv),load(qqq,s=>parseQqq(JSON.parse(s)))]);
  if(Math.abs(Date.parse(sp.date)-Date.parse(nd.date))>7*86400000)throw Error('Different reporting periods');
  return {sp,nd};
}
