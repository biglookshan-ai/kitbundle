import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  actor: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  notice: vi.fn(),
  settings: vi.fn(),
}));
vi.mock("./auth.server", () => ({
  workspaceEnabled: () => true,
  requireWorkspaceActor: mocks.actor,
}));
vi.mock("../db.server", () => ({
  default: {
    workspaceEvent: { create: mocks.create, update: mocks.update },
    workspaceNotice: { create: mocks.notice },
    workspaceSettings: { findUnique: mocks.settings },
  },
}));
import { withWorkspaceAction } from "./activity.server";
const request = () =>
  new Request("https://kb.example/app/gifts", {
    method: "POST",
    body: new URLSearchParams({
      intent: "save",
      campaign: JSON.stringify({
        title: "Camera gifts",
        presentation: "included",
        showIncludedCard: false,
      }),
    }),
  });
beforeEach(() => {
  vi.clearAllMocks();
  mocks.actor.mockResolvedValue({
    id: "ou_staff",
    name: "Staff",
    role: "editor",
  });
  mocks.create.mockResolvedValue({ id: "event" });
  mocks.update.mockResolvedValue({});
  mocks.settings.mockResolvedValue(null);
  mocks.notice.mockResolvedValue({});
});
it("requires a durable pending audit row before calling an authorized mutation", async () => {
  mocks.create.mockRejectedValueOnce(Error("History unavailable"));
  const mutate = vi.fn();
  await expect(withWorkspaceAction(request(), mutate)).rejects.toThrow(
    "History unavailable",
  );
  expect(mutate).not.toHaveBeenCalled();
});
it("records the actual actor and a failed result even when a handler returns a normal response object", async () => {
  const result = await withWorkspaceAction(request(), async () => ({
    ok: false,
    error: "The gift could not be saved",
  }));
  expect(result.ok).toBe(false);
  expect(mocks.create.mock.calls[0][0].data).toMatchObject({
    actorId: "ou_staff",
    actorName: "Staff",
    outcome: "pending",
  });
  expect(mocks.update.mock.calls[0][0].data.outcome).toBe("failed");
  expect(mocks.notice.mock.calls[0][0].data.kind).toBe("system.failed");
});
it("treats a normal success redirect as a completed mutation and keeps submitted details", async () => {
  await expect(
    withWorkspaceAction(request(), async () => {
      throw new Response(null, { status: 303, headers: { location: "/app" } });
    }),
  ).rejects.toMatchObject({ status: 303 });
  expect(mocks.update.mock.calls[0][0].data.outcome).toBe("succeeded");
  const detail = JSON.parse(mocks.update.mock.calls[0][0].data.detailJson);
  expect(detail.submitted.showIncludedCard).toBe(false);
});
it("does not report a fully recorded save when notification storage fails", async () => {
  mocks.notice.mockRejectedValueOnce(Error("Database unavailable"));
  await expect(
    withWorkspaceAction(request(), async () => ({ ok: true })),
  ).rejects.toMatchObject({ status: 503 });
});
