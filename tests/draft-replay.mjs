// Run with the 14 Dec storefront audit directory as the first argument.
import fs from "node:fs";
import assert from "node:assert/strict";
import {
  search,
  selectedParts,
  buildLines,
  tail,
} from "../extensions/draft-kitbundle/src/kits.js";
import { run } from "../extensions/addon-discount/src/run.js";
const root = process.argv[2];
const read = (p) => JSON.parse(fs.readFileSync(root + "/" + p, "utf8"));
const products = new Map(),
  variants = new Map();
for (const file of fs
  .readdirSync(root + "/fixtures/products")
  .filter((f) => f.endsWith(".json"))) {
  const p = read("fixtures/products/" + file);
  const id = "gid://shopify/Product/" + p.id;
  const product = {
    id,
    title: p.title,
    handle: p.handle,
    status: "ACTIVE",
    variants: {
      nodes: p.variants.map((v) => ({
        ...v,
        price: v.price / 100,
        id: "gid://shopify/ProductVariant/" + v.id,
        inventoryItem: { tracked: true },
        inventoryPolicy: v.available ? "CONTINUE" : "DENY",
        sellableOnlineQuantity: 0,
      })),
    },
  };
  products.set(id, product);
  for (const v of product.variants.nodes) variants.set(v.id, { v, product });
}
for (const file of fs
  .readdirSync(root + "/fixtures")
  .filter((f) => /^catalog.*json$/.test(f))) {
  const data = read("fixtures/" + file);
  Object.assign(products.get("gid://shopify/Product/" + data.productId), {
    config: { jsonValue: data.config },
    stamp: { jsonValue: data.gifts },
  });
}
const cases = read("plan-verification.json").plans.filter((x) =>
  /^(SF|LA)/.test(x.choice),
);
assert.equal(cases.length, 48);
for (const { choice, qty, decline, total, items } of cases) {
  const kit = search([...products.values()], choice)[0];
  assert.equal(kit.g.code, choice);
  const lines = buildLines(
    kit,
    selectedParts(kit, products, { decline }),
    qty,
    "group",
    () => String(Math.random()),
  );
  const expected = items.map(({ id, quantity, properties }) => ({
    id,
    quantity,
    properties: {
      ...properties,
      ...(properties._cgp_grp ? { _cgp_grp: "group" } : {}),
    },
  }));
  const actual = lines.map((l) => ({
    id: Number(tail(l.variantId)),
    quantity: l.quantity,
    properties: Object.fromEntries(
      l.customAttributes.map((a) => [a.key, a.value]),
    ),
  }));
  const byId = (a, b) => a.id - b.id;
  assert.deepEqual(actual.sort(byId), expected.sort(byId), choice);
  const cart = {
    lines: lines.map((l) => {
      const { product: p, v } = variants.get(l.variantId);
      const result = {
        id: l.uuid,
        quantity: l.quantity,
        cost: { amountPerQuantity: { amount: String(v.price) } },
        merchandise: {
          __typename: "ProductVariant",
          id: v.id,
          product: {
            id: p.id,
            addonConfig: { value: JSON.stringify(p.config?.jsonValue) },
            giftTrigger: { value: JSON.stringify(p.stamp?.jsonValue) },
          },
        },
      };
      for (const [field, key] of Object.entries({
        cgpGrp: "_cgp_grp",
        cgpFor: "_addon_for",
        cgpFree: "_cgp_free",
        cgpLo: "_cgp_lo",
        cgpBid: "_cgp_bid",
        cgpGift: "_cgp_gift",
      })) {
        const attr = l.customAttributes.find((a) => a.key === key);
        if (attr) result[field] = { value: attr.value };
      }
      return result;
    }),
  };
  const { discounts } = run({
    shop: { localTime: { date: "2026-12-14" } },
    discountNode: {},
    cart,
  });
  let sum = 0;
  for (const line of cart.lines) {
    const cents =
      Math.round(Number(line.cost.amountPerQuantity.amount) * 100) *
      line.quantity;
    const val = discounts.find((d) =>
      d.targets.some((t) => t.cartLine?.id === line.id),
    )?.value;
    const off = val?.fixedAmount
      ? Math.round(val.fixedAmount.amount * 100)
      : Math.round((cents * Number(val?.percentage?.value || 0)) / 100);
    sum += cents - off;
  }
  assert.equal(sum, total, choice);
}
console.log(
  cases.length,
  "storefront plans match, including IDs, quantities, tags and Function prices",
);
