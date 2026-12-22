import { scopeFor, compatible } from "./sharing.server";
import { describe, expect, it, vi } from "vitest";
import { canAccess, pageForPath, type WorkspaceActor } from "../team/policy";
import {
  withGifts,
  draftHeading,
  giftHeading,
  pendingCart,
  blank,
  difference,
  legacyLink,
  campaignLink,
  signature,
  campId,
  diagnosis,
  exactEntry,
  type Facts,
  type Inventory,
  type Row,
} from "./model";
import { makeCampaign, rows, products, scanCatalog } from "./catalog.server";
import {
  compareCart,
  cartCheck,
  refusal,
  cartLane,
  CartUnavailable,
} from "./cart.server";
import { ensureOwner, requireClean } from "./workflow.server";
vi.mock("../models/gift-campaign.server", () => ({
  saveCampaign: vi.fn(),
  getCampaign: vi.fn(),
  resyncAll: vi.fn(),
}));
vi.mock("../db.server", () => ({ default: {} }));
const actor: WorkspaceActor = {
  id: "staff",
  name: "Sam",
  role: "editor",
  avatar: "",
  pages: ["migration"],
};
const row: Row = {
  id: "1",
  scope: true,
  lines: [2],
  paid: [{ id: "2", q: 1 }],
  free: [{ id: "3", q: 2 }],
};
function part(id: string): Inventory {
  return {
    id,
    product: "10" + id,
    code: id === "1" ? "PK1" : "53000" + id,
    variant: "Default Title",
    title: "Item " + id,
    handle: "item-" + id,
    sku: id,
    price: 1000,
    image: "",
    online: true,
    tracked: true,
    policy: "DENY",
    protected: false,
    native: false,
    status: "ACTIVE",
    qty: 3,
    old: [],
  };
}
function setOwner(f: Facts, main: string, child: string, transferred = false) {
  const v = f.products[transferred ? main : child];
  const owner = {
    code: f.products[child].code,
    id: v.id,
    product: v.product,
    status: transferred ? "ACTIVE" : "DRAFT",
  };
  f.ownership = {
    code: owner.code,
    owners: [owner],
    child: transferred ? null : owner,
    refs: [],
    incomplete: false,
  };
}
function before(): Facts {
  return {
    at: "",
    currency: "GBP",
    products: {
      1: { ...part("1"), old: [...row.free, ...row.paid] },
      2: part("2"),
      3: part("3"),
    },
    entries: [{ id: "deal", kind: "deal", pct: 10 }],
  };
}
const stamp = {
  id: campId("1"),
  rewardMode: "all",
  triggerVariants: ["1"],
  giftIds: ["103"],
  giftVariants: { 103: ["3"] },
  gifts: ["item-3"],
  giftQty: { 103: 2 },
};
describe("migration", () => {
  it("limits the team page, other owners and stale saves", () => {
    expect(pageForPath("/app/migration")).toBe("migration");
    expect(canAccess(actor, "gifts", true)).toBe(false);
    expect(canAccess({ ...actor, pages: ["gifts"] }, "migration")).toBe(false);
    const job = { stage: "todo" as const };
    expect(() =>
      ensureOwner({ ...actor, role: "viewer" }, job, "a", "a"),
    ).toThrow();
    expect(() => ensureOwner(actor, job, "a", "b")).toThrow();
    expect(() =>
      ensureOwner(actor, { ...job, owner: { id: "b", name: "B" } }, "a", "a"),
    ).toThrow();
    expect(() => ensureOwner(actor, job, "a", "a")).not.toThrow();
  });
  it("maps the 102 confirmed legacy variants and leaves the six unmatched rows unlinked", () => {
    expect(rows.filter((r) => legacyLink(r))).toHaveLength(102);
    expect(
      rows
        .filter((r) => !legacyLink(r))
        .map((r) => products[r.id].code)
        .sort(),
    ).toEqual(["534721", "534723", "534724", "534725", "534726", "540340"]);
    expect(
      legacyLink(rows.find((r) => products[r.id].code === "PK2036")!),
    ).toBe("https://bundles.app/bundles/32688407347279");
    expect(legacyLink({ ...row, id: "../other" })).toBeNull();
  });
  it("links only to the verified campaign for this row, never to a generic product or demo", () => {
    const job = { stage: "active" as const, campaign: campId("1") };
    expect(campaignLink("1", job, true)).toBe("/app/gifts/camp_cgp_free_1");
    expect(campaignLink("2", job, true)).toBeNull();
    expect(campaignLink("1", job, true, true)).toBeNull();
    expect(campaignLink("1", job, false)).toBeNull();
    expect(campaignLink("1", { ...job, stage: "prepared" }, true)).toBeNull();
  });
  it("uses every gift with exact quantities and variant scope, never Included", () => {
    const f = before(),
      c = makeCampaign(row, f, f.products);
    expect(c).toMatchObject({
      presentation: "gift",
      kind: "gift",
      rewardMode: "all",
      allProducts: false,
      triggerProducts: [{ variantIds: ["gid://shopify/ProductVariant/1"] }],
      giftProducts: [
        { qty: 2, variantIds: ["gid://shopify/ProductVariant/3"] },
      ],
    });
  });
  it("retains source components and restores the three missing EF quantities", () => {
    expect(rows).toHaveLength(108);
    expect(rows.filter((r) => r.scope)).toHaveLength(50);
    expect(rows.filter((r) => r.paid.length)).toHaveLength(102);
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
    for (const r of rows) {
      const ids = [r, ...r.free, ...r.paid].map((v) => v.id);
      expect(ids.every((k) => !!products[k])).toBe(true);
      expect(new Set(ids).size).toBe(ids.length);
      expect(new Set(r.free.map((g) => products[g.id].product)).size).toBe(
        r.free.length,
      );
      if (["PK2211", "PK2212", "PK2214"].includes(products[r.id].code))
        expect(r.free.find((g) => products[g.id].code === "538797")?.q).toBe(2);
    }
  });
  it("fails closed when the batch read is incomplete", async () => {
    await expect(
      scanCatalog({
        graphql: async () =>
          Response.json({ data: { shop: { currencyCode: "GBP" }, nodes: [] } }),
      }),
    ).rejects.toThrow("查询不完整");
  });
  it("blocks full PK deletion, price drift, unfinished old cleanup and deal loss", () => {
    const r = rows[0],
      f = before();
    f.products = Object.fromEntries(
      [r, ...r.paid, ...r.free].map((v) => [
        v.id,
        { ...part(v.id), ...products[v.id] },
      ]),
    );
    f.products[r.id].old = [...r.paid, ...r.free];
    setOwner(f, r.id, r.paid[0].id);
    const job = { stage: "prepared" as const, before: structuredClone(f) };
    expect(() => requireClean(r, job, f, false)).toThrow("转码");
    f.products[r.id].old = [];
    expect(() => requireClean(r, job, f, false)).toThrow();

    f.products[r.id].code = "531111";
    expect(() => requireClean(r, job, f, false)).toThrow();
    f.products[r.id].code = products[r.paid[0].id].code;
    expect(() => requireClean(r, job, f, false)).toThrow();
    const oldChild = f.ownership!.child!;
    setOwner(f, r.id, r.paid[0].id, true);
    f.ownership!.owners.push(oldChild);
    expect(() => requireClean(r, job, f, false)).toThrow("多个商品链接");
    f.ownership!.owners.pop();
    expect(() => requireClean(r, job, f, false)).not.toThrow();
    expect(makeCampaign(r, f).triggerProducts[0].variantIds).toEqual([
      "gid://shopify/ProductVariant/" + r.id,
    ]);

    f.products[r.id].price++;
    expect(() => requireClean(r, job, f, false)).toThrow();
    f.products[r.id].price--;
    f.entries = [];
    expect(() => requireClean(r, job, f, false)).toThrow();
  });
  it("requires all remaining parts and the original PK for multi-item kits", () => {
    const r = rows.find((r) => products[r.id].code === "PK2211")!;
    const f = before();
    f.products = Object.fromEntries(
      [r, ...r.free].map((v) => [v.id, { ...part(v.id), ...products[v.id] }]),
    );
    const main = f.products[r.id];
    main.old = r.paid;
    expect(diagnosis(r, f, products).clean).toBe(true);
    main.old = r.paid.slice(1);
    expect(diagnosis(r, f, products).clean).toBe(false);
    main.old = [];
    main.code = products[r.paid[0].id].code;
    expect(diagnosis(r, f, products).clean).toBe(false);
    expect(diagnosis(r, f, products).issues.length).toBeGreaterThan(0);
  });
  it("accepts only a matching live stamp and ignores sibling rollouts", () => {
    const f = before(),
      sig = signature(row, f);
    const base = structuredClone(f.products);
    f.products[1].old = row.paid;
    expect(diagnosis(row, f, base).clean).toBe(false);
    f.products[1].old = [];
    f.products[1].code = base[2].code;
    setOwner(f, "1", "2", true);
    f.entries.push({ ...stamp, id: "sibling", triggerVariants: ["4"] }, stamp);
    expect(signature(row, f)).toBe(sig);
    expect(exactEntry(row, f)).toBe(true);
    expect(diagnosis(row, f, base, true).issues).toEqual([]);
    for (const patch of [
      { included: true },
      { triggerVariants: [] },
      { giftQty: { 103: 1 } },
      { giftVariants: { 103: ["4"] } },
    ]) {
      f.entries[2] = { ...stamp, ...patch };
      expect(exactEntry(row, f)).toBe(false);
    }
  });
  it("blocks draft, unprotected zero price and insufficient gifts", () => {
    const f = before();
    setOwner(f, "1", "2");
    Object.assign(f.products[3], { status: "DRAFT", price: 0, qty: 1 });
    expect(diagnosis(row, f, f.products).issues).toEqual([
      expect.stringContaining("上架及单卖保护"),
      expect.stringContaining("库存不足"),
    ]);
  });
});
describe("isolated cart readback", () => {
  const main = {
    variant_id: 1,
    quantity: 2,
    final_line_price: 2000,
    product_title: "main",
  };
  const gift = {
    variant_id: 3,
    quantity: 4,
    final_line_price: 0,
    product_title: "gift",
    properties: {
      _cgp_main: "1",
      _cgp_gift: campId("1"),
      _cgp_per: "2",
      "Free gift": "with main",
    },
  };
  const cart = { items: [main, gift], currency: "GBP", total_price: 2000 };
  it("accepts only the shared campaign tag and reports the price gap", () => {
    const r = { ...row, campaign: campId("7") };
    expect(() => compareCart(r, before(), "yes", 2, cart)).toThrow();
    const shared = {
      ...gift,
      properties: { ...gift.properties, _cgp_gift: campId("7") },
    };
    expect(
      compareCart(r, before(), "yes", 2, { ...cart, items: [main, shared] })
        .total,
    ).toBe(2000);
    expect(() =>
      compareCart(r, before(), "yes", 2, { ...cart, total_price: 2500 }),
    ).toThrow(/£20.00.*GBP 25.00/);
  });
  it("checks FREE identity, line amount and per-main quantity", () => {
    const check = (g: typeof gift) =>
      compareCart(row, before(), "yes", 2, { ...cart, items: [main, g] });
    expect(check(gift).lines[1].qty).toBe(4);
    for (const g of [
      { ...gift, quantity: 2 },
      { ...gift, final_line_price: 1 },
      { ...gift, properties: { ...gift.properties, _cgp_main: "9" } },
      { ...gift, properties: { ...gift.properties, _cgp_inc: "1" } },
    ])
      expect(() => check(g)).toThrow();
  });
  it("distinguishes a refusal from an old main-only cart", () => {
    const c = { ...cart, items: [main] };
    expect(compareCart(row, before(), "old", 2, c).total).toBe(2000);
    expect(() => compareCart(row, before(), "no", 2, c)).toThrow();
    expect(
      compareCart(row, before(), "no", 2, {
        ...cart,
        items: [
          { ...main, properties: { "_KitBundle gift selection": refusal } },
        ],
      }).lines[0].role,
    ).toBe("No thanks");
  });
});
describe("Storefront API migration carts", () => {
  const fresh = () =>
    Response.json({
      data: {
        cartCreate: {
          cart: {
            id: "test-secret",
            totalQuantity: 1,
            cost: { totalAmount: { amount: "10.00", currencyCode: "GBP" } },
            lines: {
              pageInfo: { hasNextPage: false },
              nodes: [
                {
                  id: "line",
                  quantity: 1,
                  attributes: [],
                  merchandise: {
                    id: "gid://shopify/ProductVariant/1",
                    product: { title: "Kit" },
                  },
                  cost: {
                    totalAmount: { amount: "10.0", currencyCode: "GBP" },
                  },
                },
              ],
            },
          },
          warnings: [],
          userErrors: [],
        },
      },
    });
  const removed = (quantity = 0) =>
    Response.json({
      data: {
        cartLinesRemove: {
          cart: { totalQuantity: quantity, lines: { nodes: [] } },
          userErrors: [],
        },
      },
    });
  it("validates the cart and clears the specific line without cookies or persisted keys", async () => {
    const requests: RequestInit[] = [];
    const receipt = await cartCheck(
      row,
      before(),
      "old",
      1,
      async (_, init) => {
        requests.push(init!);
        return requests.length === 1 ? fresh() : removed();
      },
      cartLane(0),
    );
    expect(receipt.total).toBe(1000);
    expect(JSON.stringify(receipt)).not.toContain("test-secret");
    expect(requests).toHaveLength(2);
    expect(new Headers(requests[0].headers).has("cookie")).toBe(false);
    expect(JSON.parse(String(requests[1].body)).variables).toEqual({
      id: "test-secret",
      lineIds: ["line"],
    });
  });
  it("respects Retry-After and retries only cleanup on 429, never adding twice", async () => {
    vi.useFakeTimers();
    try {
      const times: number[] = [];
      const t = Date.now();
      const transport: typeof fetch = async () => {
        times.push(Date.now() - t);
        return times.length === 1
          ? fresh()
          : times.length === 2
            ? new Response(null, {
                status: 429,
                headers: { "Retry-After": "8" },
              })
            : removed();
      };
      const check = cartCheck(
        row,
        before(),
        "old",
        1,
        transport,
        cartLane(1000),
      );
      await vi.runAllTimersAsync();
      expect((await check).total).toBe(1000);
      expect(times).toEqual([0, 1000, 9000]);
    } finally {
      vi.useRealTimers();
    }
  });
  it("shares pacing across concurrent checks and retries GraphQL throttling", async () => {
    vi.useFakeTimers();
    try {
      const times: number[] = [];
      const t = Date.now(),
        lane = cartLane(1000);
      const transport: typeof fetch = async (_, init) => {
        times.push(Date.now() - t);
        return times.length === 1
          ? Response.json({ errors: [{ extensions: { code: "THROTTLED" } }] })
          : String(init?.body).includes("cartCreate")
            ? fresh()
            : removed();
      };
      const checks = [1, 2].map(() =>
        cartCheck(row, before(), "old", 1, transport, lane),
      );
      await vi.runAllTimersAsync();
      expect(await Promise.all(checks)).toHaveLength(2);
      expect(times).toEqual([0, 5000, 6000, 7000, 8000]);
    } finally {
      vi.useRealTimers();
    }
  });
  it("does not retry an uncertain cart creation, leak a key or claim success on failed cleanup", async () => {
    const transport = vi.fn(async () => {
      throw Error("test-secret");
    });
    await expect(
      cartCheck(row, before(), "old", 1, transport, cartLane(0)),
    ).rejects.toThrow("连接购物车");
    expect(transport).toHaveBeenCalledTimes(1);
    let calls = 0;
    await expect(
      cartCheck(
        row,
        before(),
        "old",
        1,
        async () => (++calls === 1 ? fresh() : removed(1)),
        cartLane(0),
      ),
    ).rejects.toThrow(CartUnavailable);
    expect(calls).toBe(2);
  });
  it("does not suppress a genuine price error if cleanup also fails", async () => {
    const f = before();
    f.products["1"].price = 501;
    let calls = 0;
    await expect(
      cartCheck(
        row,
        f,
        "old",
        1,
        async () => (++calls === 1 ? fresh() : removed(1)),
        cartLane(0),
      ),
    ).rejects.toThrow(/总额.*清空/);
    expect(calls).toBe(2);
  });
  it("recognizes earlier throttling without ignoring manual repairs or mismatches", () => {
    for (const lastError of [
      "购物车或活动复查未通过。读取购物车失败（429），请重试。",
      "独立测试车未确认清空，不能计为通过",
    ]) {
      expect(pendingCart({ stage: "active", repair: true, lastError })).toBe(
        true,
      );
      expect(
        pendingCart({
          stage: "active",
          repair: true,
          lastError,
          cartPending: false,
        }),
      ).toBe(false);
    }
    expect(
      pendingCart({ stage: "active", repair: true, lastError: "总额错误" }),
    ).toBe(false);
  });
  it("stops a sustained limit instead of retrying indefinitely", async () => {
    vi.useFakeTimers();
    try {
      const transport = vi.fn(async () => new Response(null, { status: 429 }));
      const check = expect(
        cartCheck(row, before(), "yes", 1, transport, cartLane(0)),
      ).rejects.toThrow(CartUnavailable);
      await vi.runAllTimersAsync();
      await check;
      expect(transport).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });
});
describe("PK gift selection and exact handoff", () => {
  const kit = rows.find((r) => products[r.id].code === "PK3130")!;
  it("defaults to the case and only moves selected original lines", () => {
    expect(withGifts(kit)).toBe(kit);
    expect(kit.free.map((x) => products[x.id].code)).toEqual(["534593"]);
    const adjusted = withGifts(kit, [kit.paid[0].id]);
    expect(adjusted.free).toEqual([kit.paid[0]]);
    expect(adjusted.paid).toContainEqual(kit.free[0]);
    expect(kit.paid).toHaveLength(3);
    for (const invalid of [
      [],
      ["999"],
      [kit.paid[0].id, kit.paid[0].id],
      [...kit.paid, ...kit.free].map((x) => x.id),
    ]) {
      expect(() => withGifts(kit, invalid)).toThrow();
    }
    const multi = rows.find((r) => r.free.some((x) => x.q > 1))!;
    if (multi.paid.length)
      expect(
        withGifts(
          multi,
          multi.free.map((x) => x.id),
        ).free,
      ).toEqual(multi.free);
  });
  it("reports missing paid items, leftover gifts and wrong quantities before activation", () => {
    const f = before();
    f.products[kit.id] = {
      ...part(kit.id),
      old: [...kit.paid.slice(1), ...kit.free],
    };
    const job = { stage: "prepared" as const, before: structuredClone(f) };
    expect(() => requireClean(kit, job, f, false)).toThrow(/539045.*534593/);
    f.products[kit.id].old = [...kit.paid].reverse();
    expect(difference(kit, f, products)).toBe("");
    f.products[kit.id].old[0] = { ...kit.paid[2], q: 2 };
    expect(difference(kit, f, products)).toContain(
      "539051 应保留 1 件，当前 2 件",
    );
  });
});

describe("migration-owned shared gifts", () => {
  const find = (code: string) =>
    rows.find((x) => products[x.id].code === code)!;
  const first = find("PK3130"),
    second = find("PK3131"),
    third = find("PK3132");
  const live = {
    ...blank(),
    job: { stage: "done" as const, campaign: campId(first.id) },
  };
  it("only adds the requested matching sibling, not an untouched or prepared sibling", () => {
    const latest = {
      [first.id]: live,
      [third.id]: {
        ...blank(),
        job: { stage: "prepared" as const, campaign: campId(third.id) },
      },
    };
    expect(scopeFor(second, latest)).toMatchObject({
      campaign: campId(first.id),
      members: [first.id, second.id],
    });
    const different = {
      ...second,
      free: second.free.map((x) => ({ ...x, q: x.q + 1 })),
    };
    expect(scopeFor(different, latest).campaign).toBe(campId(second.id));
    expect(
      scopeFor(withGifts(second, [second.paid[0].id]), latest).campaign,
    ).toBe(campId(second.id));
  });
  it("blocks interrupted and ambiguous sibling campaigns", () => {
    expect(() =>
      scopeFor(second, {
        [first.id]: { ...live, job: { ...live.job, repair: true } },
      }),
    ).toThrow(/待修复/);
    expect(() =>
      scopeFor(second, {
        [first.id]: { ...live, job: { ...live.job, stage: "publishing" } },
      }),
    ).toThrow(/同步/);
    expect(() =>
      scopeFor(second, {
        [first.id]: live,
        [third.id]: {
          ...live,
          job: { ...live.job, campaign: campId(third.id) },
        },
      }),
    ).toThrow(/多条/);
  });
  it("validates public gift headings and retains explicit choices on drafts", () => {
    const f = before(),
      c = makeCampaign(row, f, f.products);
    expect(c.badgeText).toBe("Free gifts with purchase");
    expect(giftHeading("  ")).toBe(c.badgeText);
    expect(giftHeading("  Free case  ")).toBe("Free case");
    expect(() => giftHeading("a\nb")).toThrow();
    expect(() => giftHeading("x".repeat(121))).toThrow();
    const draft = { ...c, badgeText: "🎁 Free gift" };
    expect(draftHeading({ stage: "prepared", draft })).toBe(c.badgeText);
    expect(draftHeading({ stage: "prepared", draft, headingSet: true })).toBe(
      draft.badgeText,
    );
  });
  it("shares the existing public heading only when gift rules still match", () => {
    const f = before(),
      c = makeCampaign(row, f, f.products);
    const custom = { ...c, badgeText: "Special case" };
    expect(compatible(custom, c, ["1"])).toBe(true);
    expect(compatible({ ...custom, enabled: false }, c, ["1"])).toBe(false);
    expect(compatible(custom, c, ["1", "2"])).toBe(false);
  });
  it("rejects broader, different, or paused rules", () => {
    const f = before(),
      c = makeCampaign(row, f, f.products);
    expect(compatible(c, c, ["1"])).toBe(true);
    for (const overrides of [
      { enabled: false },
      { presentation: "included" as const },
      { allProducts: true },
      { triggerProducts: [{ ...c.triggerProducts[0], variantIds: [] }] },
      { giftProducts: [{ ...c.giftProducts[0], qty: 1 }] },
    ]) {
      expect(compatible({ ...c, ...overrides }, c, ["1"])).toBe(false);
    }
  });
  it("uses the shared id for the stamp, signature and link, with an exact allowed list", () => {
    const f = before(),
      r = { ...row, campaign: campId("7"), members: ["1", "7"] };
    const s = { ...stamp, id: r.campaign, triggerVariants: ["7", "1"] };
    const active = { ...f, entries: [...f.entries, s] };
    expect(exactEntry(r, active)).toBe(true);
    expect(signature(r, f)).toBe(signature(r, active));
    expect(
      campaignLink(
        "1",
        { stage: "done", campaign: r.campaign, sharedFrom: "7" },
        true,
      ),
    ).toBe("/app/gifts/" + r.campaign);
    s.triggerVariants.push("8");
    expect(exactEntry(r, active)).toBe(false);
  });
});
