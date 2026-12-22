import { describe, expect, it } from "vitest";
import { readOwnership } from "./ownership.server";
import { products, rows, gid } from "./catalog.server";
import { ownershipState, type Facts } from "./model";
const lens = rows.find((x) => products[x.id].code === "PK2036")!;
const child = products[lens.paid[0].id];
const main = products[lens.id];
const node = (item: typeof main, code: string | null, status = "ACTIVE") => ({
  id: gid(item.id),
  barcode: code,
  product: { id: "gid://shopify/Product/" + item.product, status },
});
const parent = node(main, child.code);
const draft = node(child, child.code, "DRAFT");
async function lookup(
  code: string,
  matches: (typeof parent)[],
  original: typeof parent | null,
  more = false,
) {
  const admin = {
    graphql: async (
      _q: string,
      opts?: { variables: { ids: string[]; q: string } },
    ) => {
      const { ids, q } = opts!.variables;
      expect(q).toBe('barcode:"533640"');
      return Response.json({
        data: {
          productVariants: { pageInfo: { hasNextPage: more }, nodes: matches },
          nodes: ids.map((id) =>
            id === draft.id
              ? original
              : {
                  id,
                  barcode: "PK_OTHER",
                  product: { id: "gid://shopify/Product/55", status: "ACTIVE" },
                  legacy: { value: JSON.stringify([{ variant_id: child.id }]) },
                },
          ),
        },
      });
    },
  };
  const lookup = await readOwnership(admin, [lens], products);
  const f = {
    products: { [lens.id]: { ...main, code } },
    ownership: lookup[lens.id],
  } as Facts;
  return { state: ownershipState(lens, f, products), evidence: f.ownership };
}
describe("primary barcode ownership", () => {
  it("keeps component usage separate from product barcode assignments", async () => {
    const r = await lookup(main.code, [draft], draft);
    expect(r.state).toBe("child");
    expect(r.evidence?.owners).toHaveLength(1);
    expect(r.evidence?.refs.length).toBeGreaterThan(0);
    expect(
      (await lookup(child.code, [parent], node(child, null, "DRAFT"))).state,
    ).toBe("main");
  });
  it("directly checks the old child when search lags", async () => {
    expect((await lookup(child.code, [parent], draft)).state).toBe("duplicate");
    expect((await lookup(child.code, [parent, draft], draft)).state).toBe(
      "duplicate",
    );
  });
  it("fails closed on other owners or incomplete results", async () => {
    expect(
      (await lookup(child.code, [{ ...draft, id: gid("2") }], null)).state,
    ).toBe("other");
    expect((await lookup(child.code, [parent], null, true)).state).toBe(
      "unknown",
    );
    expect((await lookup(child.code, [], null)).state).toBe("unknown");
  });
});
