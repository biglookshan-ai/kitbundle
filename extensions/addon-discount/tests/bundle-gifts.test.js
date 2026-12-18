import {describe,it,expect} from 'vitest';
import {compute} from '../src/run.js';
const P=n=>'gid://shopify/Product/'+n,V=n=>'gid://shopify/ProductVariant/'+n;
const config={version:1,groups:[{id:'sf-thumb',type:'bundle',discountPercent:0,mainVariantIds:[V(11)],accessories:[{productId:P(2),variantIds:[V(21)]}],gifts:[{productId:P(3),variantIds:[V(31)]}]}]};
function cart(q=1){return [
 {id:'main',quantity:q,cgpGrp:{value:'one'},cgpBid:{value:'sf-thumb'},merchandise:{id:V(11),product:{id:P(1),addonConfig:{value:JSON.stringify(config)}}}},
 {id:'thumb',quantity:q,cgpGrp:{value:'one'},cgpBid:{value:'sf-thumb'},cgpFor:{value:'sf'},merchandise:{id:V(21),product:{id:P(2)}}},
 {id:'gift',quantity:q,cgpGrp:{value:'one'},cgpBid:{value:'sf-thumb'},cgpFor:{value:'sf'},cgpFree:{value:'1'},merchandise:{id:V(31),product:{id:P(3)}}}
].map(l=>({...l,cost:{amountPerQuantity:{amount:'23'}},merchandise:{__typename:'ProductVariant',...l.merchandise}}));}
const free=lines=>Object.fromEntries(compute({shop:{localTime:{date:'2026-12-03'}},cart:{lines},discountNode:{}}).discounts.map(d=>[d.targets[0].cartLine.id,d.targets[0].cartLine.quantity]));
describe('gifts belonging to complete paid bundles',()=>{
 it('gives one gift with a complete zero-extra-discount bundle',()=>expect(free(cart())).toEqual({gift:1}));
 it('scales gifts with two complete kits',()=>expect(free(cart(2))).toEqual({gift:2}));
 it('caps gifts to the smaller paid component quantity',()=>{const a=cart(2);a[1].quantity=1;expect(free(a)).toEqual({gift:1});});
 it('rejects a gift without its main',()=>expect(free(cart().slice(1))).toEqual({}));
 it('keeps an existing cart eligible when only its storefront entry is retired',()=>{const a=cart(),c=structuredClone(config);c.groups[0].storefrontHidden=true;a[0].merchandise.product.addonConfig.value=JSON.stringify(c);expect(free(a)).toEqual({gift:1});});
 it('rejects a gift without the controller',()=>expect(free(cart().filter(x=>x.id!=='thumb'))).toEqual({}));
 it('rejects a wrong main variant',()=>{const a=cart();a[0].merchandise.id=V(12);expect(free(a)).toEqual({});});
 it('rejects a wrong paid controller variant',()=>{const a=cart();a[1].merchandise.id=V(22);expect(free(a)).toEqual({});});
 it('rejects a wrong gift variant',()=>{const a=cart();a[2].merchandise.id=V(32);expect(free(a)).toEqual({});});
 it('rejects the wrong bundle ID',()=>{const a=cart();a[2].cgpBid.value='other';expect(free(a)).toEqual({});});
 it('does not combine paid components across kit instances',()=>{const a=cart();a[1].cgpGrp.value='two';expect(free(a)).toEqual({});});
 it('shares the allowance across duplicate gift lines',()=>{const a=cart();a.push({...a[2],id:'gift-copy'});expect(free(a)).toEqual({gift:1});});
 it.each(['hidden','archived'])('rejects gifts from a %s bundle',flag=>{const a=cart(),c=structuredClone(config);c.groups[0][flag]=true;a[0].merchandise.product.addonConfig.value=JSON.stringify(c);expect(free(a)).toEqual({});});
 it('a gift cannot substitute for a paid component',()=>{const a=cart();a[2].merchandise.id=V(21);a[2].merchandise.product.id=P(2);expect(free(a.filter(x=>x.id!=='thumb'))).toEqual({});});
 it('keeps independent bundles independent',()=>{const a=cart(),b=cart(2).map(l=>({...l,id:'second-'+l.id,cgpGrp:{value:'two'}}));expect(free([...a,...b])).toEqual({gift:1,'second-gift':2});});
});
