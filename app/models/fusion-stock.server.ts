// Read-only SMART FUSION storefront projection. Shopify shipment ETA is authoritative. Never calls inventory writes, runSync, startScan,
// publishShop or order APIs. Canonical available already excludes committed orders.
export const FUSION_SHOP='cinegearpro.myshopify.com';
export const LONDON='gid://shopify/Location/43451853';
export const EXTERNAL='gid://shopify/Location/60953559119';
const ROOTS=['57593063571834','57102666269050','57102666236282','39659386470479','39659389124687','32556095209551','57096052703610','56480031605114'];
type Admin={graphql:(query:string,options?:{variables?:Record<string,unknown>})=>Promise<Response>};
type Batch={q:number;eta:string|null;t:string;source?:string};
const tail=(id:string)=>String(id).split('/').pop()!;
const parse=(value:any,fallback:any=null)=>{try{return value==null?fallback:JSON.parse(value);}catch{return fallback;}};
async function gql(admin:Admin,query:string,variables:Record<string,unknown>={}){if(/\bmutation\b/.test(query))throw Error('Read-only API');const r=await admin.graphql(query,{variables});const j=await r.json();if(j.errors)throw Error('Stock read failed');return j.data;}
function day(iso:string|null){if(!iso)return null;const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(iso)).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;}

/** Same transfer eligibility and manual ETA precedence as sync.server.ts; no sync writes. */
export async function readIncoming(admin:Admin,manual:Map<string,string>){
 const result=new Map<string,Batch[]>();let after:string|null=null;
 for(let page=0;page<40;page++){
  const d=await gql(admin,`query FusionTransfers($after:String,$q:String){inventoryTransfers(first:5,after:$after,query:$q,reverse:true){nodes{id name status destination{location{id}}shipments(first:20){nodes{id status tracking{arrivesAt}}pageInfo{hasNextPage}}}pageInfo{hasNextPage endCursor}}}`,{after,q:'destination_id:43451853 AND status:in_progress'});
  for(const t of d.inventoryTransfers.nodes){
   if(t.status!=='IN_PROGRESS'||t.destination?.location?.id!==LONDON)continue;
   if(t.shipments.pageInfo?.hasNextPage)throw Error('Transfer shipments are incomplete');
   for(const s of t.shipments.nodes){
    if(!['IN_TRANSIT','PARTIALLY_RECEIVED'].includes(s.status))continue;
    const eta=manual.get(s.id)||day(s.tracking?.arrivesAt),source=manual.has(s.id)?'manual':eta?'shipment':'none';
    let lineAfter:string|null=null;
    for(let n=0;n<20;n++){
     const rows=await gql(admin,`query FusionShipment($id:ID!,$after:String){inventoryShipment(id:$id){lineItems(first:100,after:$after){nodes{unreceivedQuantity inventoryItem{variant{id}}}pageInfo{hasNextPage endCursor}}}}`,{id:s.id,after:lineAfter});
     const li=rows.inventoryShipment?.lineItems;if(!li)break;
     for(const row of li.nodes){const id=row.inventoryItem?.variant?.id;if(!id||row.unreceivedQuantity<=0)continue;const batches=result.get(id)||[];batches.push({q:row.unreceivedQuantity,eta:eta||null,t:t.name,source});result.set(id,batches);}
     if(!li.pageInfo.hasNextPage)break;
     if(n===19)throw Error('Shipment inventory is incomplete');lineAfter=li.pageInfo.endCursor;
    }
   }
  }
  if(!d.inventoryTransfers.pageInfo.hasNextPage)break;
  if(page===39)throw Error('Transfer inventory is incomplete');after=d.inventoryTransfers.pageInfo.endCursor;
 }
 for(const batches of result.values())batches.sort((a,b)=>String(a.eta||'9999').localeCompare(String(b.eta||'9999')));
 return result;
}

