import { beforeEach, describe, expect, it, vi } from "vitest";
const gate = vi.hoisted(() => vi.fn());
vi.mock("./auth.server", () => ({
  workspaceEnabled: () => true,
  requireWorkspaceActor: gate,
  workspaceAuthenticate: {},
  privateHeaders: () => ({ "Cache-Control": "private, no-store" }),
}));
import { loader } from "../routes/app.guide";
import { loader as download } from "../routes/app.guide[.]md";
beforeEach(() => {
  vi.clearAllMocks();
  gate.mockResolvedValue({ role: "viewer" });
});
const load = (file = false) =>
  (file ? download : loader)({
    request: new Request(
      "https://kitbundle.example/app/guide" + (file ? ".md" : ""),
    ),
  } as any);
describe("guide access and export", () => {
  it("keeps both the page data and download behind the same member gate", async () => {
    for (const file of [false, true]) {
      gate.mockRejectedValueOnce(new Response(null, { status: 403 }));
      await expect(load(file)).rejects.toMatchObject({ status: 403 });
    }
  });
  it("marks member downloads private and includes the complete handbook", async () => {
    const response = await load(true);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("Content-Disposition")).toContain("attachment");
    const markdown = await response.text();
    expect(markdown.match(/^## /gm)).toHaveLength(20);
    expect(markdown).toContain("赠品自动同步执行器仍为关闭状态");
  });
});
