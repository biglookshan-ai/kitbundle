import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  actor: vi.fn(),
  notice: vi.fn(),
  receipt: vi.fn(),
  update: vi.fn(),
  rules: vi.fn(),
}));
vi.mock("./auth.server", () => ({
  requireWorkspaceActor: mocks.actor,
  privateHeaders: () => ({ "Cache-Control": "private, no-store" }),
}));
vi.mock("./activity.server", () => ({
  withWorkspaceAction: (_request: Request, action: () => any) => action(),
  notificationRules: mocks.rules,
}));
vi.mock("../db.server", () => ({
  default: {
    workspaceNotice: { findFirst: mocks.notice, update: mocks.update },
    workspaceReceipt: { upsert: mocks.receipt },
  },
}));
import { action } from "../routes/app.notifications";
const request = (intent: string) =>
  ({
    request: new Request("https://kb.example/app/notifications", {
      method: "POST",
      body: new URLSearchParams({ id: "notice", intent }),
    }),
  }) as any;
beforeEach(() => {
  vi.clearAllMocks();
  mocks.actor.mockResolvedValue({ id: "ou_viewer", role: "viewer" });
  mocks.rules.mockResolvedValue({
    "offers.saved": { audience: "all" },
    "access.changed": { audience: "admins" },
  });
  mocks.notice.mockResolvedValue({ id: "notice", kind: "offers.saved" });
});
it("writes read state only for the signed-in member", async () => {
  await action(request("read"));
  expect(mocks.receipt.mock.calls[0][0].where).toEqual({
    noticeId_larkId: { noticeId: "notice", larkId: "ou_viewer" },
  });
  expect(mocks.update).not.toHaveBeenCalled();
});
it("does not expose administrator notices through a guessed identifier", async () => {
  mocks.notice.mockResolvedValue({ id: "notice", kind: "access.changed" });
  await expect(action(request("read"))).rejects.toMatchObject({ status: 404 });
  expect(mocks.receipt).not.toHaveBeenCalled();
});
it("only lets administrators resolve issues for everyone", async () => {
  await expect(action(request("resolve"))).rejects.toMatchObject({
    status: 403,
  });
  expect(mocks.update).not.toHaveBeenCalled();
  mocks.actor.mockResolvedValue({ id: "ou_admin", role: "admin" });
  await action(request("resolve"));
  expect(mocks.update).toHaveBeenCalledWith({
    where: { id: "notice" },
    data: { resolved: true },
  });
});
