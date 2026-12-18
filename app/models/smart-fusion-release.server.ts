import {readConfig,saveConfig} from './addon-config.server';
import {getCampaign,saveCampaign} from './gift-campaign.server';
import {rowToCampaign} from './gift-campaign';
import type {AddonConfig} from './addon-config';
import {parseConfig} from './addon-config';

export const PRODUCT='gid://shopify/Product/15762296209786';
type Plan={productId:string;configBefore:AddonConfig;configAfter:AddonConfig;campaigns:{before:any;after:any}[]};
const canonical=(v:any):any=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const same=(a:any,b:any)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));

export function retiredConfig(plan:Plan):AddonConfig {
 const ids=new Set(plan.configAfter.groups.filter(g=>!plan.configBefore.groups.some(old=>old.id===g.id)).map(g=>g.id));
 return {...plan.configAfter,groups:plan.configAfter.groups.map(g=>ids.has(g.id)?{...g,storefrontHidden:true}:g)};
}

/** Invoked only by the explicit release CLI. No HTTP action is exposed. */
export async function changeFusionConfig(admin:any,shop:string,plan:Plan,mode:'apply'|'rollback-ui',record:(step:string)=>void=()=>{}) {
 if(shop!=='cinegearpro.myshopify.com'||plan.productId!==PRODUCT)throw Error('Unexpected release target');
 plan={...plan,configBefore:parseConfig(JSON.stringify(plan.configBefore)),configAfter:parseConfig(JSON.stringify(plan.configAfter))};
 const current=await readConfig(admin,PRODUCT);
 if(!current.product)throw Error('Product missing');
 const retired=retiredConfig(plan);
 if(mode==='rollback-ui'){
  if(!same(current.config,plan.configAfter)&&!same(current.config,retired))throw Error('Configuration changed since release; reconcile before rollback');
  const result=await saveConfig(admin,shop,current.product,retired);
  if(!result.ok)throw Error(result.userErrors.join('; '));
  record('Retired four storefront entries; existing carts keep gift eligibility. Campaigns, orders and stock untouched.');
  return;
 }
 if(!same(current.config,plan.configBefore))throw Error('Configuration changed since backup');
 const changes=[];
 for(const change of plan.campaigns){
  const before=rowToCampaign(change.before),after=rowToCampaign(change.after),live=await getCampaign(shop,before.id);
  if(!same(live,before))throw Error('Campaign changed since backup: '+before.id);
  // Apply only the approved trigger references, retaining every other field.
  if(!same({...before,triggerProducts:after.triggerProducts},after))throw Error('Unexpected campaign change: '+before.id);
  changes.push({...live!,triggerProducts:after.triggerProducts});
 }
 // All preconditions checked before the first write. Frontend activation is a
 // separate, final theme step, after the data and Function are verified.
 for(const campaign of changes){
  const result=await saveCampaign(admin,shop,campaign);
  if(!result.ok)throw Error(result.errors.join('; '));record('Saved campaign '+campaign.id);
 }
 const result=await saveConfig(admin,shop,current.product,plan.configAfter);
 if(!result.ok)throw Error(result.userErrors.join('; '));record('Saved four bundles, preserving all archived groups');
 const verify=await readConfig(admin,PRODUCT);
 if(!same(verify.config,plan.configAfter))throw Error('Configuration read-back mismatch');
 record('Read-back verified');
}
