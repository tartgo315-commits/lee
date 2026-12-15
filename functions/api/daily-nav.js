// The scheduler receives a single acknowledgement. It never receives the ledger or a site login.
import { runDailyNav } from '../_daily-nav.js';
import { hmacSha256Base64Url } from '../_helpers.js';

const issuer='https://token.actions.githubusercontent.com';
const audience='https://lee-dmo.pages.dev/api/daily-nav';
const repo='tartgo315-commits/lee';
const workflow=repo+'/.github/workflows/daily-nav.yml@refs/heads/main';
const decode=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));
const parse=s=>JSON.parse(new TextDecoder().decode(decode(s)));

export async function schedulerEvent(header,now,fetcher=fetch,stage=()=>{}){
  if(!header||header.length>10000||!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(header))return null;
  stage('decode');
  const [h,p,sig]=header.slice(7).split('.'),head=parse(h),claims=parse(p),sec=now/1000;
  stage('issuer');
  if(head.alg!=='RS256'||typeof head.kid!=='string'||claims.iss!==issuer||claims.aud!==audience)return null;
  stage('repository');
  if(claims.repository!==repo||String(claims.repository_id)!=='1184373083'||String(claims.repository_owner_id)!=='268928292')return null;
  stage('workflow');
  if(claims.workflow_ref!==workflow||claims.ref!=='refs/heads/main'||!['schedule','push','workflow_dispatch'].includes(claims.event_name))return null;
  stage('time');
  if(!Number.isFinite(claims.iat)||!Number.isFinite(claims.exp)||claims.exp<=sec||claims.iat>sec+30||claims.iat<sec-600||
     (claims.nbf!==undefined&&(!Number.isFinite(claims.nbf)||claims.nbf>sec+30)))return null;
  stage('issuer-keys');
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),8000);
  let response;
  try{
    response=await fetcher(issuer+'/.well-known/jwks',{headers:{Accept:'application/json','User-Agent':'Mozilla/5.0'},signal:abort.signal});
  }finally{clearTimeout(timer);}
  if(!response.ok){stage('issuer-http-'+response.status);return null;}
  stage('key-selection');
  const jwk=(await response.json()).keys.find(k=>k.kid===head.kid&&k.kty==='RSA'&&(!k.use||k.use==='sig'));
  if(!jwk)return null;
  stage('import');
  const key=await crypto.subtle.importKey('jwk',{kty:'RSA',e:jwk.e,n:jwk.n,alg:'RS256'},{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
  stage('signature');
  return (await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,decode(sig),new TextEncoder().encode(h+'.'+p)))?claims.event_name:null;
}

async function sameSite(request,env){
  if(request.headers.get('Origin')!==new URL(request.url).origin||request.headers.get('X-Wealth-Sync')!=='1'||
     request.headers.get('Sec-Fetch-Site')!=='same-origin')return false;
  const cookie=(request.headers.get('Cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('wealth_gate='));
  if(!cookie)return false;
  const gate=await hmacSha256Base64Url(env.SITE_AUTH_SECRET,env.SITE_PASSWORD);
  const value=decodeURIComponent(cookie.slice(12));
  if(gate.length!==value.length)return false;
  let diff=0;
  for(let i=0;i<gate.length;i++)diff|=value.charCodeAt(i)^gate.charCodeAt(i);
  return diff===0;
}

export async function onRequest({request,env}){
  const reply=(status,tag='')=>new Response(null,{status,headers:{'Cache-Control':'no-store',...(tag?{'X-NAV-Job':tag}:{})}});
  if(request.method!=='POST'||request.url!==audience||request.body&&request.headers.get('Content-Length')!=='0')return reply(405);
  if(!env.SITE_PASSWORD||!env.SITE_AUTH_SECRET||!env.LEDGER_DB||!(env.LEDGER_SYNC_SECRET?.length>=32))return reply(503);
  let event,stage='authorization';
  try{
    event=await sameSite(request,env)?'site':await schedulerEvent(request.headers.get('Authorization'),Date.now(),fetch,s=>{stage=s;});
  }catch{return reply(403,stage);}
  if(!event)return reply(403,stage);
  const dry=event==='push'||event==='workflow_dispatch';
  try{
    const status=await runDailyNav(env,{dry});
    if(status==='conflict')return reply(409);
    if(status==='skipped')return reply(422);
    return reply(204,dry?'validated':'ok');
  }catch{return reply(503);}
}
