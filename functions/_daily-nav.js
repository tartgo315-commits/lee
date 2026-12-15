import '../calculation-engine.js';
import '../ledger-safety.js';
import '../wealth-insights.js';
import { refreshDailyQuotes } from './_daily-quotes.js';
import { encrypt, decrypt, MAX_BYTES } from './_ledger-sync-service.js';

const W=globalThis.WealthMath,I=globalThis.WealthInsights;
const ZONE='Asia/Shanghai';
const localDay=(now,zone=ZONE)=>W.dateInZone(new Date(now),zone);
const inWindow=now=>new Date(now+8*3600000).getUTCHours()>=22;

function idleCash(p){
  return p.currency==='USD'&&(p.type==='cash'||p.type==='other'&&!/应计|应收|未到账|accrued|receivable/i.test(p.name||'')&&
    /可用|闲置|购买力|预估|现金额|应计利息|美元|美金|\bUSD\b|\$|Tiger|券商/i.test((p.name||'')+(p.note||'')));
}
export function buildDailyNav(data,market,now){
  const {products,fx,references}=market,context={fx,now:new Date(now)};
  const timeZone=data.settings?.accountingTimeZone||ZONE,date=localDay(now,timeZone);
  const byRegion={cn:0,us:0,au:0},byType={cash:0,fund_cn:0,gold:0,stock_us:0,term_deposit:0,in_transit:0,other:0};
  const seen=new Map(),rows=[];
  function append(product,key){
    const v=W.productValue(product,context);
    if(!v.complete||!Number.isFinite(v.cny))throw Error('Incomplete valuation');
    if(!Object.hasOwn(byRegion,product.region))byRegion[product.region]=0;
    byRegion[product.region]=W.sum([byRegion[product.region],v.cny]);
    for(const [type,value] of I.parts(product,v)){
      const k=Object.hasOwn(byType,type)?type:'other';
      byType[k]=W.sum([byType[k],value]);
    }
    rows.push({product,key,valuation:v});
  }
  for(const p of products){
    const account=String(p.account||'未分类');
    if(p.region==='us'){
      const amount=W.number(data.usAccountMeta?.['us::'+account]?.idleUsd);
      if(amount!==null&&amount>=0)seen.set(account,amount);
      if(seen.has(account)&&idleCash(p))continue;
    }
    if(p.type==='stock_us'&&W.number(p.shares)===0)continue;
    append(p,'asset:'+p.id);
  }
  for(const [account,amount] of seen)append({type:'cash',currency:'USD',region:'us',account,amount},'idle:'+account);
  const cny=W.sum(rows.map(r=>r.valuation.cny));
  if(!rows.length||cny<0||!Number.isFinite(cny)||W.sum(Object.values(byType))!==cny)throw Error('Invalid NAV');
  const quoteQuality=globalThis.LedgerSafety.snapshotQuality(products,now);
  const estimated=references>0||quoteQuality.estimated||rows.some(r=>r.valuation.estimated);
  const recordedAt=new Date(now).toISOString();
  const entry={date,source:'automatic',recordedAt,complete:true,estimated,referenceCount:references,calculationVersion:3,timeZone,
    cny,byRegion,byType,fx:{USD:fx.USD,AUD:fx.AUD},quoteQuality};
  return {entry,report:{...I.capture(rows,data,date),recordedAt}};
}

// Cloud and signed-in page ticks race safely. The revision check also protects concurrent manual edits.
export async function runDailyNav(env,{dry=false,clock=Date.now,refresh=refreshDailyQuotes}={}){
  const now=clock(),day=localDay(now);
  if(!dry&&!inWindow(now))return 'outside';
  const row=await env.LEDGER_DB.prepare('SELECT revision,payload FROM cloud_ledger WHERE id=?').bind('primary').first();
  if(!row)return 'skipped';
  const data=await decrypt(row.payload,env.LEDGER_SYNC_SECRET);
  if(!data.products?.length||!Array.isArray(data.navHistory))return 'skipped';
  const date=localDay(now,data.settings?.accountingTimeZone||ZONE);
  if(!dry&&(data.dailyNav?.day===day||data.dailyNav?.skip===date||data.navHistory.some(n=>n.date===date)))return 'exists';
  const market=await refresh(data,now);
  const {entry,report}=buildDailyNav(data,market,now);
  if(dry)return 'validated';
  if(localDay(clock())!==day||localDay(clock(),entry.timeZone)!==date)return 'outside';
  // Keep full daily totals indefinitely. A bounded pair of attribution reports covers today and yesterday.
  const reports=[report,...(data.dailyNav?.reports||[]).filter(r=>r.date!==date).slice(0,1)];
  const next={...data,navHistory:[...data.navHistory,entry],dailyNav:{day,reports,quotes:market.quotes}};
  if(new TextEncoder().encode(JSON.stringify(next)).length>MAX_BYTES-1024)return 'skipped';
  const payload=await encrypt(next,env.LEDGER_SYNC_SECRET);
  const result=await env.LEDGER_DB.prepare('UPDATE cloud_ledger SET revision=revision+1,payload=?,updated_at=? WHERE id=? AND revision=? RETURNING revision')
    .bind(payload,new Date(clock()).toISOString(),'primary',row.revision).first();
  return result?'saved':'conflict';
}
