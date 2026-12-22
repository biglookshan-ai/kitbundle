import { describe, it, expect } from "vitest";
import {
  batchOf,
  batches,
  batchRows,
  targetCode,
  sameBatch,
  groupProducts,
  giftType,
  giftSearch,
  nestedParts,
} from "./grouping";
import { rows, products, inspect, makeCampaign, gid } from "./catalog.server";
import { diagnosis, exactEntry } from "./model";
const by = (code: string) => rows.find((r) => products[r.id].code === code)!;

const lamp = by("534721");
function fakeAdmin(change = "") {
  const choices = lamp.free.map((g) => products[g.id]);
  return {
    graphql: async (_q: string, args?: { variables: { ids: string[] } }) => {
      if (_q.includes("MigrationOwners"))
        return Response.json({
          data: {
            nodes: [],
            productVariants: {
              pageInfo: { hasNextPage: false },
              nodes: [
                {
                  id: gid(lamp.id),
                  barcode: "534721",
                  product: {
                    id: "gid://shopify/Product/" + products[lamp.id].product,
                    status: "ACTIVE",
                  },
                },
              ],
            },
          },
        });
      const nodes = args!.variables.ids.map((full) => {
        const id = full.split("/").pop()!,
          set = lamp.giftSets!.find((s) => s.id === id);
        const v = set || products[id];
        const value = JSON.stringify(
          choices
            .map((x, i) => ({
              sku: x.sku,
              handle: change === "handle" && i === 0 ? "wrong" : x.handle,
              quantity: i === 0 && change === "qty" ? 2 : 1,
            }))
            .reverse(),
        );
        return {
          id: full,
          title: "Basic",
          sku: "sku" in v ? v.sku : v.code,
          barcode: v.code,
          price: "10",
          inventoryQuantity: 10,
          inventoryPolicy: "DENY",
          inventoryItem: { tracked: true },
          productVariantComponents: { nodes: [] },
          product: {
            id: "gid://shopify/Product/" + v.product,
            title: "Test",
            handle: v.handle,
            status: "ACTIVE",
            onlineStoreUrl: "https://example.com",
          },
          legacy:
            set || (change === "nested" && id === choices[0].id)
              ? { value }
              : null,
        };
      });
      return Response.json({ data: { nodes, shop: { currencyCode: "GBP" } } });
    },
  };
}
describe("migration grouping", () => {
  it("separates the original batches and rejects mixed batches", () => {
    const groups = batches.map((b) => batchRows(rows, b.id));
    expect(groups.map((g) => g.length)).toEqual([65, 6, 37]);
    expect(groups.map((g) => g.filter((x) => x.scope).length)).toEqual([
      19, 6, 25,
    ]);
    expect(groups.map((g) => products[g[0].id].code)).toEqual([
      "PK3130",
      "534723",
      "PK2036",
    ]);
    expect(
      groups
        .flatMap((g) => groupProducts(g, products))
        .map((g) => g[0])
        .every((r) => r.scope),
    ).toBe(true);
    expect(new Set(groups.flat().map((r) => r.id)).size).toBe(rows.length);
    expect(groups.every(sameBatch)).toBe(true);
    expect(sameBatch([by("PK2211"), by("PK2036")])).toBe(false);
    expect(sameBatch([lamp, by("PK2036")])).toBe(false);
    expect(targetCode(by("PK2211"), products)).toBe("PK2211");
    expect(targetCode(by("PK2036"), products)).toBe("533640");
    expect(targetCode(lamp, products)).toBe("534721");
    expect(batchOf({ ...lamp, paid: [{ id: "x", q: 2 }] })).toBe("kit");
  });
  it("keeps linked siblings together even when the list is reordered", () => {
    const groups = groupProducts([...rows].reverse(), products);
    expect(groups).toHaveLength(50);
    expect(groups.filter((g) => g.length > 1)).toHaveLength(26);
    expect(Math.max(...groups.map((g) => g.length))).toBe(20);
    expect(groups.flat().length).toBe(108);
  });
  it("groups by gift units and searches both set and component codes", () => {
    expect(
      ["one", "repeated", "different"].map(
        (k) => rows.filter((x) => giftType(x) === k).length,
      ),
    ).toEqual([50, 34, 24]);
    expect(giftSearch(lamp, products)).toEqual(
      expect.arrayContaining(["PK1963", "534794", "534795"]),
    );
    const gifts = rows.flatMap((x) => x.free);
    expect(new Set(gifts.map((x) => products[x.id].code)).size).toBe(12);
    expect(gifts.reduce((n, x) => n + x.q, 0)).toBe(327);
    expect(nestedParts(by("PK3334"), products)).toHaveLength(0);
    expect(
      nestedParts(
        { ...lamp, free: [{ id: by("PK3334").id, q: 1 }] },
        products,
      )[0].role,
    ).toBe("赠品");
  });
  it("verifies both PK1963 pages via SKU and handle and issues only the two component variants", async () => {
    const f = await inspect(fakeAdmin(), lamp);
    expect(f.setChecks).toEqual({
      "40075616780367": true,
      "40075606851663": true,
    });
    expect(diagnosis(lamp, f, products).issues).toEqual([]);
    const c = makeCampaign(lamp, f);
    expect(c.triggerProducts[0].variantIds).toEqual([gid("39783354269775")]);
    expect(c.giftProducts.map((g) => [g.variantIds, g.qty])).toEqual([
      [[gid("40075606818895")], 1],
      [[gid("40075607015503")], 1],
    ]);
    expect(c.presentation).toBe("gift");
    const items = lamp.free.map((g) => f.products[g.id]);
    const entry = {
      id: c.id,
      triggerVariants: [lamp.id],
      rewardMode: "all",
      giftIds: items.map((v) => v.product),
      gifts: items.map((v) => v.handle),
      giftVariants: Object.fromEntries(items.map((v) => [v.product, [v.id]])),
      giftQty: Object.fromEntries(items.map((v) => [v.product, 1])),
    };
    f.entries = [entry];
    expect(exactEntry(lamp, f)).toBe(true);
    entry.giftIds.reverse();
    expect(exactEntry(lamp, f)).toBe(false);
  });
  it("blocks duplicate, missing, non-numeric, mismatched and bundled gifts when building a campaign", async () => {
    const f = await inspect(fakeAdmin(), lamp);
    const g = lamp.free[0];
    expect(() => makeCampaign({ ...lamp, free: [g, g] }, f)).toThrow();
    for (const patch of [
      { code: "PK1963" },
      { code: "123" },
      { native: true },
      { legacyChild: true },
    ]) {
      const b = structuredClone(f);
      Object.assign(b.products[g.id], patch);
      expect(() => makeCampaign(lamp, b)).toThrow();
    }
    delete f.products[g.id];
    expect(() => makeCampaign(lamp, f)).toThrow();
  });
  it.each(["qty", "handle", "nested"])(
    "stops unsafe %s changes",
    async (change) => {
      const f = await inspect(fakeAdmin(change), lamp);
      expect(diagnosis(lamp, f, products).issues.length).toBeGreaterThan(0);
    },
  );
});
