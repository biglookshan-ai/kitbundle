import { describe, expect, it } from "vitest";
import {
  canAccess,
  pageForPath,
  safeReturnPath,
  type WorkspaceActor,
} from "./policy";
const actor = (role: WorkspaceActor["role"]): WorkspaceActor => ({
  id: "staff",
  name: "Staff",
  avatar: "",
  role,
  pages: ["offers", "history", "notifications"],
});
describe("workspace permissions", () => {
  it("allows active members to read the guide without granting any business page or write access", () => {
    for (const role of ["viewer", "editor", "admin"] as const) {
      const person = { ...actor(role), pages: [] };
      expect(canAccess(person, "guide")).toBe(true);
      expect(canAccess(person, "guide", true)).toBe(false);
      if (role !== "admin") expect(canAccess(person, "offers")).toBe(false);
    }
    expect(canAccess(actor("pending"), "guide")).toBe(false);
    expect(canAccess(actor("disabled"), "guide")).toBe(false);
    expect(pageForPath("/app/guide")).toBe("guide");
    expect(pageForPath("/app/guide.md")).toBe("guide");
    expect(pageForPath("/app/guide/unrelated")).toBe("offers");
  });
  it("requires assigned access and enforces viewing versus editing on the server", () => {
    expect(canAccess(actor("pending"), "offers")).toBe(false);
    expect(canAccess(actor("disabled"), "offers")).toBe(false);
    expect(canAccess(actor("viewer"), "offers")).toBe(true);
    expect(canAccess(actor("viewer"), "offers", true)).toBe(false);
    expect(canAccess(actor("editor"), "offers", true)).toBe(true);
    expect(canAccess(actor("editor"), "gifts", true)).toBe(false);
    expect(canAccess(actor("editor"), "management", true)).toBe(false);
    expect(canAccess(actor("admin"), "management", true)).toBe(true);
  });
  it("does not turn a sign-in return path into an external redirect", () => {
    expect(safeReturnPath("//attacker.example/app")).toBe("/app");
    expect(safeReturnPath("/app\\attacker.example")).toBe("/app");
    expect(safeReturnPath("/app/products/123")).toBe("/app/products/123");
    expect(pageForPath("/app/settings")).toBe("management");
  });
});
