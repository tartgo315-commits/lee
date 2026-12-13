import {indexFunds} from '../_index-funds.js';
import {jsonResponse} from '../_helpers.js';

export async function onRequest({request}){
  if(request.method!=='GET')return jsonResponse({error:'method not allowed'},405);
  try{return jsonResponse(await indexFunds());}
  catch{return jsonResponse({error:'holdings unavailable'},503);}
}