/** Expands existing base-kit component identities, but never trusts cached kit quantities. */
export async function readFusionStock(admin:Admin,manual:Map<string,string>,incomingReader=readIncoming){
 const shop=await gql(admin,`query FusionStockSettings{shop{metafield(namespace:"custom",key:"sdx_settings"){value}}}`);
 const incoming=await incomingReader(admin,manual),nodes=new Map<string,any>();let pending=ROOTS.map(id=>'gid://shopify/ProductVariant/'+id);
 for(let depth=0;pending.length&&depth<6;depth++){
  const wanted=[...new Set(pending)].filter(id=>!nodes.has(id));pending=[];if(!wanted.length)break;if(nodes.size+wanted.length>80)throw Error('Kit definition exceeds supported size');
  // Read only the required fields and warehouse IDs. Broad metafield/warehouse
  // connections both risk truncation and exceed Shopify's query cost limit.
  const keys=['sdx_kit','sdx_lead','uk_subtext','incoming_stock_note','es_subtext','shipping_info','unavailable_info'];
  const meta=keys.map(key=>`${key}:metafield(namespace:"custom",key:"${key}"){value}`).join(' ');
  const d=await gql(admin,`query FusionStockVariants($ids:[ID!]!){nodes(ids:$ids){...on ProductVariant{id title inventoryPolicy ${meta} content:metafield(namespace:"bundles_app",key:"content"){value} inventoryItem{uk:inventoryLevel(locationId:"${LONDON}"){quantities(names:["available"]){name quantity}}es:inventoryLevel(locationId:"${EXTERNAL}"){quantities(names:["available"]){name quantity}}}product{id title handle vendor sdx_lead:metafield(namespace:"custom",key:"sdx_lead"){value}}}}}`,{ids:wanted});
  for(const v of d.nodes){if(!v)throw Error('A required stock item is missing');v.meta=Object.fromEntries([...keys.map(key=>['custom.'+key,v[key]?.value]),['bundles_app.content',v.content?.value]]);nodes.set(v.id,v);const m=v.meta,kit=parse(m['custom.sdx_kit']);const legacy=parse(m['bundles_app.content'],[]);const parts=Array.isArray(kit?.p)?kit.p.map((p:any)=>({id:'gid://shopify/ProductVariant/'+p.v,q:Number(p.q)||1})):legacy.map((p:any)=>({id:'gid://shopify/ProductVariant/'+p.variant_id,q:Number(p.quantity)||1}));v.parts=parts.filter((p:any)=>p.id!==v.id);for(const p of v.parts)if(!nodes.has(p.id))pending.push(p.id);}
 }
 if(pending.some(id=>!nodes.has(id)))throw Error('Kit definition could not be resolved');
 const variants:Record<string,any>={};
 for(const raw of nodes.values()){
  const m=raw.meta;
  const quantities=(warehouse:string)=>Object.fromEntries((raw.inventoryItem?.[warehouse]?.quantities||[]).map((q:any)=>[q.name,q.quantity]));
  const uk=quantities('uk'),es=quantities('es'),B=incoming.get(raw.id)||[];
  const texts:Record<string,string>={uk_ship_info:'uk_subtext',uk_inc_info:'incoming_stock_note',es_ship_info:'es_subtext',pre_order_info:'shipping_info',unavailable_info:'unavailable_info'};
  const v:Record<string,any>={uk_inv:Number(uk.available)||0,es_inv:Number(es.available)||0,uk_inc:B.reduce((n,b)=>n+b.q,0),policy:raw.inventoryPolicy.toLowerCase()};
  for(const [key,field] of Object.entries(texts))v[key]=m['custom.'+field]||null;
  variants[tail(raw.id)]={id:tail(raw.id),name:raw.product.title+(raw.title==='Default Title'?'':' — '+raw.title),handle:raw.product.handle,v,B,lead:parse(m['custom.sdx_lead']),productLead:parse(raw.product.sdx_lead?.value),vendor:raw.product.vendor,parts:raw.parts.map((p:any)=>({id:tail(p.id),q:p.q})),incomingSource:'active-unreceived-shipments',availableSource:'shopify-available'};
 }
 return {checkedAt:new Date().toISOString(),maxAgeSeconds:30,settings:parse(shop.shop.metafield?.value,{}),variants};
}
