import {describe,it,expect,vi} from 'vitest';
const state=vi.hoisted(()=>({row:null as any}));
vi.mock('../db.server',()=>({default:{bundleConfig:{findUnique:async()=>state.row,upsert:async({create,update}:any)=>{state.row=state.row?{...state.row,...update}:create;return state.row;},deleteMany:async()=>{state.row=null;}}}}));
vi.mock('./shop-settings.server',()=>({syncOfferTag:async()=>{}}));
import {readConfig,saveConfig} from './addon-config.server';
import {summarizeConfig,type AddonConfig} from './addon-config';
const P=(n:number)=>'gid://shopify/Product/'+n,V=(n:number)=>'gid://shopify/ProductVariant/'+n;
describe('bundle save and independent rollback',()=>{
 it('restores configuration and search records without restoring inventory or new orders',async()=>{
  const before:AddonConfig={version:1,groups:[{id:'old',code:'OLD',title:'Old archived offer',type:'bundle',discountPercent:0,accessories:[],archived:true}]};
  const main={id:P(1),title:'SMART FUSION',handle:'smart-fusion',image:null};
  const tags=new Set(['existing-product-tag']),metas=new Map([['addon_config',JSON.stringify(before)]]),queries:string[]=[];
  const inventory={available:8},orders=[{id:'old-order',variant:V(13)}];
  const catalogue:any={
   [P(1)]:{id:P(1),title:'SMART FUSION',handle:'smart-fusion',variants:{nodes:[{id:V(10),title:'Module',price:'65',compareAtPrice:'99'},{id:V(11),title:'0.75Nm',price:'189',compareAtPrice:'270'},{id:V(12),title:'1.2Nm',price:'289',compareAtPrice:'399'}]}},
   [P(2)]:{id:P(2),title:'Thumbwheel',handle:'thumb',variants:{nodes:[{id:V(21),title:'Thumbwheel',price:'109',compareAtPrice:null}]}},
   [P(3)]:{id:P(3),title:'AIR RIG',handle:'grip',variants:{nodes:[{id:V(31),title:'AIR RIG Only',price:'63.75',compareAtPrice:'75'}]}}
  };
  const admin={graphql:async(query:string,opts?:any)=>{
   queries.push(query);const v=opts?.variables||{};let data:any;
   if(query.includes('query AddonConfig'))data={product:{...main,metafield:{value:metas.get('addon_config')}}};
   else if(query.includes('query Prices'))data={nodes:v.ids.map((id:string)=>{const p=catalogue[id];if(!p)return null;return {...p,totalInventory:inventory.available,featuredImage:null,priceRangeV2:{minVariantPrice:{amount:p.variants.nodes[0].price,currencyCode:'GBP'}}};}).filter(Boolean)};
   else if(query.includes('metafieldsSet')){for(const m of v.metafields)metas.set(m.key,m.value);data={metafieldsSet:{metafields:[{id:'meta'}],userErrors:[]}};}
   else if(query.includes('metafieldsDelete')){for(const m of v.metafields)metas.delete(m.key);data={metafieldsDelete:{deletedMetafields:[],userErrors:[]}};}
   else if(query.includes('tagsAdd')){v.tags.forEach((t:string)=>tags.add(t));data={tagsAdd:{userErrors:[]}};}
   else if(query.includes('tagsRemove')){v.tags.forEach((t:string)=>tags.delete(t));data={tagsRemove:{userErrors:[]}};}
   else throw Error('Unexpected API call: '+query);
   expect(query).not.toMatch(/orderEdit|orderUpdate|inventoryAdjust|inventorySet|productVariants|productSet|productUpdate/);
   return {json:async()=>({data})} as Response;
  }};
  state.row={id:'original-index',shop:'shop',productId:main.id,groupsJson:JSON.stringify(summarizeConfig(before))};
  const gift={productId:P(4),title:'Round Handle',handle:'gift',variantIds:[V(41)]};
  const thumb={productId:P(2),title:'Thumbwheel',handle:'thumb',variantIds:[V(21)]},grip={productId:P(3),title:'AIR RIG',handle:'grip',variantIds:[V(31)]};
  const after:AddonConfig={version:1,groups:[...before.groups,{id:'tw',code:'SF075-TW',title:'Complete thumb kit',type:'bundle',discountPercent:0,mainVariantIds:[V(11)],accessories:[thumb],gifts:[gift]},{id:'grip',code:'SF12-GRIP',title:'Complete grip kit',type:'bundle',discountPercent:0,mainVariantIds:[V(12)],accessories:[thumb,grip],gifts:[gift]}]};
  expect((await saveConfig(admin,'shop',main,after)).ok).toBe(true);
  const loaded=await readConfig(admin,main.id);expect(loaded.config.groups.find(g=>g.id==='grip')?.gifts).toEqual([gift]);
  const cards=JSON.parse(metas.get('kitbundle_cards')!);expect(cards.map((c:any)=>[c.price,c.compareAt])).toEqual([[29800,37900],[46175,58300]]);
  orders.push({id:'new-component-order',variant:V(11)});inventory.available-=1;
  expect((await saveConfig(admin,'shop',main,before)).ok).toBe(true);
  expect(metas.get('addon_config')).toBe(JSON.stringify(before));expect(metas.has('kitbundle_cards')).toBe(false);expect([...tags]).toEqual(['existing-product-tag']);
  expect(state.row.id).toBe('original-index');expect(inventory.available).toBe(7);expect(orders.map(o=>o.id)).toEqual(['old-order','new-component-order']);expect(queries.length).toBeGreaterThan(5);
 });
});
