import {describe,it,expect} from 'vitest';
import {compute} from '../src/run.js';
const P=n=>'gid://shopify/Product/'+n,V=n=>'gid://shopify/ProductVariant/'+n;
const base={id:'bundle',type:'bundle',discountPercent:0,allowMainComboDeal:true,mainVariantIds:[V(11)],accessories:[{productId:P(2),variantIds:[V(21)]}],gifts:[{productId:P(3),variantIds:[V(31)]}]};
function result(change=()=>{}){
 const group=structuredClone(base),line=(id,p,v,extra={})=>({id,quantity:2,cost:{amountPerQuantity:{amount:'23'}},cgpGrp:{value:'kit'},cgpBid:{value:'bundle'},merchandise:{__typename:'ProductVariant',id:V(v),product:{id:P(p)}},...extra});
 const main=line('main',1,11),thumb=line('thumb',2,21,{cgpFor:{value:'sf'}}),gift=line('gift',3,31,{cgpFor:{value:'sf'},cgpFree:{value:'1'}});
 const lens=line('lens',9,99);lens.quantity=1;lens.cgpGrp=null;lens.cgpBid=null;lens.merchandise.product.giftTrigger={value:JSON.stringify([{id:'lens-deal',kind:'deal',pct:10,giftIds:['1','2'],rewardMode:'all'}])};
 const lines=[lens,main,thumb,gift];change(group,lines);main.merchandise.product.addonConfig={value:JSON.stringify({version:1,groups:[group]})};
 return compute({shop:{localTime:{date:'2026-12-03'}},discountNode:{},cart:{lines}}).discounts;
}
describe('existing lens deals on full-price curated kits',()=>{
 it('discounts only one main unit per lens and keeps two gifts free',()=>{const o=result();expect(o.find(d=>d.targets[0].cartLine.id==='main')).toMatchObject({targets:[{cartLine:{quantity:1}}],value:{percentage:{value:'10.0'}}});expect(o.find(d=>d.targets[0].cartLine.id==='gift')).toMatchObject({targets:[{cartLine:{quantity:2}}],value:{percentage:{value:'100.0'}}});expect(o.some(d=>d.targets[0].cartLine.id==='thumb')).toBe(false);});
 it('leaves groups without explicit opt-in unchanged',()=>expect(result(g=>{g.allowMainComboDeal=false;}).some(d=>/^Combo/.test(d.message))).toBe(false));
 it('does not stack with an additional bundle discount',()=>expect(result(g=>{g.discountPercent=5;}).some(d=>/^Combo/.test(d.message))).toBe(false));
 it('does not stack with a limited offer',()=>expect(result(g=>{g.limited={enabled:true,discountPercent:0};}).some(d=>/^Combo/.test(d.message))).toBe(false));
 it('rejects incomplete bundle composition',()=>expect(result((_g,a)=>a.splice(2,1)).some(d=>/^Combo/.test(d.message))).toBe(false));
});
