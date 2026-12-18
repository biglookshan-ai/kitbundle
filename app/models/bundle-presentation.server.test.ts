import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  find: vi.fn(),
  remove: vi.fn(),
  create: vi.fn(),
  transaction: vi.fn(),
  read: vi.fn(),
  write: vi.fn(),
}));
vi.mock("../db.server", () => ({
  default: {
    bundleDisplay: {
      findMany: mocks.find,
      deleteMany: mocks.remove,
      createMany: mocks.create,
    },
    $transaction: mocks.transaction,
  },
}));
vi.mock("../team/catalog.server", () => ({
  PAID_CONTENTS: "query contents",
  readJsonField: mocks.read,
  writeJsonField: mocks.write,
}));
import {
  paidMembers,
  publishSharedBundles,
  validatePresentations,
} from "./bundle-presentation.server";
const gid = (n: number) => `gid://shopify/Product/${n}`,
  vid = (n: number) => `gid://shopify/ProductVariant/${n}`;
const main = { id: gid(1), title: "Fusion", handle: "fusion" },
  motor = { id: gid(2), title: "Motor", handle: "motor" },
  outside = { id: gid(9), title: "Outside", handle: "outside" };
const group: any = {
  id: "kit",
  code: "FUSION-MOTOR",
  title: "Fusion kit",
  type: "bundle",
  accessories: [],
  mainVariantIds: [vid(11)],
  discountPercent: 0,
  display: { enabled: true, products: [motor] },
};
const variants = { [main.id]: [{ id: vid(11) }, { id: vid(12) }] };
beforeEach(() => {
  vi.clearAllMocks();
  mocks.find.mockResolvedValue([]);
  mocks.read.mockResolvedValue({ value: [], digest: "digest" });
  mocks.write.mockResolvedValue(undefined);
});
describe("shared bundle publishing", () => {
  it("resolves a paid native-kit motor, excludes gift-only parts and ignores unrelated variants", async () => {
    const graphql = vi
      .fn()
      .mockResolvedValueOnce({
        json: async () => ({
          data: {
            nodes: [
              {
                id: vid(11),
                product: main,
                kit: {
                  value: JSON.stringify({
                    p: [
                      { v: 21, q: 1 },
                      { v: 31, q: 1 },
                    ],
                  }),
                },
              },
            ],
          },
        }),
      })
      .mockResolvedValueOnce({
        json: async () => ({
          data: {
            nodes: [
              { id: vid(21), product: motor },
              {
                id: vid(31),
                product: {
                  id: gid(3),
                  title: "Included",
                  handle: "part",
                  giftOnly: { value: "true" },
                },
              },
            ],
          },
        }),
      });
    expect(await paidMembers({ graphql }, main, group, variants)).toEqual([
      main,
      motor,
    ]);
    expect(graphql.mock.calls[0][1].variables.ids).toEqual([vid(11)]);
    await expect(
      validatePresentations(
        {
          graphql: vi.fn().mockResolvedValue({
            json: async () => ({
              data: { nodes: [{ id: vid(11), product: main }] },
            }),
          }),
        },
        main,
        {
          version: 1,
          groups: [
            { ...group, display: { enabled: true, products: [outside] } },
          ],
        },
        variants,
      ),
    ).rejects.toThrow("not a paid member");
  });
  it("offers a native member page only when every offered variant contains that member", async () => {
    const graphql = vi
      .fn()
      .mockResolvedValueOnce({
        json: async () => ({
          data: {
            nodes: [
              {
                id: vid(11),
                product: main,
                kit: { value: JSON.stringify({ p: [{ v: 21, q: 1 }] }) },
              },
              { id: vid(12), product: main },
            ],
          },
        }),
      })
      .mockResolvedValueOnce({
        json: async () => ({
          data: { nodes: [{ id: vid(21), product: motor }] },
        }),
      });
    expect(
      await paidMembers(
        { graphql },
        main,
        { ...group, mainVariantIds: [] },
        variants,
      ),
    ).toEqual([main]);
  });
  it("removes old selected pages while retaining pointers from other bundle owners", async () => {
    mocks.find.mockResolvedValue([{ displayProductId: gid(4) }]);
    mocks.read.mockResolvedValue({
      value: [
        { ownerProductId: gid(7), groupId: "other", ownerHandle: "other" },
      ],
      digest: "old",
    });
    await publishSharedBundles({ graphql: vi.fn() }, "shop", main, {
      version: 1,
      groups: [group],
    });
    expect(mocks.write.mock.calls[0]).toEqual([
      expect.anything(),
      gid(4),
      "kb_shared_bundles",
      [{ ownerProductId: gid(7), groupId: "other", ownerHandle: "other" }],
      "old",
    ]);
    expect(mocks.write.mock.calls[1][3]).toContainEqual({
      ownerProductId: main.id,
      ownerHandle: "fusion",
      groupId: "kit",
    });
    expect(mocks.transaction).toHaveBeenCalledTimes(2);
  });
  it("publishes no new entries when sharing is off and preserves retry information on an API failure", async () => {
    await publishSharedBundles({ graphql: vi.fn() }, "shop", main, {
      version: 1,
      groups: [{ ...group, display: { enabled: false, products: [motor] } }],
    });
    expect(mocks.write).not.toHaveBeenCalled();
    mocks.write.mockRejectedValueOnce(Error("Concurrent change"));
    await expect(
      publishSharedBundles({ graphql: vi.fn() }, "shop", main, {
        version: 1,
        groups: [group],
      }),
    ).rejects.toThrow("Concurrent change");
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});
