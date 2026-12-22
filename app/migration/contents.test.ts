import { describe, it, expect, vi } from "vitest";
import { planContents } from "./contents";
import { checkContents, syncContents } from "./contents.server";
import { rows, products, inspect } from "./catalog.server";
import { blank, campId, type Row, type Facts } from "./model";
vi.mock("../models/product-write.server", () => ({
  withProductWrite: (_s: string, _p: string, run: () => Promise<unknown>) =>
    run(),
}));
vi.mock("../db.server", () => ({ default: {} }));
vi.mock("./catalog.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./catalog.server")>()),
  inspect: vi.fn(),
}));
const get = (code: string) => rows.find((r) => products[r.id].code === code)!;
const kit = get("PK3136"),
  peer = get("PK3137"),
  aparo = get("534723"),
  single = get("PK1960"),
  shared = get("PK2729"),
  other = get("PK2730");
const doc = (row: Row, html: string, count = 1) => ({
  id: "gid://shopify/Product/" + products[row.id].product,
  descriptionHtml: html,
  variantsCount: { count },
});
const intro =
  '<p>Distortion-free. <img src="intro.jpg"></p><p>Package Contents:<br>';
const h = "<strong>18mm (PK3136)<br></strong>1x Lens<br>";
const gift = '1x Hard Case(<a href="/?variant=39666616565839">534593</a>)';
const sibling = "<br><b>24mm (PK3137)</b><br>1x Lens<br>" + gift;
const plan = (html: string, row = kit, group = [row]) =>
  planContents(doc(row, intro + html, group.length), row, group, products);
