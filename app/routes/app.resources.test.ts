import { beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ actor: vi.fn(), graphql: vi.fn() }));
vi.mock("../team/auth.server", () => ({
  requireWorkspaceActor: mock.actor,
  workspaceEnabled: () => true,
  privateHeaders: () => ({ "Cache-Control": "private, no-store" }),
}));
vi.mock("../shopify.server", () => ({
  authenticate: { admin: vi.fn() },
  unauthenticated: { admin: async () => ({ admin: { graphql: mock.graphql } }) },
}));
import { loader } from "./app.resources";
const id = "gid://shopify/Product/123";
beforeEach(() => {
  vi.clearAllMocks();
  mock.actor.mockResolvedValue({ role: "editor" });
  mock.graphql.mockResolvedValue(Response.json({ data: { products: { nodes: [] } } }));
});
const load = (query: string) => loader({ request: new Request("https://example.test/app/resources?" + query) } as any);
describe("standalone resource picker", () => {
  it("loads existing selections outside the first search page with their variants", async () => {
    mock.graphql.mockResolvedValueOnce(Response.json({ data: { products: { nodes: [] } } }));
    mock.graphql.mockResolvedValueOnce(Response.json({ data: { nodes: [{ id, title: "Existing", variants: { nodes: [{ id: "gid://shopify/ProductVariant/456" }] } }] } }));
    const result = await load("page=packing&id=" + encodeURIComponent(id));
    expect((await result.json()).items[0].variants.nodes).toHaveLength(1);
    expect(mock.actor.mock.calls[0].slice(1)).toEqual(["packing", false]);
    expect(result.headers.get("Cache-Control")).toContain("no-store");
  });
  it("rejects missing selected products rather than silently dropping them", async () => {
    mock.graphql.mockResolvedValueOnce(Response.json({ data: { products: { nodes: [] } } }));
    mock.graphql.mockResolvedValueOnce(Response.json({ data: { nodes: [null] } }));
    await expect(load("id=" + encodeURIComponent(id))).rejects.toMatchObject({ status: 502 });
  });
  it("cannot load resources without the requested page permission", async () => {
    mock.actor.mockRejectedValueOnce(new Response(null, { status: 403 }));
    await expect(load("page=gifts")).rejects.toMatchObject({ status: 403 });
    expect(mock.graphql).not.toHaveBeenCalled();
  });
  it("rejects IDs for a different resource type", async () => {
    await expect(load("type=collection&id=" + encodeURIComponent(id))).rejects.toMatchObject({ status: 400 });
  });
});
