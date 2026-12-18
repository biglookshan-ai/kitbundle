// Complete-bundle gift simulation using the actual site-wide cart guard (assets/cart-guard.js) with a fake Shopify cart, for the 2026-11-10 change:
// a main product added outside its product page (collection / search cards) gets the product page's default free
// gifts; a gift the customer deletes isn't added again; the product's own page (KitBundle block) is left alone.
//   node tests/cart-guard-gifts.sim.mjs
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const SRC = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../extensions/addon-block/assets/cart-guard.js"), "utf8");

// ---- catalogue: LIVE AIR 4 (campaign "all": gear ring + rod ring, rod ring only variant 611),
// Smart Fusion (campaign "choice" 1 of 2: first gift sold out → second), a lens with no campaign ----
const products = {
  "live-air-4": { id: 1, variants: [{ id: 101, available: true }, { id: 102, available: true }] },
  "gear-ring": { id: 5, variants: [{ id: 501, available: true }] },
  "rod-ring": { id: 6, variants: [{ id: 610, available: true }, { id: 611, available: true }] },
  "smart-fusion": { id: 2, variants: [{ id: 201, available: true }] },
  "sold-out-gift": { id: 7, variants: [{ id: 701, available: false }] },
  "lens": { id: 3, variants: [{ id: 301, available: true }] },
  "fusion-solo": { id: 8, variants: [{ id: 801, available: true }] },
  "upgrader": { id: 9, variants: [{ id: 901, available: true }] },
};
const stampsOf = {
  "live-air-4": [{ id: "camp_all", rewardMode: "all", gifts: ["gear-ring", "rod-ring"], giftIds: ["5", "6"], giftVariants: { 6: ["611"] }, giftQty: { 5: 1, 6: 1 }, triggerVariants: ["101"], endsLabel: "30 Nov" }],
  "smart-fusion": [{ id: "camp_pick", rewardMode: "choice", chooseCount: 1, gifts: ["sold-out-gift", "gear-ring"], giftIds: ["7", "5"], giftQty: { 7: 1, 5: 1 } }],
  "lens": [],
  "fusion-solo": [{ id: "camp_inc", included: true, rewardMode: "all", gifts: ["upgrader"], giftIds: ["9"], giftQty: { 9: 1 } }],
};
const byVariant = {};
for (const [handle, p] of Object.entries(products)) for (const v of p.variants) byVariant[v.id] = { handle, product_id: p.id };

// ---- fake cart server ----
let cart = [];
let keyN = 0;
const cartJson = () => ({ items: cart.map((l) => ({ ...l })), item_count: cart.reduce((a, l) => a + l.quantity, 0) });
const res = (obj, ok = true) => ({ ok, status: ok ? 200 : 422, json: async () => obj, text: async () => JSON.stringify(obj), clone() { return res(obj, ok); } });
function addLine(id, quantity, properties = {}) {
  const v = byVariant[id];
  const same = cart.find((l) => l.variant_id === id && JSON.stringify(l.properties) === JSON.stringify(properties));
  if (same) same.quantity += quantity;
  else cart.push({ key: `${id}:k${++keyN}`, variant_id: id, product_id: v.product_id, handle: v.handle, quantity, properties, product_title: v.handle.toUpperCase(), variant_title: "Default Title" });
}
function readBody(body) {
  if (typeof body === "string") return JSON.parse(body);
  // FormData-like
  const o = { properties: {} };
  body.forEach((val, k) => { const m = /^properties\[(.+)\]$/.exec(k); if (m) o.properties[m[1]] = val; else o[k] = val; });
  return o;
}
async function server(url, init = {}) {
  const u = new URL(url, "https://shop.test");
  const p = u.pathname;
  if (p === "/cart.js") return res(cartJson());
  if (p === "/cart/add.js") {
    const b = readBody(init.body);
    for (const it of b.items || [b]) addLine(Number(it.id), Number(it.quantity) || 1, it.properties || {});
    return res({ items: [] });
  }
  if (p === "/cart/change.js") {
    const b = readBody(init.body);
    const l = b.line ? cart[Number(b.line) - 1] : cart.find((x) => x.key === b.id);
    if (l) l.quantity = Number(b.quantity);
    cart = cart.filter((x) => x.quantity > 0);
    return res(cartJson());
  }
  if (p === "/cart/update.js") {
    const b = readBody(init.body);
    for (const [k, q] of Object.entries(b.updates || {})) { const l = cart.find((x) => x.key === k); if (l) l.quantity = Number(q); }
    cart = cart.filter((x) => x.quantity > 0);
    return res(cartJson());
  }
  let m = /^\/products\/([^/.]+)\.js$/.exec(p);
  if (m) return res(products[m[1]]);
  m = /^\/products\/([^/.]+)$/.exec(p);
  if (m) {
    const html = `<html><script type="application/json" data-cgp-gifts>${JSON.stringify(stampsOf[m[1]] || [])}</script></html>`;
    return { ok: true, text: async () => html, json: async () => ({}) };
  }
  return res({}, false);
}

