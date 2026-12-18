import { describe, expect, it } from "vitest";
import {
  buildPacking,
  emptyPacking,
  normalizeDisplay,
  normalizePacking,
  validateDisplay,
} from "./bundle-presentation";

const p = (id: number) => ({
  id: `gid://shopify/Product/${id}`,
  title: `Product ${id}`,
  handle: `product-${id}`,
});
describe("manual shared bundle membership", () => {
  it("does not automatically enable sharing or add all member pages", () => {
    expect(normalizeDisplay(undefined)).toEqual({
      enabled: false,
      products: [],
    });
    const selected = normalizeDisplay({ enabled: true, products: [p(1)] });
    expect(selected.products).toEqual([p(1)]);
    expect(validateDisplay(selected, [p(1), p(2)])).toEqual([]);
    expect(
      validateDisplay(normalizeDisplay({ enabled: true, products: [p(3)] }), [
        p(1),
        p(2),
      ]),
    ).toHaveLength(1);
  });
  it("requires an explicit page and rejects duplicate or invalid identities", () => {
    expect(
      validateDisplay(normalizeDisplay({ enabled: true }), [p(1)]),
    ).toHaveLength(1);
    expect(
      normalizeDisplay({
        enabled: false,
        products: [p(1), p(1), { id: "external" }],
      }).products,
    ).toEqual([p(1)]);
  });
});
describe("packing lists", () => {
  it("retains manufacturer packaging separately and uses final gift quantities", () => {
    const doc = normalizePacking({
      enabled: true,
      items: [{ id: "battery", title: "Battery", quantity: 2 }],
    });
    const selected = [
      { variantId: "gear", title: "Gear Ring", quantity: 4, included: false },
      { variantId: "clamp", title: "Rod Clamp", quantity: 2, included: true },
    ];
    const pack = buildPacking(doc, selected, 2);
    expect(pack.items[0].quantity).toBe(4);
    expect(pack.gifts[0].quantity).toBe(4);
    expect(pack.included[0].quantity).toBe(2);
    const declined = buildPacking(
      doc,
      selected.filter((item) => item.included),
      2,
    );
    expect(declined.gifts).toEqual([]);
    expect(declined.included[0].quantity).toBe(2);
  });
  it("accepts image links without allowing active URLs or credentials", () => {
    const doc = normalizePacking({
      images: [
        { url: "javascript:alert(1)" },
        { url: "https://user:secret@example.com/a.png" },
        { url: "https://cdn.shopify.com/a.png", alt: "Kit" },
      ],
    });
    expect(doc.images).toEqual([
      { url: "https://cdn.shopify.com/a.png", alt: "Kit", caption: "" },
    ]);
    expect(emptyPacking().enabled).toBe(false);
  });
});