describe("customer-facing package contents", () => {
  it("preserves source bytes, links and other options, even when the barcode repeats", () => {
    const html = h + gift + sibling;
    const out = plan(html, kit, [kit, peer]);
    expect(out.next).toBe(intro + h + gift + " (Free)" + sibling);
    expect(out.preview.affected).toEqual([kit.id]);
    expect(
      plan(h + gift + " (Free)" + sibling, kit, [kit, peer]).preview.kind,
    ).toBe("ok");
  });
  it("recognises linked APARO barcodes, spans and non-breaking spaces without duplicating free items", () => {
    const html =
      "Basic Kit (534723):<br>1x Kit<br>1x Diffusion Fabric<a>(</a><span><a>534966)</a>(Free)</span><br>&nbsp;1× Grid (534851)(FREE)";
    const out = plan(html, aparo);
    expect(out.preview.kind).toBe("ok");
    expect(out.next).toBe(intro + html);
  });
  it("inserts linked rows for both missing gifts and leaves unrelated markup intact", () => {
    const html = "1x Lens<br>1x Case (535011)<strong><br></strong></p>";
    const { next, preview } = plan(html, single);
    expect(preview.kind).toBe("missing");
    for (const g of single.free)
      expect(next).toContain(
        "?variant=" + g.id + '">(' + products[g.id].code + ")</a> (Free)",
      );
    expect(next.endsWith("<strong><br></strong></p>")).toBe(true);
    expect(
      planContents(doc(single, next), single, [single], products).preview.kind,
    ).toBe("ok");
  });
  it("handles two missing units, and does not append into an empty formatting tag", () => {
    const row = { ...kit, free: [{ ...kit.free[0], q: 2 }] };
    expect(plan(h + "1x Hood<strong><br></strong>", row).next).toContain(
      "1x Hood<br>2x CINECASE",
    );
  });
  it.each([
    h + gift + "<br>" + gift,
    h + "2x Hard Case(534593)",
    h + "1x Hard Case",
    h + "1x Hard Case(534594)",
    h + gift.replace("39666616565839", "99"),
    h + "Hard Case(534593)",
    h + "1x Lens<br>Case (534593)",
    h + gift + "<br>2x Film (Free)",
    h + gift + "<br>" + h + gift,
    "Other (PK3137)<br>1x Lens",
    "",
  ])("leaves ambiguous descriptions unchanged: %s", (html) => {
    const out = plan(html);
    expect(out.preview.kind).toBe("review");
    expect(out.next).toBe(intro + html);
  });
  it("checks shared scope and blocks different quantities even on the same product", () => {
    const html = "1x Lens<br>1x Cap";
    expect(plan(html, shared, [shared, other]).preview.affected).toEqual([
      shared.id,
      other.id,
    ]);
    expect(
      plan(html, shared, [
        shared,
        { ...other, free: [{ ...other.free[0], q: 2 }] },
      ]).preview.kind,
    ).toBe("review");
    expect(
      planContents(
        doc(shared, intro + html, 3),
        shared,
        [shared, other],
        products,
      ).preview.kind,
    ).toBe("review");
  });
});
function record(row: Row) {
  const r = blank();
  r.job.stage = "done";
  r.job.campaign = campId(row.id);
  return r;
}
function fake(row: Row, html: string, count = 1) {
  let d = doc(row, intro + html, count);
  const writes: string[] = [];
  let reads = 0;
  const mock = {
    change: false,
    ignore: false,
    graphql: async (q: string, args: any) => {
      if (q.includes("mutation ")) {
        const product = args.variables.product;
        expect(Object.keys(product)).toEqual(["id", "descriptionHtml"]);
        writes.push(product.descriptionHtml);
        if (!mock.ignore) d = { ...d, ...product };
        return Response.json({
          data: { productUpdate: { product, userErrors: [] } },
        });
      }
      reads++;
      if (mock.change && reads === 3)
        d = { ...d, descriptionHtml: "other edit" + d.descriptionHtml };
      return Response.json({ data: { nodes: [d] } });
    },
  };
  return { mock, writes };
}
function stamp(row: Row, members = [row.id]) {
  const g = products[row.free[0].id];
  vi.mocked(inspect).mockResolvedValue({
    products,
    entries: [
      {
        id: campId(row.id),
        rewardMode: "all",
        triggerVariants: members,
        giftIds: [g.product],
        gifts: [g.handle],
        giftVariants: { [g.product]: [g.id] },
        giftQty: { [g.product]: row.free[0].q },
      },
    ],
  } as unknown as Facts);
}
describe("guarded Shopify description updates", () => {
  const latest = { [kit.id]: record(kit) };
  it("waits for every member of a shared list, then writes only once", async () => {
    const { mock, writes } = fake(shared, "1x Lens", 2);
    const group = { [shared.id]: record(shared) };
    const { revision } = await checkContents(mock, shared, group);
    expect((await syncContents(mock, shared, group, revision)).state).toBe(
      "waiting",
    );
    expect(writes).toHaveLength(0);
    stamp(shared, [shared.id, other.id]);
    group[other.id] = record(shared);
    expect((await syncContents(mock, shared, group, revision)).state).toBe(
      "updated",
    );
    expect((await syncContents(mock, shared, group, revision)).state).toBe(
      "checked",
    );
    expect(writes).toHaveLength(1);
  });
  it("refuses stale plans, changed activity, and last-second description edits", async () => {
    const { mock, writes } = fake(kit, h + gift, 3);
    const { revision } = await checkContents(mock, kit, latest);
    await expect(syncContents(mock, kit, latest, "stale")).rejects.toThrow(
      /预览/,
    );
    stamp(kit, ["another"]);
    await expect(syncContents(mock, kit, latest, revision)).rejects.toThrow(
      /赠品设置/,
    );
    const other = fake(kit, h + gift, 3);
    await checkContents(other.mock, kit, latest);
    stamp(kit);
    other.mock.change = true;
    await expect(
      syncContents(other.mock, kit, latest, revision),
    ).rejects.toThrow(/刚被修改/);
    expect([...writes, ...other.writes]).toHaveLength(0);
  });
  it("does not claim success if Shopify failed to persist the update", async () => {
    stamp(kit);
    const { mock } = fake(kit, h + gift, 3);
    mock.ignore = true;
    const { revision } = await checkContents(mock, kit, latest);
    await expect(syncContents(mock, kit, latest, revision)).rejects.toThrow(
      /回读/,
    );
  });
});
