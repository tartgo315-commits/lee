import {circleRequest} from '../functions/api/circle-monitor.js';
export default async function handler(req,res){
  const result=await circleRequest(new Request(new URL(req.url,'https://localhost'),{method:req.method}));
  result.headers.forEach((v,k)=>res.setHeader(k,v));
  res.status(result.status).send(await result.text());
}
