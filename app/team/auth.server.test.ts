import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  member: vi.fn(),
  graphql: vi.fn(),
  legacy: vi.fn(),
}));
vi.mock("../db.server", () => ({
  default: { workspaceMember: { upsert: mocks.member } },
}));
vi.mock("../shopify.server", () => ({
  authenticate: { admin: mocks.legacy },
  unauthenticated: {
    admin: async () => ({ admin: { graphql: mocks.graphql } }),
  },
}));
import {
  requireWorkspaceActor,
  workspaceAuthenticate,
  startWorkspaceLogin,
  checkWorkspaceOrigin,
} from "./auth.server";
const token = "a".repeat(43),
  origin = "https://kitbundle.example";
function request(path = "/app/bundles", method = "GET", withOrigin = true) {
  return new Request(origin + path, {
    method,
    headers: {
      cookie: `__Host-kb_team=${token}`,
      ...(withOrigin ? { origin } : {}),
    },
  });
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("KITBUNDLE_TEAM_MODE", "on");
  vi.stubEnv("KITBUNDLE_SITE_ORIGIN", origin);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({ id: "ou_staff", name: "Staff", admin: false }),
    ),
  );
  mocks.member.mockResolvedValue({
    role: "editor",
    avatar: "",
    pagesJson: '["offers","packing","notifications"]',
  });
});
describe("Lark workspace server boundary", () => {
  it("opens the guide to a packing-only viewer while retaining business permissions", async () => {
    mocks.member.mockResolvedValue({
      role: "viewer",
      avatar: "",
      pagesJson: '["packing"]',
    });
    expect((await requireWorkspaceActor(request("/app/guide"))).role).toBe(
      "viewer",
    );
    await expect(
      requireWorkspaceActor(request("/app/bundles")),
    ).rejects.toMatchObject({ status: 403 });
    mocks.member.mockResolvedValue({
      role: "disabled",
      avatar: "",
      pagesJson: '["packing"]',
    });
    await expect(
      requireWorkspaceActor(request("/app/guide")),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      requireWorkspaceActor(new Request(origin + "/app/guide")),
    ).rejects.toMatchObject({ status: 303 });
  });
  it("cannot use embedded Shopify authentication to bypass an enabled Lark gate", async () => {
    await expect(
      workspaceAuthenticate.admin(new Request(origin + "/app")),
    ).rejects.toMatchObject({ status: 303 });
    expect(mocks.legacy).not.toHaveBeenCalled();
    expect(mocks.graphql).not.toHaveBeenCalled();
  });
  it("enforces origin before mutation, verifies the member and blocks viewers", async () => {
    await expect(
      workspaceAuthenticate.admin(request("/app/bundles", "POST", false)),
    ).rejects.toMatchObject({ status: 403 });
    expect(fetch).not.toHaveBeenCalled();
    mocks.member.mockResolvedValueOnce({
      role: "viewer",
      avatar: "",
      pagesJson: '["offers"]',
    });
    await expect(
      workspaceAuthenticate.admin(request("/app/bundles", "POST")),
    ).rejects.toMatchObject({ status: 403 });
    expect(mocks.graphql).not.toHaveBeenCalled();
  });
  it("rechecks revocation on every request and fails closed on broker outages", async () => {
    expect((await requireWorkspaceActor(request())).id).toBe("ou_staff");
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 403 }));
    await expect(requireWorkspaceActor(request())).rejects.toMatchObject({
      status: 303,
    });
    vi.mocked(fetch).mockRejectedValueOnce(Error("offline"));
    await expect(requireWorkspaceActor(request())).rejects.toMatchObject({
      status: 503,
    });
  });
  it("does not let ordinary team page loads self-heal production settings", async () => {
    const { admin } = await workspaceAuthenticate.admin(request());
    await expect(
      admin.graphql("mutation Activate { x }"),
    ).rejects.toMatchObject({ status: 405 });
    expect(mocks.graphql).not.toHaveBeenCalled();
  });
  it("keeps the established installation path when team access is off", async () => {
    vi.stubEnv("KITBUNDLE_TEAM_MODE", "off");
    mocks.legacy.mockResolvedValueOnce({ legacy: true });
    expect(await workspaceAuthenticate.admin(request())).toEqual({
      legacy: true,
    });
    await expect(requireWorkspaceActor(request())).rejects.toMatchObject({
      status: 503,
    });
  });
  it("binds sign-in with Secure HttpOnly nonce cookies and a safe return path", () => {
    const response = startWorkspaceLogin(
      new Request(origin + "/staff-start?next=https://attacker.example"),
    );
    const cookies = response.headers.get("set-cookie") || "";
    expect(cookies).toContain("HttpOnly; Secure; SameSite=Lax");
    expect(cookies).toContain("__Host-kb_back=%2Fapp");
    expect(response.headers.get("location")).toMatch(
      /^https:\/\/promotion-cgp-dzvz8efs.sealosgzg.site\/auth\/kitbundle\/start\?challenge=[\w-]{43}$/,
    );
    expect(() =>
      checkWorkspaceOrigin(
        new Request(origin + "/app", {
          headers: { origin: "https://attacker.example" },
        }),
      ),
    ).toThrow();
  });
});
