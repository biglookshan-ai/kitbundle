import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, it, expect } from "vitest";
import { compute } from "../extensions/addon-discount/src/run.js";
const module = { exports: {} };
runInNewContext(
  readFileSync(
    new URL(
      "../extensions/addon-block/assets/shared-bundle-core.js",
      import.meta.url,
    ),
    "utf8",
  ),
  { module, Date, Intl, Math, Set, globalThis: {} },
);
const core = module.exports;
const P = (n) => `gid://shopify/Product/${n}`,
  V = (n) => `gid://shopify/ProductVariant/${n}`;
const product = (id, handle, price, variant) => ({
  id,
  handle,
  title: handle,
  variants: [{ id: variant, title: "Default Title", price, available: true }],
});
const products = {
  fusion: product(1, "fusion", 18900, 11),
  motor: product(2, "motor", 8600, 21),
  gift: product(3, "gift", 500, 31),
  clamp: product(4, "clamp", 0, 41),
  ring: product(5, "ring", 1500, 51),
};
const group = {
  id: "shared",
  code: "KIT",
  title: "Full kit",
  type: "bundle",
  roundBundlePerUnit: true,
  discountPercent: 0,
  mainVariantIds: [V(11)],
  accessories: [{ productId: P(2), handle: "motor", variantIds: [V(21)] }],
  gifts: [
    { productId: P(3), handle: "gift", variantIds: [V(31)] },
    { productId: P(4), handle: "clamp", variantIds: [V(41)], included: true },
  ],
  display: { enabled: true, products: [{ id: P(2) }] },
};
const source = {
  id: 1,
  handle: "fusion",
  config: { version: 1, groups: [group] },
  gifts: [
    {
      id: "camp",
      kind: "gift",
      rewardMode: "all",
      triggerVariants: ["11"],
      gifts: ["ring"],
      giftIds: ["5"],
      giftQty: { 5: 2 },
    },
  ],
};
const quote = (state = {}, s = source, p = products, now = Date.now()) =>
  core.quote(s, p, "shared", "2", state, now);
describe("canonical shared bundle planning", () => {
  it("buys the canonical main and all paid parts rather than the viewed motor alone", () => {
    const q = quote({ quantity: 2 }),
      items = core.plan(q, "instance");
    expect(items.slice(0, 2).map((i) => [i.id, i.quantity])).toEqual([
      [11, 2],
      [21, 2],
    ]);
    expect(items[0].properties).toMatchObject({
      _cgp_bid: "shared",
      _cgp_grp: "instance",
    });
    expect(q.price).toBe(55e3);
    expect(items.find((i) => i.id === 51).quantity).toBe(4);
    expect(items.find((i) => i.id === 41).properties._cgp_requires).toBe(
      "11,21",
    );
  });
  it("uses a native kit member as a display page without adding that viewed product again", () => {
    const s = structuredClone(source);
    s.config.groups[0].display.products = [{ id: P(9) }];
    const q = core.quote(s, products, "shared", "9", {});
    const items = core.plan(q, "native-owner");
    expect(items.slice(0, 2).map((i) => i.id)).toEqual([11, 21]);
    expect(items.some((i) => i.id === 9 || i.id === 91)).toBe(false);
  });
  it("declines optional gifts, retains Included and records the explicit choice on the canonical paid main", () => {
    const q = quote({ quantity: 2, decline: true }),
      items = core.plan(q, "instance");
    expect(items.map((i) => i.id)).toEqual([11, 21, 41]);
    expect(items[0].properties["_KitBundle gift selection"]).toContain(
      "No thanks",
    );
    expect(core.selection(q, "2").gifts).toMatchObject([
      { variantId: "41", quantity: 2, included: true },
    ]);
  });
  it("does not allow another product page, disabled sharing, missing variants or an expired offer", () => {
    expect(() => core.quote(source, products, "shared", "9")).toThrow(
      "no longer offered",
    );
    expect(() => quote({ variants: { main: "99" } })).toThrow(
      "no longer offered",
    );
    const s = structuredClone(source);
    s.config.groups[0].display.enabled = false;
    expect(() => quote({}, s)).toThrow("no longer offered");
    s.config.groups[0].display.enabled = true;
    s.config.groups[0].limited = {
      enabled: true,
      mode: "end",
      endsAt: "2026-12-01T00:00:00Z",
    };
    expect(() => quote({}, s, products, Date.parse("2026-12-18"))).toThrow(
      "ended",
    );
  });
  it("rejects unavailable required parts while allowing sold-out optional gifts to be declined", () => {
    const p = structuredClone(products);
    p.gift.variants[0].available = false;
    expect(() => core.plan(quote({}, source, p))).toThrow("unavailable");
    expect(core.plan(quote({ decline: true }, source, p))).toHaveLength(3);
    p.clamp.variants[0].available = false;
    expect(() => core.plan(quote({ decline: true }, source, p))).toThrow(
      "unavailable",
    );
  });
  it("keeps the complete-bundle gift valid under the actual discount Function and rejects an incomplete paid set", () => {
    const q = quote({ quantity: 2 }),
      items = core.plan(q, "instance");
    const lines = items
      .filter((i) => i.id !== 51)
      .map((i, index) => ({
        id: "line" + index,
        quantity: i.quantity,
        cgpGrp: { value: i.properties._cgp_grp },
        cgpBid: { value: i.properties._cgp_bid },
        cgpFor: { value: i.properties._addon_for },
        cgpFree: { value: i.properties._cgp_free },
        cost: { amountPerQuantity: { amount: "23" } },
        merchandise: {
          __typename: "ProductVariant",
          id: V(i.id),
          product: {
            id: P(i.id === 11 ? 1 : i.id === 21 ? 2 : i.id === 31 ? 3 : 4),
            ...(i.id === 11
              ? { addonConfig: { value: JSON.stringify(source.config) } }
              : {}),
          },
        },
      }));
    const input = (ls) => ({
      shop: { localTime: { date: "2026-12-18" } },
      cart: { lines: ls },
      discountNode: {},
    });
    const result = compute(input(lines));
    expect(
      result.discounts
        .filter((d) => d.value.percentage?.value === "100.0")
        .map((d) => d.targets[0].cartLine.quantity),
    ).toEqual([2, 2]);
    expect(
      compute(input(lines.filter((l) => l.merchandise.id !== V(21)))).discounts,
    ).toEqual([]);
  });
  it("supports required multi-gift choices without silently checking extra gifts", () => {
    const s = structuredClone(source);
    s.gifts[0] = {
      id: "choice",
      kind: "gift",
      rewardMode: "choice",
      chooseCount: 2,
      gifts: ["ring", "gift", "clamp"],
      giftIds: ["5", "3", "4"],
    };
    const q = quote({}, s);
    expect(q.giftGroups[0].selected).toHaveLength(2);
    const partial = quote(
      { choices: { "campaign:choice": ["campaign:choice:5"] } },
      s,
    );
    expect(partial.complete).toBe(false);
    expect(() => core.plan(partial)).toThrow("unavailable");
  });
});
