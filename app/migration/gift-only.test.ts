import type { Change, Track } from "./audit.server";
import { describe, expect, it, vi, afterEach } from "vitest";
import { rows, products, makeCampaign } from "./catalog.server";
import {
  internalPart,
  diagnosis,
  giftMode,
  soldOut,
  setupMessage,
  type Inventory,
  type Facts,
} from "./model";
import { ensureFreeOnly } from "./gift-only.server";
const row = rows.find((r) => products[r.id].code === "PK2211")!;
const { id } = internalPart;
function fixture() {
  const f: Facts = { at: "", currency: "GBP", entries: [], products: {} };
  for (const g of [row, ...row.paid, ...row.free])
    f.products[g.id] = {
      ...products[g.id],
      status: "ACTIVE",
      qty: 8,
      online: true,
      tracked: true,
      policy: "DENY",
      image: "",
      variants: 1,
      native: false,
      protected: false,
      old: [],
    };
  f.products[row.id].old = [...row.paid, ...row.free];
  const part = f.products[id];
  part.status = "DRAFT";
  part.online = false;
  const writes: string[] = [];
  const guard = {
    enabled: true,
    shopifyFunction: { title: "KitBundle gift guard", app: { id: "app" } },
  };
  const handles = ["write_products", "write_publications", "read_validations"];
  const page = (nodes: unknown[]) => ({
    nodes,
    pageInfo: { hasNextPage: false },
  });
  const links: {
    publication: { id: string };
    isPublished: boolean;
    publishDate?: string | null;
  }[] = [];
  const admin = {
    graphql: async (q: string, { variables: v }: any) => {
      let data: any;
      if (q.includes("query GiftAccess"))
        data = {
          currentAppInstallation: {
            app: { id: "app" },
            accessScopes: handles.map((handle) => ({ handle })),
          },
        };
      else if (q.includes("query GiftChannels"))
        data = {
          validations: page([guard]),
          publications: page([{ id: "channel", name: "Online Store" }]),
          productVariants: page([{ id: "gid://shopify/ProductVariant/" + id }]),
          product: { status: part.status, resourcePublicationsV2: page(links) },
        };
      else if (q.includes("mutation GiftLabels")) {
        for (const m of v.metafields) {
          expect(m.ownerId).toBe(
            "gid://shopify/Product/" + internalPart.product,
          );
          expect(m.compareDigest).toBeNull();
        }
        expect(JSON.parse(v.metafields[0].value)).toEqual({
          freeOnly: true,
          with: "a qualifying product",
        });
        Object.assign(part, { hidden: "1", protected: true, freeOnly: true });
        writes.push("mark");
        data = { metafieldsSet: { userErrors: [] } };
      } else if (q.includes("mutation GiftVisibility")) {
        expect(v.product.id).toBe(
          "gid://shopify/Product/" + internalPart.product,
        );
        if (v.product.status) part.status = v.product.status;
        else part.template = v.product.templateSuffix;
        writes.push(v.product.status || "template");
        data = { productUpdate: { userErrors: [], product: part } };
      } else if (q.includes("mutation GiftDraftChannels")) {
        expect(part.status).toBe("DRAFT");
        expect(part.protected).toBe(true);
        expect(v.id).toBe("gid://shopify/Product/" + internalPart.product);
        for (const { publicationId } of v.input) {
          expect(publicationId).not.toBe("channel");
          const i = links.findIndex((l) => l.publication.id === publicationId);
          expect(i).toBeGreaterThanOrEqual(0);
          links.splice(i, 1);
        }
        writes.push("unstage");
        data = { publishableUnpublish: { userErrors: [] } };
      } else if (q.includes("mutation GiftChannel")) {
        part.online = true;
        links.push({
          publication: { id: v.input[0].publicationId },
          isPublished: true,
        });
        writes.push("publish");
        data = { publishablePublish: { userErrors: [] } };
      } else throw Error("unknown");
      return Response.json({ data });
    },
  };
  const fetch = vi.fn(async () => new Response("<body data-cgp-free-only>"));
  vi.stubGlobal("fetch", fetch);
  return {
    f,
    part,
    handles,
    guard,
    links,
    writes,
    fetch,
    run: (track?: Track) => ensureFreeOnly(admin, row, async () => f, track),
  };
}
afterEach(() => vi.unstubAllGlobals());
describe("protected legacy gift", () => {
  it("tracks only the first confirmed publication with its actual before and after", async () => {
    const { run } = fixture(),
      events: Change[] = [];
    const track: Track = async (c, apply) => {
      events.push(c);
      return apply();
    };
    await run(track);
    await run(track);
    expect(events).toHaveLength(1);
    expect(events[0].verified).toBe(true);
    expect(events[0].lines).toContain("前台渠道 未上架 → 已上架");
    expect(events[0].lines).toContain("禁止单卖 否 → 是");
  });
  it("merges blockers, protects before publication and keeps mixed gifts optional", async () => {
    const { f, part, writes, run } = fixture();
    expect(diagnosis(row, f, products).issues).toEqual([setupMessage]);
    expect(await run()).toBe(true);
    expect(await run()).toBe(false);
    expect(writes).toEqual(["mark", "template", "ACTIVE", "publish"]);
    expect(giftMode(part)).toBe("ready");
    expect(diagnosis(row, f, products).issues).toEqual([]);
    const c = makeCampaign(row, f);
    expect(c.notSoldSeparately).toBeFalsy();
    expect(c.presentation).toBe("gift");
    expect(c.giftProducts.map((g) => g.qty)).toEqual([1, 2]);
    expect(
      Object.values(f.products).find((v) => v.code === "533558")?.protected,
    ).toBe(false);
  });
  it("does not publish for missing permission, disabled guard, other sales channel or template", async () => {
    const { handles, guard, links, writes, run, fetch } = fixture();
    handles.pop();
    await expect(run()).rejects.toThrow(/授权/);
    handles.push("read_validations");
    guard.enabled = false;
    await expect(run()).rejects.toThrow(/单卖保护/);
    guard.enabled = true;
    links.push({ publication: { id: "other" }, isPublished: true });
    await expect(run()).rejects.toThrow(/销售渠道/);
    links.pop();
    fetch.mockResolvedValueOnce(new Response("ordinary page"));
    await expect(run()).rejects.toThrow(/模板/);
    expect(writes).toEqual([]);
  });
  it("unstages only the five known draft channels before activation and retains the store", async () => {
    const { links, run, writes } = fixture();
    for (const n of [
      "27228667977",
      "40537948239",
      "75942953039",
      "31643861071",
      "91064959055",
    ])
      links.push({
        publication: { id: "gid://shopify/Publication/" + n },
        isPublished: false,
        publishDate: null,
      });
    links.push({
      publication: { id: "channel" },
      isPublished: false,
      publishDate: null,
    });
    expect(await run()).toBe(true);
    expect(writes).toEqual([
      "mark",
      "template",
      "unstage",
      "ACTIVE",
      "publish",
    ]);
    expect(links.every((l) => l.publication.id === "channel")).toBe(true);
  });
  it("stops before writes for a new channel or scheduled publication", async () => {
    const { links, run, writes } = fixture();
    links.push({
      publication: { id: "gid://shopify/Publication/27228667977" },
      isPublished: false,
      publishDate: "2027-02-01T00:00:00Z",
    });
    await expect(run()).rejects.toThrow(/排期/);
    links[0] = {
      publication: { id: "other" },
      isPublished: false,
      publishDate: null,
    };
    await expect(run()).rejects.toThrow(/销售渠道/);
    expect(writes).toEqual([]);
  });
  it("rolls back a publication failure to draft and retries without overwriting markers", async () => {
    const { part, run, writes, fetch, links } = fixture();
    fetch
      .mockImplementationOnce(
        async () => new Response("<body data-cgp-free-only>"),
      )
      .mockResolvedValue(new Response("no"));
    const records: Change[] = [];
    await expect(
      run(async (c, apply) => {
        records.push(c);
        return apply();
      }),
    ).rejects.toThrow(/已退回草稿/);
    expect(records[0].verified).toBeFalsy();
    expect(records[0].partialProtection).toBe(true);
    expect(records[0].lines.join()).toContain("异常后回读 · 商品状态 DRAFT");
    expect(part.status).toBe("DRAFT");
    expect(writes.at(-1)).toBe("DRAFT");
    part.online = false;
    links.pop();
    fetch.mockImplementation(
      async () => new Response("<body data-cgp-free-only>"),
    );
    expect(await run()).toBe(true);
    expect(writes.filter((x) => x === "mark")).toHaveLength(1);
  });
  it("never auto-publishes unknown or changed products", () => {
    const { part } = fixture();
    for (const patch of [
      { price: 100 },
      { product: "1" },
      { code: "1" },
      { variants: 2 },
      { native: true },
      { protected: true },
      { template: "retail" },
      { status: "ARCHIVED" },
      { sku: "wrong" },
    ])
      expect(giftMode({ ...part, ...patch })).toBe("review");
  });
  it("only skips a confirmed unavailable main, never low gift stock", () => {
    const { f, part } = fixture(),
      main = f.products[row.id];
    main.qty = 0;
    expect(soldOut(main)).toBe(true);
    for (const patch of [
      { qty: 1 },
      { qty: NaN },
      { qty: null },
      { online: false },
      { tracked: false },
      { status: "DRAFT" },
      { policy: "CONTINUE" },
    ])
      expect(soldOut({ ...main, ...patch } as Inventory)).toBe(false);
    expect(diagnosis(row, f, products).checks.join()).toContain("跳过");
    part.qty = 1;
    expect(diagnosis(row, f, products).issues.join()).toContain("赠品库存不足");
  });
});
