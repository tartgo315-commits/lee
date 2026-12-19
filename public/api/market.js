import {marketRequest} from '../functions/api/market.js';

export default async function handler(req,res){
  const request=new Request(new URL(req.url,'https://localhost'),{method:req.method});
  const out=await marketRequest(request);
  out.headers.forEach((value,name)=>res.setHeader(name,value));
  res.status(out.status).send(await out.text());
}

