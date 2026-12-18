import { beforeEach, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ row: null as any, fail: false }));
vi.mock("../db.server", () => ({
  default: {
    workspaceWriteLease: {
      create: async ({ data }: any) => {
        if (state.fail) throw Error("DB unavailable");
        if (state.row) throw { code: "P2002" };
        state.row = data;
      },
      deleteMany: async ({ where }: any) => {
        if (
          state.row &&
          state.row.key === where.key &&
          (where.owner
            ? state.row.owner === where.owner
            : state.row.expiresAt < where.expiresAt.lt)
        ) {
          state.row = null;
          return { count: 1 };
        }
        return { count: 0 };
      },
    },
  },
}));
import { withProductWrite } from "./product-write.server";
beforeEach(() => {
  state.row = null;
  state.fail = false;
});
it("rejects a simultaneous canonical save and releases its own lease after publication", async () => {
  let release!: () => void;
  const wait = new Promise<void>((r) => {
    release = r;
  });
  const first = withProductWrite("shop", "p", () => wait);
  await Promise.resolve();
  const mutate = vi.fn();
  await expect(withProductWrite("shop", "p", mutate)).rejects.toThrow(
    "still running",
  );
  expect(mutate).not.toHaveBeenCalled();
  release();
  await first;
  expect(state.row).toBeNull();
  await withProductWrite("shop", "p", async () => undefined);
  expect(state.row).toBeNull();
});
it("reclaims only an expired lease", async () => {
  state.row = { key: "shop|p", owner: "old", expiresAt: new Date(0) };
  expect(await withProductWrite("shop", "p", async () => 42)).toBe(42);
});
it("releases after a failed write and fails closed when the database is unavailable", async () => {
  await expect(
    withProductWrite("shop", "p", async () => {
      throw Error("API failed");
    }),
  ).rejects.toThrow("API failed");
  expect(state.row).toBeNull();
  state.fail = true;
  const mutate = vi.fn();
  await expect(withProductWrite("shop", "p", mutate)).rejects.toThrow(
    "DB unavailable",
  );
  expect(mutate).not.toHaveBeenCalled();
});
