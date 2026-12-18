import {unauthenticated} from '../shopify.server';
import {json} from '@remix-run/node';
import {FUSION_SHOP,readFusionStock} from '../models/fusion-stock.server';
// Fixed installed shop and fixed public product scope. No visitor-supplied Admin
// query, shop or product id. Only public availability and shipment ETA returned.
let cache:{expires:number;data:any}|null=null;
let pending:Promise<any>|null=null;
export async function loader(){
 try{
  if(!cache||cache.expires<Date.now()){
   if(!pending)pending=(async()=>{
    const {admin}=await unauthenticated.admin(FUSION_SHOP);
    const data=await readFusionStock(admin,new Map()); // Shopify shipment date, as confirmed by the user.
    cache={expires:Date.now()+30000,data};return data;
   })().finally(()=>{pending=null;});
   await pending;
  }
  return json(cache!.data,{headers:{'Access-Control-Allow-Origin':'*','Cache-Control':'public, max-age=15','X-Content-Type-Options':'nosniff'}});
 }catch{
  return json({error:'Live stock information is temporarily unavailable'},{status:503,headers:{'Access-Control-Allow-Origin':'*','Cache-Control':'no-store'}});
 }
}