// ---- fake page ----
function page({ ownProduct = null } = {}) {
  const store = new Map();
  const win = {
    fetch: server,
    ShopifyAnalytics: ownProduct ? { meta: { product: { variants: products[ownProduct].variants } } } : undefined,
    addEventListener() {},
    location: { pathname: ownProduct ? `/products/${ownProduct}` : "/collections/all", reload() {} },
  };
  const doc = {
    readyState: "complete",
    querySelector: (sel) => (sel === "script[data-cgp-gifts]" && ownProduct ? { textContent: "[]" } : null),
    querySelectorAll: () => [],
    getElementById: () => null,
    documentElement: {},
    head: { appendChild() {} },
    createElement: () => ({ classList: { add() {} }, appendChild() {} }),
  };
  const ss = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  class MO { observe() {} takeRecords() {} }
  const run = new Function("window", "document", "sessionStorage", "MutationObserver", "DOMParser", "location", "ShopifyAnalytics", SRC);
  run(win, doc, ss, MO, class {}, win.location, win.ShopifyAnalytics);
  return win;
}
const settle = () => new Promise((r) => setTimeout(r, 700));
const view = () => cart.map((l) => `${l.handle}:${l.variant_id} x${l.quantity}${l.properties._cgp_gift ? ` [gift ${l.properties._cgp_gift} for ${l.properties._cgp_main} per ${l.properties._cgp_per}]` : ""}`).join(" | ");
const qty = (vid, camp) => cart.filter((l) => l.variant_id === vid && (!camp || l.properties._cgp_gift === camp)).reduce((a, l) => a + l.quantity, 0);
const json = (o) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(o) });

const complete = async (n=1) => {
 cart=[];last='';
 const group={_cgp_grp:'kit-one',_cgp_bid:'sf-grip'};
 await win.fetch('/cart/add.js',json({items:[
  {id:301,quantity:n,properties:group},
  {id:201,quantity:n,properties:{...group,_addon_for:'lens'}},
  {id:801,quantity:n,properties:{...group,_addon_for:'lens'}},
  {id:501,quantity:n,properties:{...group,_addon_for:'lens',_cgp_free:'1',_cgp_bundle_gift:'1',_cgp_main:'301',_cgp_requires:'301,201,801'}}
 ]}));await settle();
};

const runtime={exports:{}};
new Function('module',fs.readFileSync(new URL('../extensions/addon-block/assets/shared-bundle-core.js',import.meta.url),'utf8'))(runtime);
const core=runtime.exports,P=n=>'gid://shopify/Product/'+n,V=n=>'gid://shopify/ProductVariant/'+n;
const catalogue=Object.fromEntries(Object.entries(products).map(([handle,p])=>[handle,{...p,handle,title:handle,variants:p.variants.map(v=>({...v,title:'Default Title',price:1000}))}]));
const source={id:8,handle:'fusion-solo',config:{groups:[{id:'shared',code:'KIT',title:'Shared kit',type:'bundle',discountPercent:0,mainVariantIds:[V(801)],accessories:[{productId:P(3),handle:'lens',variantIds:[V(301)]}],gifts:[{productId:P(5),handle:'gear-ring',variantIds:[V(501)]}],display:{enabled:true,products:[{id:P(3)}]}}]},gifts:stampsOf['fusion-solo']};
const win=page({ownProduct:'lens'});let passed=0;
async function buy(quantity,decline=false){cart=[];const q=core.quote(source,catalogue,'shared','3',{quantity,decline});await win.fetch('/cart/add.js',json({items:core.plan(q,'shared-instance')}));await settle();}
await buy(2);assert.deepEqual([qty(801),qty(301),qty(501),qty(901)],[2,2,2,2]);passed++;
await win.fetch('/cart/change.js',json({id:cart.find(l=>l.variant_id===801).key,quantity:3}));await settle();assert.deepEqual([qty(801),qty(301),qty(501),qty(901)],[3,3,3,3]);passed++;
await buy(2,true);assert.deepEqual([qty(801),qty(301),qty(501),qty(901)],[2,2,0,2]);assert.ok(cart.find(l=>l.variant_id===801).properties['_KitBundle gift selection']);passed++;
await win.fetch('/cart/change.js',json({id:cart.find(l=>l.variant_id===801).key,quantity:0}));await settle();assert.deepEqual([qty(801),qty(301),qty(501),qty(901)],[0,0,0,0]);passed++;
console.log('Passed shared planner + actual cart guard cases:',passed);
