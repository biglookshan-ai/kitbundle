import {describe,it,expect} from 'vitest';
import {parseConfig} from './addon-config';
describe('bundle configuration survives editing',()=>{
 const bundle={id:'g',code:'SF075-TW',type:'bundle',title:'Complete kit',discountPercent:0,mainVariantIds:['gid://shopify/ProductVariant/1'],accessories:[{productId:'gid://shopify/Product/2',handle:'thumb',title:'Thumbwheel',variantIds:['gid://shopify/ProductVariant/21']}],gifts:[{productId:'gid://shopify/Product/3',handle:'gift',title:'Round Handle',variantIds:['gid://shopify/ProductVariant/31']}],coverImage:'https://example.com/complete-kit.png',hidden:true};
 it('preserves paid items, gift variants, cover, targeting and visibility',()=>expect(parseConfig(JSON.stringify({version:1,groups:[bundle]})).groups[0]).toMatchObject(bundle));
 it('does not manufacture gifts for existing bundles',()=>{const {gifts,...old}=bundle;expect(parseConfig(JSON.stringify({groups:[old]})).groups[0].gifts).toBeUndefined();});
 it('does not retain bundle gifts when changed to an add-on',()=>expect(parseConfig(JSON.stringify({groups:[{...bundle,type:'addon'}]})).groups[0].gifts).toBeUndefined());
 it('retains archived historical groups',()=>expect(parseConfig(JSON.stringify({groups:[{...bundle,archived:true}]})).groups[0].archived).toBe(true));
});
